// Rights audit (BUILD_PLAN Phase 9, gate for Phase 10). Archive licences are uploader-asserted,
// so every playable source is checked before the site goes public:
//   1. counts of Archive / direct items per collection and licence type (incl. "trusted
//      collection" items with no licence URL);
//   2. Archive (and direct) items that match a well-known TMDB title, were made by a major
//      studio, or are dated 1978 or later;
//   3. YouTube items that look like full copyrighted films from a channel that is not the
//      studio or a licensed distributor.
// Writes data/rights-audit.json (atomic). The export hides every flagged source (playback,
// rows, search, heroes) until Maurice marks it in data/rights-review.json:
//   { "<sourceKey>": "reviewed-ok" | "reviewed-remove" }
// or a whole review group at once (see GROUPS below; an item's own entry wins):
//   { "group:archive-pre-1931": "reviewed-ok" }
// Nothing is deleted. Re-run weekly with the rebuild.
//
//   node --max-old-space-size=1024 scripts/rights-audit.ts
import fs from "node:fs";
import Database from "better-sqlite3";
import { sourceKey, type PlaybackSource, type Title } from "../src/lib/types.ts";
import type { CreditsRow } from "./refetch-credits.ts";

const OUT = "data/rights-audit.json";
const REVIEW = "data/rights-review.json";

import type { RightsStatus } from "../src/lib/types.ts";

export interface AuditItem {
  key: string;
  status: RightsStatus;
  score: number;
  reasons: string[];
  titleId: string;
  title: string;
  year: number | null;
  kind: string;
  source: "archive" | "direct" | "youtube";
  /** Archive collection, direct provider, or YouTube channel name. */
  origin: string;
  license: string;
  url: string;
  tmdb: { id: number; votes: number; popularity: number } | null;
  companies: string[];
  /** Review group (data/rights-review.json accepts "group:<id>"). */
  group: GroupId;
}

/**
 * Review groups, so Maurice can decide a whole kind of item at once. Suggestions follow US
 * copyright terms as of 2026 (works published before 1931 are public domain; 1931-1963 works
 * stayed protected only if renewed, which studios nearly always did; 1964-1977 renewal was
 * automatic; 1978+ are protected). They are hints only: nothing changes until he marks a group.
 */
export const GROUPS = {
  "youtube-full-match": {
    label: "Full-length matches on a channel that is not the league's own",
    suggestion: "remove",
  },
  "youtube-full-film": {
    label: "Full-length films on YouTube channels that are not the studio or a distributor",
    suggestion: "remove",
  },
  "archive-1978-plus": {
    label: "Archive films dated 1978 or later",
    suggestion: "remove (still in copyright almost everywhere)",
  },
  "archive-1964-1977": {
    label: "Archive films from 1964-1977 (US renewal automatic)",
    suggestion: "remove, unless known to be public domain (e.g. Night of the Living Dead)",
  },
  "archive-1931-1963-studio": {
    label: "Archive films from 1931-1963 by a major studio",
    suggestion:
      "check individually: most were renewed, a few famous ones were not (e.g. His Girl Friday)",
  },
  "archive-1931-1963-other": {
    label: "Well-known Archive films from 1931-1963, no major studio",
    suggestion: "check individually (non-US films were often restored to copyright in 1996)",
  },
  "archive-pre-1931": {
    label: "Archive films published before 1931",
    suggestion: "keep (public domain in the US since 1 Jan 2026 or earlier)",
  },
  "archive-undated": { label: "Archive items with no year", suggestion: "check individually" },
  "direct-recent": {
    label: "Well-known recent films on Wikimedia/NASA/Blender",
    suggestion: "check individually",
  },
} as const;
export type GroupId = keyof typeof GROUPS;

function groupOf(
  source: AuditItem["source"],
  year: number | null,
  reasons: string[],
  major: boolean,
): GroupId {
  if (source === "youtube")
    return reasons.some((r) => r.startsWith("full-length match"))
      ? "youtube-full-match"
      : "youtube-full-film";
  if (source === "direct") return "direct-recent";
  if (year == null) return "archive-undated";
  if (year >= 1978) return "archive-1978-plus";
  if (year >= 1964) return "archive-1964-1977";
  if (year >= 1931) return major ? "archive-1931-1963-studio" : "archive-1931-1963-other";
  return "archive-pre-1931";
}

/** Major studios and their old names (TMDB production_companies). */
const MAJORS =
  /\b(warner|universal|paramount|columbia|20th century|twentieth century|walt disney|disney|metro-goldwyn|mgm|united artists|lionsgate|lions gate|new line|dreamworks|miramax|sony pictures|tristar|touchstone|orion pictures|focus features|summit entertainment|legendary|pixar|lucasfilm|marvel|amblin|netflix|amazon|hbo|a24|blumhouse|studiocanal|gaumont|path[eé]|toho|constantin)\b/i;

/** A licence string → audit category. */
function licenceType(l: string): string {
  if (l.startsWith("trusted-collection:"))
    return `trusted collection, no licence URL (${l.split(":")[1]})`;
  const m = /creativecommons\.org\/(publicdomain\/(mark|zero)|licenses\/([a-z-]+))/i.exec(l);
  if (m?.[2] === "mark") return "Public Domain Mark";
  if (m?.[2] === "zero") return "CC0";
  if (m?.[3] === "publicdomain") return "CC public domain (old)";
  if (m?.[3]) return `CC ${m[3].toUpperCase()}`;
  return l ? "other" : "none";
}

const db = new Database("data/catalog.sqlite", { readonly: true });
const credits = fs.existsSync("data/credits.sqlite")
  ? new Database("data/credits.sqlite", { readonly: true })
  : null;
const creditsOf = credits?.prepare("SELECT data FROM credits WHERE kind = ? AND id = ?").pluck();
const archive = new Map<
  string,
  { collection: string; year: number | null; license: string; downloads: number }
>();
for (const r of db
  .prepare("SELECT identifier, collection, data FROM archive_items WHERE status = 'accepted'")
  .iterate() as Iterable<{ identifier: string; collection: string; data: string }>) {
  const d = JSON.parse(r.data) as { year?: number; license?: string; downloads?: number };
  archive.set(r.identifier, {
    collection: r.collection,
    year: d.year ?? null,
    license: d.license ?? "",
    downloads: d.downloads ?? 0,
  });
}
const ytDur = db.prepare("SELECT duration_s, title FROM yt_videos WHERE video_id = ?");
const channels = new Map(
  (
    JSON.parse(fs.readFileSync("data/youtube-sources.json", "utf8")) as {
      channels: { channelId: string; name: string; group: string }[];
    }
  ).channels.map((c) => [c.channelId, c]),
);
/** Channels approved as the rights holder / licensed distributor of the films they upload. */
const DISTRIBUTOR_GROUPS = new Set(["studio-film", "classic-film"]);
const review = (fs.existsSync(REVIEW) ? JSON.parse(fs.readFileSync(REVIEW, "utf8")) : {}) as Record<
  string,
  RightsStatus
>;

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const items: AuditItem[] = [];
const counts = {
  archiveByCollection: {} as Record<string, number>,
  archiveByLicence: {} as Record<string, number>,
  directByProvider: {} as Record<string, number>,
  directByLicence: {} as Record<string, number>,
  youtube: 0,
  flags: {} as Record<string, number>,
};
const bump = (o: Record<string, number>, k: string) => (o[k] = (o[k] ?? 0) + 1);

for (const row of db.prepare("SELECT data FROM titles").iterate() as Iterable<{ data: string }>) {
  const t = JSON.parse(row.data) as Title;
  const sources: PlaybackSource[] = [...t.sources, ...t.episodes.flatMap((e) => e.sources)];
  const tmdb =
    t.tmdbId != null
      ? { id: t.tmdbId, votes: t.voteCount ?? 0, popularity: t.popularity ?? 0 }
      : null;
  let companies: string[] = [];
  if (tmdb && creditsOf) {
    const c = creditsOf.get(t.kind === "series" ? "tv" : "movie", tmdb.id) as string | undefined;
    if (c) {
      const cr = JSON.parse(c) as CreditsRow;
      companies = [...cr.companies, ...cr.networks].map((x) => x.name);
    }
  }
  const wellKnown = tmdb && (tmdb.votes >= 200 || tmdb.popularity >= 15);
  const major = companies.find((c) => MAJORS.test(c));
  const seen = new Set<string>();

  for (const s of sources) {
    const key = sourceKey(s);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const reasons: string[] = [];
    let score = 0;
    let base: Omit<AuditItem, "status" | "score" | "reasons" | "group"> | null = null;

    if (s.type === "archive") {
      const a = archive.get(s.identifier);
      const collection = a?.collection ?? "unknown";
      const lic = licenceType(s.license || a?.license || "");
      bump(counts.archiveByCollection, collection);
      bump(counts.archiveByLicence, lic);
      const year = a?.year ?? t.year;
      base = {
        key,
        titleId: t.id,
        title: t.title,
        year,
        kind: t.kind,
        source: "archive",
        origin: collection,
        license: s.license,
        url: `https://archive.org/details/${s.identifier}`,
        tmdb,
        companies,
      };
      // NASA and Prelinger are institutional collections (government works / donated archive).
      const institutional = collection === "nasa" || collection === "prelinger";
      if (wellKnown) {
        reasons.push(
          `matches a well-known TMDB title (${tmdb!.votes} votes, popularity ${Math.round(tmdb!.popularity)})`,
        );
        score += 3 + Math.min(4, Math.log10(1 + tmdb!.votes));
      }
      if (major) {
        reasons.push(`major studio: ${major}`);
        score += 3;
      }
      if (year != null && year >= 1978 && !institutional) {
        reasons.push(`dated ${year} (1978 or later)`);
        score += 2 + Math.min(3, (year - 1978) / 10);
      }
      if (reasons.length && lic.startsWith("trusted")) score += 1;
      if (reasons.length && !/Public Domain|CC0|public domain/i.test(lic)) score += 0.5;
    } else if (s.type === "direct") {
      const lic = licenceType(s.license);
      bump(counts.directByProvider, s.provider);
      bump(counts.directByLicence, lic === "other" ? s.license.slice(0, 40) : lic);
      base = {
        key,
        titleId: t.id,
        title: t.title,
        year: t.year,
        kind: t.kind,
        source: "direct",
        origin: s.provider,
        license: s.license,
        url: s.attributionUrl,
        tmdb,
        companies,
      };
      // Wikimedia/NASA/Blender host only free licences; flag the combination that would be
      // surprising there: a well-known recent film.
      if (wellKnown && t.year != null && t.year >= 1978) {
        reasons.push(`well-known TMDB title from ${t.year} on ${s.provider}`);
        score += 4;
        if (major) {
          reasons.push(`major studio: ${major}`);
          score += 2;
        }
      }
    } else if (s.type === "youtube") {
      counts.youtube++;
      const ch = channels.get(s.channelId);
      const v = ytDur.get(s.videoId) as { duration_s: number; title: string } | undefined;
      const minutes = (v?.duration_s ?? 0) / 60 || t.runtimeMinutes || 0;
      base = {
        key,
        titleId: t.id,
        title: t.title,
        year: t.year,
        kind: t.kind,
        source: "youtube",
        origin: ch?.name ?? s.channelId,
        license: "YouTube (channel upload)",
        url: `https://www.youtube.com/watch?v=${s.videoId}`,
        tmdb,
        companies,
      };
      const fullFilm = t.kind === "movie" && minutes >= 60 && tmdb && !t.isDocumentary;
      const isOwner =
        ch &&
        (DISTRIBUTOR_GROUPS.has(ch.group) ||
          companies.some(
            (c) => norm(c).includes(norm(ch.name)) || norm(ch.name).includes(norm(c)),
          ));
      if (fullFilm && !isOwner && (wellKnown || major)) {
        reasons.push(
          `full-length film (${Math.round(minutes)} min) on "${ch?.name ?? s.channelId}" (${ch?.group ?? "unknown group"}), not the studio or a distributor`,
        );
        score += 3;
        if (wellKnown) {
          reasons.push(`well-known TMDB title (${tmdb!.votes} votes)`);
          score += 2 + Math.min(4, Math.log10(1 + tmdb!.votes));
        }
        if (major) {
          reasons.push(`major studio: ${major}`);
          score += 3;
        }
      }
      // Unmatched long uploads: a whole match or a "full movie" on a channel that is not the
      // league/promotion (sports group) or a film distributor.
      const name = v?.title ?? t.title;
      const notRightsGroup = ch && ch.group !== "sports" && !DISTRIBUTOR_GROUPS.has(ch.group);
      // Documentary/science/archive channels publish their own full films ("FULL FILM"):
      // only general broadcasters (africa group etc.) are checked for "full movie" uploads.
      const ownFilms = ch && ["documentary", "science", "archive"].includes(ch.group);
      const sportsContext =
        !!t.sport ||
        /\b(league|liga|bundesliga|serie a|ligue 1|cup|nba|ufc|boxing|fight|match|derby|fc|united|city)\b/i.test(
          name,
        );
      if (minutes >= 60 && notRightsGroup && !reasons.length) {
        if (sportsContext && /\b(vs\.?|v)\s+\p{Lu}|\bfull match\b|\bmatch replay\b/iu.test(name)) {
          reasons.push(
            `full-length match (${Math.round(minutes)} min) on "${ch.name}" (${ch.group}), not the league's own channel`,
          );
          score += 4;
        } else if (!ownFilms && /\bfull (movie|film)\b/i.test(name)) {
          reasons.push(`"full movie" upload on "${ch.name}" (${ch.group}), not a film distributor`);
          score += 4;
        }
      }
    }
    if (!base) continue;
    for (const r of reasons) bump(counts.flags, r.replace(/\s*\(.*$|:.*$| \d{4}.*$/, ""));
    const group = groupOf(base.source, base.year, reasons, !!major);
    const reviewed = review[key] ?? (reasons.length ? review[`group:${group}`] : undefined);
    const status: RightsStatus = reviewed ?? (reasons.length ? "flagged" : "ok");
    if (reasons.length || reviewed)
      items.push({ ...base, status, score: Math.round(score * 10) / 10, reasons, group });
  }
}

items.sort((a, b) => b.score - a.score);
const statusCounts: Record<string, number> = {};
for (const i of items) bump(statusCounts, i.status);
const bySource: Record<string, number> = {};
for (const i of items.filter((x) => x.status === "flagged")) bump(bySource, i.source);
const groups = Object.entries(GROUPS)
  .map(([id, g]) => {
    const inGroup = items.filter((i) => i.group === id);
    const st: Record<string, number> = {};
    for (const i of inGroup) bump(st, i.status);
    return {
      id,
      reviewKey: `group:${id}`,
      ...g,
      count: inGroup.length,
      statuses: st,
      examples: inGroup.slice(0, 8).map((i) => `${i.title} (${i.year ?? "?"})`),
    };
  })
  .filter((g) => g.count > 0);
const report = {
  generatedAt: new Date().toISOString(),
  note: 'Flagged sources are hidden by the export until reviewed. Review in data/rights-review.json: { "<key>": "reviewed-ok" | "reviewed-remove" } or a whole group: { "group:<id>": ... } (an item’s own entry wins).',
  counts: { ...counts, statuses: statusCounts, flaggedBySource: bySource },
  groups,
  items,
};
fs.writeFileSync(`${OUT}.tmp`, JSON.stringify(report, null, 1));
fs.renameSync(`${OUT}.tmp`, OUT);
console.log(JSON.stringify(report.counts, null, 1));
for (const g of groups)
  console.log(
    `  ${g.reviewKey} (${g.count}): ${g.label}. Suggested: ${g.suggestion}. e.g. ${g.examples.slice(0, 3).join("; ")}`,
  );
console.log(`${items.length} items written to ${OUT}`);
