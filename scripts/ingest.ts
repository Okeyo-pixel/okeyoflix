/**
 * Ingestion orchestrator.
 *   npm run ingest -- --pilot            small end-to-end sample (default caps ~500 titles)
 * Stages: YouTube (approved channels) -> Archive collections -> TMDB matching -> merge -> validate.
 * State lives in SQLite so every stage is resumable and incremental.
 */
import fs from "node:fs";
import type {
  Episode,
  MatchReviewEntry,
  PlaybackSource,
  QualityLabel,
  Title,
  YouTubeChannelGroup,
} from "../src/lib/types.ts";
import { INGEST_CONFIG, YOUTUBE_CONFIG } from "../src/config/ingest.ts";
import { decadeOf, lengthBucketOf, orderSources, qualityOfSources } from "../src/lib/derive.ts";
import { allTitles, openDb, upsertTitle } from "./lib/db.ts";
import { IMG_BACKDROP, IMG_POSTER, movieDetails, searchMovie } from "./lib/tmdb.ts";
import type { TmdbMovieDetails } from "./lib/tmdb.ts";
import {
  cleanTitle,
  counters,
  dice,
  extractYear,
  parseArgs,
  partTag,
  pool,
  slugify,
  stripUrls,
} from "./lib/util.ts";
import { ingestYoutube, loadApprovedChannels } from "./ingest-youtube.ts";
import { ingestArchiveCollection, loadAcceptedArchive } from "./ingest-archive.ts";
import type { ArchiveCandidate, ArchiveStats } from "./ingest-archive.ts";

const PILOT_CHANNELS = [
  "dwdocumentary",
  "TimelineChannel",
  "RealStories",
  "vprodocumentary",
  "FreeDocumentary",
  "Popcornflix",
  "TheFilmDetective",
  "journeyman",
  "novapbs",
  "frontline",
];
const PILOT_COLLECTIONS = [
  { id: "feature_films", docs: false },
  { id: "fadimandocumentaries", docs: true },
];

const GROUP_TOPICS: Record<YouTubeChannelGroup, string[]> = {
  documentary: ["documentary"],
  science: ["science"],
  africa: ["africa"],
  archive: ["archive"],
  "classic-film": ["classic"],
  "studio-film": [],
  sports: ["sports"],
};
const DOC_GROUPS = new Set<YouTubeChannelGroup>(["documentary", "science", "archive"]);

interface Cand {
  key: string;
  origin: "youtube" | "archive";
  rawTitle: string;
  clean: string;
  year: number | null;
  runtimeMin: number;
  quality: QualityLabel;
  popularity: number;
  description: string;
  thumb: string;
  isDoc: boolean;
  topics: string[];
  collections: string[];
  source: PlaybackSource;
  publishedAt?: string;
}

interface MatchResult {
  status: "accepted" | "review" | "none";
  confidence: number;
  tmdb: TmdbMovieDetails | null;
  reason: string;
}

const QRANK: Record<QualityLabel, number> = { Low: 0, SD: 1, HD: 2 };

function better(a: Cand, b: Cand): Cand {
  if (QRANK[a.quality] !== QRANK[b.quality]) return QRANK[a.quality] > QRANK[b.quality] ? a : b;
  return a.popularity >= b.popularity ? a : b;
}

/** Keeps only the best copy among candidates with the same normalised title + year. */
function dedupe(cands: Cand[]): { kept: Cand[]; dropped: number } {
  const map = new Map<string, Cand>();
  for (const c of cands) {
    const k = `${c.clean}|${c.year ?? ""}|${c.origin}|${partTag(c.rawTitle)}`;
    const prev = map.get(k);
    map.set(k, prev ? better(prev, c) : c);
  }
  return { kept: [...map.values()], dropped: cands.length - map.size };
}

const detailsCache = new Map<number, TmdbMovieDetails>();

async function matchCandidate(c: Cand): Promise<MatchResult> {
  if (c.clean.length < 3)
    return { status: "none", confidence: 0, tmdb: null, reason: "title too short" };
  let hits = await searchMovie(c.clean, c.year);
  if (hits.length === 0 && c.year !== null) hits = await searchMovie(c.clean, null);
  let best: { id: number; sim: number; pop: number } | null = null;
  for (const h of hits) {
    const sim = Math.max(
      dice(c.clean, cleanTitle(h.title)),
      dice(c.clean, cleanTitle(h.original_title)),
    );
    if (sim >= 0.8 && (!best || sim > best.sim || (sim === best.sim && h.popularity > best.pop))) {
      best = { id: h.id, sim, pop: h.popularity };
    }
  }
  if (!best) return { status: "none", confidence: 0, tmdb: null, reason: "no similar TMDB title" };

  let d = detailsCache.get(best.id);
  if (!d) {
    d = await movieDetails(best.id);
    detailsCache.set(best.id, d);
  }
  const tmdbYear = d.release_date ? Number(d.release_date.slice(0, 4)) : null;
  // Year evidence. With no year in the title, a recent upload (published within a year of the TMDB
  // release) is weak support; anything else can never reach auto-accept and goes to review.
  let yearFactor = 0.85;
  if (c.year !== null && tmdbYear !== null) {
    const diff = Math.abs(c.year - tmdbYear);
    yearFactor = diff === 0 ? 1 : diff === 1 ? 0.9 : diff === 2 ? 0.75 : 0.4;
  } else if (c.publishedAt && tmdbYear !== null) {
    const gap = Number(c.publishedAt.slice(0, 4)) - tmdbYear;
    if (gap === 0 || gap === 1) yearFactor = 0.95;
  }
  let runtimeFactor = 0.92;
  let runtimeNote = "runtime unknown";
  if (d.runtime && c.runtimeMin > 0) {
    const off = Math.abs(c.runtimeMin - d.runtime) / d.runtime;
    runtimeFactor = off <= INGEST_CONFIG.runtimeTolerance ? 1 : off <= 0.25 ? 0.85 : 0.5;
    runtimeNote = `runtime ${c.runtimeMin} vs ${d.runtime} min`;
  }
  const confidence = Math.round(best.sim * yearFactor * runtimeFactor * 100) / 100;
  const reason = `title sim ${best.sim.toFixed(2)}, year ${c.year ?? "?"} vs ${tmdbYear ?? "?"}, ${runtimeNote}`;
  const status =
    confidence >= INGEST_CONFIG.matchAcceptConfidence
      ? "accepted"
      : confidence >= INGEST_CONFIG.matchReviewConfidence
        ? "review"
        : "none";
  return { status, confidence, tmdb: d, reason };
}

function ytSource(c: Cand): PlaybackSource {
  return c.source;
}

function uniqueSlug(base: string, used: Set<string>): string {
  let s = base;
  for (let i = 2; used.has(s); i++) s = `${base}-${i}`;
  used.add(s);
  return s;
}

function buildTitle(
  id: string,
  slug: string,
  members: Cand[],
  tmdb: TmdbMovieDetails | null,
  docByChannel: boolean,
): Title {
  const head = members[0];
  const year = tmdb?.release_date ? Number(tmdb.release_date.slice(0, 4)) : head.year;
  const runtime = tmdb?.runtime || head.runtimeMin;
  const genres = tmdb ? tmdb.genres.map((g) => g.name) : docByChannel ? ["Documentary"] : [];
  const sources = orderSources(members.map(ytSource)).slice(0, 3);
  const isDoc = genres.includes("Documentary") || members.some((m) => m.isDoc);
  const kind = "movie" as const;
  const episodes: Episode[] = [];
  const poster = tmdb?.poster_path ? IMG_POSTER + tmdb.poster_path : head.thumb;
  return {
    id,
    slug,
    kind,
    title: tmdb?.title ?? head.rawTitle.split("|")[0].trim(),
    year,
    releaseDate: tmdb?.release_date || null,
    originalLanguage: tmdb?.original_language ?? null,
    overview: tmdb?.overview || head.description,
    posterUrl: poster || null,
    backdropUrl: tmdb?.backdrop_path ? IMG_BACKDROP + tmdb.backdrop_path : head.thumb || null,
    genres,
    keywords: tmdb ? tmdb.keywords.keywords.map((k) => k.name) : [],
    runtimeMinutes: runtime || null,
    seasons: null,
    rating: tmdb && tmdb.vote_count > 0 ? Math.round(tmdb.vote_average * 10) / 10 : null,
    voteCount: tmdb?.vote_count ?? 0,
    popularity:
      tmdb?.popularity ?? Math.round(Math.max(...members.map((m) => m.popularity)) * 100) / 100,
    trendingRank: null,
    tmdbId: tmdb?.id ?? null,
    tmdbRecommendationIds: tmdb
      ? tmdb.recommendations.results.map((r) => `tmdb-movie-${r.id}`)
      : [],
    source: tmdb ? "tmdb" : head.origin,
    isDocumentary: isDoc,
    topics: [...new Set(members.flatMap((m) => m.topics))],
    collections: [...new Set(members.flatMap((m) => m.collections))],
    episodes,
    decade: decadeOf(year),
    lengthBucket: lengthBucketOf(kind, runtime || null, null),
    qualityLabel: qualityOfSources(sources),
    sources,
    primarySource: sources[0],
  };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const pilot = args.pilot === true;
  if (!pilot) {
    console.log(
      "Full ingestion is not enabled yet. Run the pilot first: npm run ingest -- --pilot",
    );
    return;
  }
  const t0 = Date.now();
  const maxTitles = Number(args["max-titles"] ?? 500);
  const ytCap = Number(args["yt-cap"] ?? 100);
  const dbPath = String(args.db ?? "data/pilot.sqlite");
  const db = openDb(dbPath);
  const problems: string[] = [];

  // ---- Stage 1: YouTube
  const approved = loadApprovedChannels();
  const channels = PILOT_CHANNELS.map((h) => approved.find((c) => c.handle === h)).filter(
    (c): c is NonNullable<typeof c> => c !== undefined,
  );
  if (channels.length !== PILOT_CHANNELS.length)
    problems.push("some pilot channels are not approved/found");
  console.log(`[1/4] YouTube: ${channels.length} approved channels, newest ${ytCap} uploads each`);
  await ingestYoutube(db, {
    channels,
    maxPerChannel: ytCap,
    quotaBudget: YOUTUBE_CONFIG.dailyQuotaBudget,
  });
  const ytUnits = counters.youtubeUnits;

  // ---- Stage 2: Archive
  const archiveStats: ArchiveStats[] = [];
  console.log(`[2/4] Internet Archive: ${PILOT_COLLECTIONS.map((c) => c.id).join(", ")}`);
  for (const col of PILOT_COLLECTIONS) {
    const s = await ingestArchiveCollection(db, col.id, { maxAccepted: 150, maxExamined: 400 });
    archiveStats.push(s);
    console.log(
      `  ${col.id}: examined ${s.examined}, accepted ${s.accepted}, rejected ${JSON.stringify(s.rejected)}`,
    );
  }

  // ---- Build candidates
  const groupByChannel = new Map(approved.map((c) => [c.channelId, c.group]));
  const pilotIds = new Set(channels.map((c) => c.channelId));
  const ytRows = (
    db.prepare("SELECT * FROM yt_videos WHERE keep = 1").all() as {
      video_id: string;
      channel_id: string;
      title: string;
      description: string;
      published_at: string;
      duration_s: number;
      definition: string;
      view_count: number;
      thumb: string;
    }[]
  ).filter((r) => pilotIds.has(r.channel_id));
  const ytCands: Cand[] = ytRows.map((r) => {
    const group = groupByChannel.get(r.channel_id) as YouTubeChannelGroup;
    const q: QualityLabel = r.definition === "hd" ? "HD" : "SD";
    return {
      key: `yt:${r.video_id}`,
      origin: "youtube",
      rawTitle: r.title,
      clean: cleanTitle(r.title),
      year: extractYear(r.title),
      runtimeMin: Math.round(r.duration_s / 60),
      quality: q,
      popularity: r.view_count / 1e6,
      description: stripUrls(r.description).slice(0, 500),
      thumb: r.thumb,
      isDoc: DOC_GROUPS.has(group),
      topics: GROUP_TOPICS[group],
      collections: [],
      publishedAt: r.published_at,
      source: { type: "youtube", videoId: r.video_id, channelId: r.channel_id, qualityLabel: q },
    };
  });
  const docCollections = new Set(PILOT_COLLECTIONS.filter((c) => c.docs).map((c) => c.id));
  const arCands: Cand[] = loadAcceptedArchive(db).map((a: ArchiveCandidate) => ({
    key: `ia:${a.identifier}`,
    origin: "archive",
    rawTitle: a.title,
    clean: cleanTitle(a.title),
    year: a.year ?? extractYear(a.title),
    runtimeMin: a.runtimeMinutes,
    quality: a.qualityLabel,
    popularity: a.downloads / 1e4,
    description: a.description,
    thumb: a.thumb,
    isDoc: docCollections.has(a.collection),
    topics: docCollections.has(a.collection) ? ["documentary"] : ["classic"],
    collections: [a.collection],
    source: {
      type: "archive",
      identifier: a.identifier,
      fileUrl: a.fileUrl,
      videoHeight: a.height,
      videoBitrate: a.bitrate,
      qualityLabel: a.qualityLabel,
      license: a.license,
    },
  }));

  const ytD = dedupe(ytCands);
  const arD = dedupe(arCands);
  // Pilot cap: ~60% YouTube (most-viewed first), rest Archive.
  const ytKept = ytD.kept
    .sort((a, b) => b.popularity - a.popularity)
    .slice(0, Math.round(maxTitles * 0.6));
  const arKept = arD.kept
    .sort((a, b) => b.popularity - a.popularity)
    .slice(0, maxTitles - ytKept.length);
  const cands = [...ytKept, ...arKept];
  console.log(
    `[3/4] TMDB matching: ${cands.length} candidates (YouTube ${ytKept.length}, Archive ${arKept.length}; ` +
      `${ytD.dropped + arD.dropped} duplicate copies dropped)`,
  );

  // ---- Stage 3: match
  const results = await pool(cands, 5, async (c, i) => {
    if (i > 0 && i % 100 === 0) console.log(`  matched ${i}/${cands.length}`);
    try {
      return await matchCandidate(c);
    } catch (err) {
      problems.push(`match failed for "${c.rawTitle}": ${String(err).slice(0, 80)}`);
      return { status: "none", confidence: 0, tmdb: null, reason: "error" } as MatchResult;
    }
  });

  // ---- Stage 4: merge
  console.log("[4/4] Merging into catalog");
  db.exec("DELETE FROM titles");
  const used = new Set<string>();
  const groups = new Map<number, { tmdb: TmdbMovieDetails; members: Cand[] }>();
  const standalone: Cand[] = [];
  const review: MatchReviewEntry[] = [];
  cands.forEach((c, i) => {
    const r = results[i];
    if (r.status === "accepted" && r.tmdb && partTag(c.rawTitle) === "") {
      const g = groups.get(r.tmdb.id) ?? { tmdb: r.tmdb, members: [] };
      g.members.push(c);
      groups.set(r.tmdb.id, g);
      return;
    }
    standalone.push(c);
    if (
      (r.status === "review" || (r.status === "accepted" && partTag(c.rawTitle) !== "")) &&
      r.tmdb
    ) {
      review.push({
        ...(c.origin === "youtube"
          ? { youtubeVideoId: (c.source as { videoId: string }).videoId }
          : { archiveIdentifier: (c.source as { identifier: string }).identifier }),
        candidateTitleId: `tmdb-movie-${r.tmdb.id}`,
        reason: `"${c.rawTitle}" vs "${r.tmdb.title}": ${r.reason}${partTag(c.rawTitle) ? " (multi-part upload, not auto-merged)" : ""}`,
        confidence: r.confidence,
      });
    }
  });

  const titles: Title[] = [];
  for (const [tmdbId, g] of groups) {
    // Keep at most the best YouTube copy and the best Archive copy per TMDB title.
    const bestYt = g.members
      .filter((m) => m.origin === "youtube")
      .reduce<Cand | null>((a, m) => (a ? better(a, m) : m), null);
    const bestIa = g.members
      .filter((m) => m.origin === "archive")
      .reduce<Cand | null>((a, m) => (a ? better(a, m) : m), null);
    const members = [bestYt, bestIa].filter((m): m is Cand => m !== null);
    const slug = uniqueSlug(`${slugify(g.tmdb.title)}-${g.tmdb.release_date.slice(0, 4)}`, used);
    titles.push(buildTitle(`tmdb-movie-${tmdbId}`, slug, members, g.tmdb, false));
  }
  for (const c of standalone) {
    const id =
      c.origin === "youtube"
        ? `youtube-${(c.source as { videoId: string }).videoId}`
        : `archive-${(c.source as { identifier: string }).identifier}`;
    const slug = uniqueSlug(
      `${slugify(c.rawTitle.split("|")[0])}${c.year ? "-" + c.year : ""}`,
      used,
    );
    titles.push(buildTitle(id, slug, [c], null, c.isDoc));
  }
  db.transaction(() => titles.forEach((t) => upsertTitle(db, t)))();
  fs.writeFileSync("data/match-review.json", JSON.stringify(review, null, 2));

  // ---- Validation
  const approvedIds = new Set(approved.map((c) => c.channelId));
  const slugs = new Set<string>();
  let bad = 0;
  const fail = (msg: string): void => {
    bad++;
    problems.push(msg);
  };
  for (const t of allTitles(db)) {
    if (slugs.has(t.slug)) fail(`duplicate slug ${t.slug}`);
    slugs.add(t.slug);
    if (
      t.primarySource !== t.sources[0] &&
      JSON.stringify(t.primarySource) !== JSON.stringify(t.sources[0])
    )
      bad++;
    for (const s of t.sources) {
      if (s.type === "youtube" && !approvedIds.has(s.channelId))
        fail(`unapproved channel on ${t.id}`);
      if ((s.type === "archive" || s.type === "direct") && !s.license)
        fail(`no licence on ${t.id}`);
      if (s.type !== "external" && s.qualityLabel === "Low" && !INGEST_CONFIG.includeLowQuality)
        fail(`Low quality on ${t.id}`);
    }
    if (
      t.sources[0].type !== "external" &&
      (t.runtimeMinutes ?? 0) < INGEST_CONFIG.minFeatureMinutes
    )
      fail(`short runtime ${t.id}`);
  }

  // ---- Report
  const secs = Math.round((Date.now() - t0) / 1000);
  const all = allTitles(db);
  const count = <K extends string>(f: (t: Title) => K): Record<string, number> => {
    const o: Record<string, number> = {};
    for (const t of all) o[f(t)] = (o[f(t)] ?? 0) + 1;
    return o;
  };
  const matchCounts = { accepted: 0, review: 0, none: 0 };
  results.forEach((r) => matchCounts[r.status]++);
  const report = {
    titles: all.length,
    primarySource: count((t) => t.primarySource.type),
    withBothYoutubeAndArchive: all.filter((t) => t.sources.length > 1).length,
    quality: count((t) => t.qualityLabel ?? "none"),
    documentaries: all.filter((t) => t.isDocumentary).length,
    tmdbEnriched: all.filter((t) => t.tmdbId !== null).length,
    matching: matchCounts,
    uncertainMatchesLogged: review.length,
    duplicatesDropped: { youtube: ytD.dropped, archive: arD.dropped },
    archive: archiveStats,
    quotaAndRequests: {
      youtubeUnits: ytUnits,
      tmdbRequests: counters.tmdbRequests,
      archiveRequests: counters.archiveRequests,
    },
    seconds: secs,
    validationFailures: bad,
    problems: problems.slice(0, 20),
  };
  fs.writeFileSync("data/pilot-report.json", JSON.stringify(report, null, 2));
  console.log("\n=== PILOT REPORT ===");
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
