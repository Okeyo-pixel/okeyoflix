/**
 * Ingestion orchestrator (resumable, quota-budgeted).
 *   npm run ingest -- --pilot                     small end-to-end sample (data/pilot.sqlite)
 *   npm run ingest                                full run (data/catalog.sqlite), all stages
 *   npm run ingest -- --stage tmdb,youtube        only some stages: tmdb, youtube, archive, direct, merge
 *   npm run ingest -- --max-minutes 45            stop cleanly after N minutes; re-run to resume
 * State lives in SQLite, so every stage is incremental.
 */
import fs from "node:fs";
import type {
  Episode,
  MatchReviewEntry,
  PlaybackSource,
  ProvidersByTitle,
  QualityLabel,
  SportVideoKind,
  Title,
  YouTubeChannelGroup,
} from "../src/lib/types.ts";
import { ARCHIVE_COLLECTIONS, INGEST_CONFIG, YOUTUBE_CONFIG } from "../src/config/ingest.ts";
import { PROFILES, SHARED_ROWS } from "../src/config/profiles.ts";
import { decadeOf, lengthBucketOf, orderSources, qualityOfSources } from "../src/lib/derive.ts";
import { resolveRule } from "../src/lib/rules.ts";
import { allTitles, openDb, upsertTitle } from "./lib/db.ts";
import type { Db } from "./lib/db.ts";
import { IMG_BACKDROP, IMG_POSTER, fetchRaw, search } from "./lib/tmdb.ts";
import type { RawTmdb } from "./lib/tmdb.ts";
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
import { ingestTmdb, loadAllRaw } from "./ingest-tmdb.ts";
import { ingestDirect, loadDirect } from "./ingest-direct.ts";
import { groupSeries } from "./group-series.ts";
import type { SeriesGroup } from "./group-series.ts";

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
const PILOT_COLLECTIONS = ["feature_films", "fadimandocumentaries"];
const DOC_COLLECTIONS = new Set(["fadimandocumentaries", "bbs_documentary"]);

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

export interface Cand {
  key: string;
  origin: "youtube" | "archive" | "direct";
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
  language?: string | null;
}

interface MatchResult {
  status: "accepted" | "review" | "none";
  confidence: number;
  tmdb: RawTmdb | null;
  reason: string;
}

const QRANK: Record<QualityLabel, number> = { Low: 0, SD: 1, HD: 2 };

function better(a: Cand, b: Cand): Cand {
  if (QRANK[a.quality] !== QRANK[b.quality]) return QRANK[a.quality] > QRANK[b.quality] ? a : b;
  return a.popularity >= b.popularity ? a : b;
}

/** Keeps only the best copy among candidates with the same normalised title + year (parts stay separate). */
function dedupe(cands: Cand[]): { kept: Cand[]; dropped: number } {
  const map = new Map<string, Cand>();
  for (const c of cands) {
    const k = `${c.clean}|${c.year ?? ""}|${c.origin}|${partTag(c.rawTitle)}`;
    const prev = map.get(k);
    map.set(k, prev ? better(prev, c) : c);
  }
  return { kept: [...map.values()], dropped: cands.length - map.size };
}

function titleKey(kind: "movie" | "tv", id: number): string {
  return `${kind}:${id}`;
}

async function matchCandidate(
  db: Db,
  rawMap: Map<string, RawTmdb>,
  region: string,
  c: Cand,
): Promise<MatchResult> {
  if (c.clean.length < 3)
    return { status: "none", confidence: 0, tmdb: null, reason: "title too short" };
  let hits = await search("movie", c.clean, c.year);
  if (hits.length === 0 && c.year !== null) hits = await search("movie", c.clean, null);
  let best: { id: number; sim: number; pop: number } | null = null;
  for (const h of hits) {
    const sim = Math.max(
      dice(c.clean, cleanTitle(h.title ?? "")),
      dice(c.clean, cleanTitle(h.original_title ?? "")),
    );
    if (sim >= 0.8 && (!best || sim > best.sim || (sim === best.sim && h.popularity > best.pop))) {
      best = { id: h.id, sim, pop: h.popularity };
    }
  }
  if (!best) return { status: "none", confidence: 0, tmdb: null, reason: "no similar TMDB title" };

  let d = rawMap.get(titleKey("movie", best.id));
  if (!d) {
    d = await fetchRaw("movie", best.id, region);
    rawMap.set(titleKey("movie", best.id), d);
    db.prepare("INSERT OR REPLACE INTO tmdb_raw (kind, id, data) VALUES (?, ?, ?)").run(
      "movie",
      best.id,
      JSON.stringify(d),
    );
  }
  const tmdbYear = d.releaseDate ? Number(d.releaseDate.slice(0, 4)) : null;
  // Year evidence. With no year in the title, a recent upload (published within a year of the
  // TMDB release) is weak support; anything else can never reach auto-accept and goes to review.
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

function uniqueSlug(base: string, used: Set<string>): string {
  let s = base;
  for (let i = 2; used.has(s); i++) s = `${base}-${i}`;
  used.add(s);
  return s;
}

function fromRaw(raw: RawTmdb, slug: string, members: Cand[]): Title {
  const kind = raw.kind === "movie" ? "movie" : "series";
  const year = raw.releaseDate ? Number(raw.releaseDate.slice(0, 4)) : null;
  const first = members[0];
  // For playable titles the file that actually plays is the source of truth for runtime.
  const runtime = first?.runtimeMin || raw.runtime || null;
  const sources = orderSources(members.map((m) => m.source)).slice(0, 3);
  const genres = raw.genres;
  return {
    id: `tmdb-${raw.kind}-${raw.id}`,
    slug,
    kind,
    title: raw.title,
    year,
    releaseDate: raw.releaseDate,
    originalLanguage: raw.language,
    originCountries: raw.originCountries ?? [],
    overview: raw.overview || first?.description || "",
    posterUrl: raw.poster ? IMG_POSTER + raw.poster : (first?.thumb ?? null),
    backdropUrl: raw.backdrop ? IMG_BACKDROP + raw.backdrop : (first?.thumb ?? null),
    genres,
    keywords: raw.keywords,
    // Older cached records (before Phase 4) have no cast/trailer: default to empty.
    cast: raw.cast ?? [],
    trailerYouTubeId: raw.trailerKey ?? null,
    runtimeMinutes: runtime,
    seasons: raw.seasons,
    rating: raw.rating,
    voteCount: raw.voteCount,
    popularity: raw.popularity,
    trendingRank: raw.trendingRank,
    tmdbId: raw.id,
    tmdbRecommendationIds: raw.recs.map((id) => `tmdb-${raw.kind}-${id}`),
    source: "tmdb",
    isDocumentary: genres.includes("Documentary") || members.some((m) => m.isDoc),
    topics: [...new Set(members.flatMap((m) => m.topics))],
    collections: [...new Set(members.flatMap((m) => m.collections))],
    episodes: [] as Episode[],
    decade: decadeOf(year),
    lengthBucket: lengthBucketOf(kind, runtime, raw.seasons),
    qualityLabel: qualityOfSources(sources),
    sources,
    primarySource: sources[0],
  };
}

function standalone(c: Cand, slug: string, id: string): Title {
  const sources = orderSources([c.source]);
  const year = c.year;
  return {
    id,
    slug,
    kind: "movie",
    title: c.rawTitle.split("|")[0].trim(),
    year,
    releaseDate: null,
    originalLanguage: c.language ?? null,
    originCountries: [],
    overview: c.description,
    posterUrl: c.thumb || null,
    backdropUrl: c.thumb || null,
    genres: c.isDoc ? ["Documentary"] : [],
    keywords: [],
    cast: [],
    trailerYouTubeId: null,
    runtimeMinutes: c.runtimeMin || null,
    seasons: null,
    rating: null,
    voteCount: 0,
    popularity: Math.round(c.popularity * 100) / 100,
    trendingRank: null,
    tmdbId: null,
    tmdbRecommendationIds: [],
    source:
      c.origin === "youtube"
        ? "youtube"
        : c.source.type === "direct"
          ? c.source.provider
          : "archive",
    isDocumentary: c.isDoc,
    topics: c.topics,
    collections: c.collections,
    episodes: [],
    decade: decadeOf(year),
    lengthBucket: lengthBucketOf("movie", c.runtimeMin || null, null),
    qualityLabel: qualityOfSources(sources),
    sources,
    primarySource: sources[0],
  };
}

function seriesTitle(g: SeriesGroup, slug: string): Title {
  const eps = g.episodes;
  const seasons = Math.max(...eps.map((e) => e.season));
  const primary = eps[0].primarySource;
  return {
    id: `archive-series-${slugify(g.name)}`,
    slug,
    kind: "series",
    title: g.name,
    year: g.year,
    releaseDate: null,
    originalLanguage: null,
    originCountries: [],
    overview: g.description,
    posterUrl: g.thumb,
    backdropUrl: g.thumb,
    genres: g.isDoc ? ["Documentary"] : [],
    keywords: [],
    cast: [],
    trailerYouTubeId: null,
    runtimeMinutes: eps[0]?.runtimeMinutes ?? null,
    seasons,
    rating: null,
    voteCount: 0,
    popularity: Math.round(g.popularity * 100) / 100,
    trendingRank: null,
    tmdbId: null,
    tmdbRecommendationIds: [],
    source: "archive",
    isDocumentary: g.isDoc,
    topics: ["classic", "tv"],
    collections: g.collections,
    episodes: eps,
    decade: decadeOf(g.year),
    lengthBucket: lengthBucketOf("series", null, seasons),
    qualityLabel: qualityOfSources(eps.flatMap((e) => e.sources)),
    sources: [primary],
    primarySource: primary,
  };
}

// ------------------------------------------------------------------ sports (Phase 6c)

/** Uploads that aren't sport itself: press conferences, podcasts, previews, weigh-ins… */
const SPORTS_SKIP =
  /\b(press conference|presser|podcast|interview|reaction|preview|predictions?|weigh-?ins?|face-?offs?|media day|watch ?along|q ?& ?a|live stream|livestream|ceremony|trailer|teaser|announcement|hype)\b/i;

function sportVideoKind(title: string, secs: number): SportVideoKind {
  const s = title.toLowerCase();
  if (
    /\b(documentary|the story of|all access|behind the scenes|embedded|countdown|unseen|journey)\b/.test(
      s,
    ) &&
    !/highlights/.test(s)
  )
    return "documentary";
  if (
    /\b(highlights|recap|best (of|moments)|top \d+|all goals|compilation|knockouts|finishes)\b/.test(
      s,
    )
  )
    return "highlights";
  if (
    /\b(full (match|game|fight|replay|event|race)|free fight|replay|full-length|classic match)\b/.test(
      s,
    ) ||
    secs >= 60 * 60
  )
    return "full-match";
  return "highlights";
}

/** Sports uploads become standalone titles (never TMDB-matched). */
function sportsTitles(
  db: Db,
  approved: ReturnType<typeof loadApprovedChannels>,
  used: Set<string>,
): Title[] {
  const byChannel = new Map(
    approved.filter((c) => c.group === "sports" && c.sport).map((c) => [c.channelId, c]),
  );
  const rows = db.prepare("SELECT * FROM yt_videos WHERE keep = 1").all() as {
    video_id: string;
    channel_id: string;
    title: string;
    description: string;
    published_at: string;
    duration_s: number;
    definition: string;
    view_count: number;
    thumb: string;
  }[];
  const out: Title[] = [];
  let skipped = 0;
  for (const r of rows) {
    const ch = byChannel.get(r.channel_id);
    if (!ch?.sport) continue;
    if (SPORTS_SKIP.test(r.title)) {
      skipped++;
      continue;
    }
    const q: QualityLabel = r.definition === "hd" ? "HD" : "SD";
    const source: PlaybackSource = {
      type: "youtube",
      videoId: r.video_id,
      channelId: r.channel_id,
      qualityLabel: q,
    };
    const year = Number(r.published_at.slice(0, 4)) || null;
    const videoKind = sportVideoKind(r.title, r.duration_s);
    const runtime = Math.max(1, Math.round(r.duration_s / 60));
    out.push({
      id: `youtube-${r.video_id}`,
      slug: uniqueSlug(`${slugify(r.title).slice(0, 80)}-${r.video_id.toLowerCase()}`, used),
      kind: "movie",
      title: r.title.trim(),
      year,
      releaseDate: r.published_at.slice(0, 10),
      originalLanguage: null,
      originCountries: [],
      overview: stripUrls(r.description).slice(0, 500),
      posterUrl: r.thumb || null,
      backdropUrl: r.thumb || null,
      genres: videoKind === "documentary" ? ["Documentary"] : [],
      keywords: [],
      cast: [],
      trailerYouTubeId: null,
      runtimeMinutes: runtime,
      seasons: null,
      rating: null,
      voteCount: 0,
      popularity: Math.round((r.view_count / 1e6) * 100) / 100,
      trendingRank: null,
      tmdbId: null,
      tmdbRecommendationIds: [],
      source: "youtube",
      isDocumentary: videoKind === "documentary",
      topics: ["sports"],
      collections: [],
      episodes: [],
      decade: decadeOf(year),
      lengthBucket: lengthBucketOf("movie", runtime, null),
      qualityLabel: q,
      sources: [source],
      primarySource: source,
      sport: ch.sport,
      league: ch.league,
      videoKind,
      publishedAt: r.published_at,
    });
  }
  const kinds: Record<string, number> = {};
  for (const t of out)
    kinds[`${t.sport}/${t.videoKind}`] = (kinds[`${t.sport}/${t.videoKind}`] ?? 0) + 1;
  console.log(`[sports] ${out.length} titles (${skipped} press/talk uploads skipped)`, kinds);
  return out;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const pilot = args.pilot === true;
  const t0 = Date.now();
  const maxMinutes = Number(args["max-minutes"] ?? (pilot ? 30 : 600));
  const deadline = t0 + maxMinutes * 60_000;
  const stages = new Set(
    String(
      args.stage ?? (pilot ? "youtube,archive,merge" : "tmdb,youtube,sports,archive,direct,merge"),
    ).split(","),
  );
  const dbPath = String(args.db ?? (pilot ? "data/pilot.sqlite" : "data/catalog.sqlite"));
  const region = process.env.WATCH_REGION ?? "KE";
  const maxTitles = Number(args["max-titles"] ?? (pilot ? 500 : Infinity));
  const ytCap = Number(args["yt-cap"] ?? (pilot ? 100 : YOUTUBE_CONFIG.maxVideosPerChannel));
  const db = openDb(dbPath);
  const problems: string[] = [];
  const approved = loadApprovedChannels();

  let channels = approved.filter((c) => c.group !== "sports");
  if (pilot) {
    channels = PILOT_CHANNELS.map((h) => approved.find((c) => c.handle === h)).filter(
      (c): c is NonNullable<typeof c> => c !== undefined,
    );
  }
  const collections = pilot
    ? PILOT_COLLECTIONS
    : ARCHIVE_COLLECTIONS.filter((c) => !c.verify && !c.topics.includes("sports")).map((c) => c.id);

  if (stages.has("tmdb")) {
    console.log("[tmdb] genre sweeps, keywords, seeds, trending, details + KE providers");
    await ingestTmdb(db, { region, pagesPerSort: Number(args["tmdb-pages"] ?? 8), deadline });
  }
  if (stages.has("youtube")) {
    console.log(`[youtube] ${channels.length} approved channels, newest ${ytCap} uploads each`);
    await ingestYoutube(db, {
      channels,
      maxPerChannel: ytCap,
      quotaBudget: YOUTUBE_CONFIG.dailyQuotaBudget,
    });
    console.log(`  YouTube quota used this run: ${counters.youtubeUnits} units`);
  }
  if (stages.has("sports") && !pilot) {
    // Phase 6c: official league / promotion channels; incremental (stops at the newest known
    // upload), so a daily `--stage sports,merge` only reads new highlights.
    const sportsChannels = approved.filter((c) => c.group === "sports");
    console.log(`[sports] ${sportsChannels.length} approved sports channels`);
    const before = counters.youtubeUnits;
    await ingestYoutube(db, {
      channels: sportsChannels,
      maxPerChannel: YOUTUBE_CONFIG.sportsMaxPerChannel,
      quotaBudget: YOUTUBE_CONFIG.dailyQuotaBudget,
    });
    console.log(`  sports quota used: ${counters.youtubeUnits - before} units`);
  }
  const archiveStats: ArchiveStats[] = [];
  if (stages.has("archive")) {
    console.log(`[archive] ${collections.join(", ")}`);
    for (const id of collections) {
      if (Date.now() > deadline) break;
      const s = await ingestArchiveCollection(db, id, {
        maxAccepted: pilot ? 150 : 1e9,
        maxExamined: pilot ? 400 : Number(args["archive-examine"] ?? 6000),
        deadline,
      });
      archiveStats.push(s);
      console.log(
        `  ${id}: examined ${s.examined}, accepted ${s.accepted}, rejected ${JSON.stringify(s.rejected)}`,
      );
    }
  }
  if (stages.has("direct") && !pilot) {
    console.log("[direct] Wikimedia Commons long-form video");
    await ingestDirect(db, { deadline });
  }
  if (!stages.has("merge")) {
    console.log("stages done (no merge)", counters, `${Math.round((Date.now() - t0) / 1000)}s`);
    return;
  }

  // ------------------------------------------------------------------ merge
  console.log("[merge] building candidates");
  const groupByChannel = new Map(approved.map((c) => [c.channelId, c.group]));
  const newsTalk = new Set(
    approved.filter((c) => c.contentType === "news-talk").map((c) => c.channelId),
  );
  const chanIds = new Set(channels.map((c) => c.channelId));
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
  ).filter((r) => chanIds.has(r.channel_id));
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
      // news/talk channels: never documentaries, tagged "news" (still searchable, own row later)
      isDoc: DOC_GROUPS.has(group) && !newsTalk.has(r.channel_id),
      topics: newsTalk.has(r.channel_id)
        ? ["news", ...GROUP_TOPICS[group].filter((t) => t !== "documentary")]
        : GROUP_TOPICS[group],
      collections: [],
      publishedAt: r.published_at,
      source: { type: "youtube", videoId: r.video_id, channelId: r.channel_id, qualityLabel: q },
    };
  });

  const archive = loadAcceptedArchive(db).filter((a) => collections.includes(a.collection));
  const grouped = groupSeries(archive.filter((a) => a.collection === "classic_tv"));
  const leftover = new Set(grouped.leftover);
  const nonTv = archive.filter((a) => a.collection !== "classic_tv" || leftover.has(a.identifier));
  const arCands: Cand[] = nonTv.map((a: ArchiveCandidate) => ({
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
    isDoc: DOC_COLLECTIONS.has(a.collection),
    topics: DOC_COLLECTIONS.has(a.collection)
      ? ["documentary"]
      : (ARCHIVE_COLLECTIONS.find((c) => c.id === a.collection)?.topics ?? ["classic"]),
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
  const dirCands: Cand[] = pilot ? [] : loadDirect(db);

  const ytD = dedupe(ytCands);
  const arD = dedupe(arCands);
  const dirD = dedupe(dirCands);
  let cands: Cand[];
  if (Number.isFinite(maxTitles)) {
    const ytKept = ytD.kept
      .sort((a, b) => b.popularity - a.popularity)
      .slice(0, Math.round(maxTitles * 0.6));
    cands = [
      ...ytKept,
      ...arD.kept.sort((a, b) => b.popularity - a.popularity).slice(0, maxTitles - ytKept.length),
    ];
  } else cands = [...ytD.kept, ...arD.kept, ...dirD.kept];
  console.log(
    `[merge] TMDB matching ${cands.length} candidates (YouTube ${ytD.kept.length}, Archive ${arD.kept.length}, direct ${dirD.kept.length})`,
  );

  const rawMap = new Map(loadAllRaw(db).map((r) => [titleKey(r.kind, r.id), r]));
  // Match cache: a candidate is re-matched only if it is new or its cleaned title/year changed,
  // so weekly refreshes only pay for new uploads.
  const getCached = db.prepare("SELECT data FROM match_cache WHERE key = ?");
  const putCached = db.prepare("INSERT OR REPLACE INTO match_cache (key, data) VALUES (?, ?)");
  let cacheHits = 0;
  const results = await pool(cands, 6, async (c, i) => {
    if (i > 0 && i % 500 === 0) console.log(`  matched ${i}/${cands.length}`);
    const sig = `${c.clean}|${c.year ?? ""}|${c.runtimeMin}`;
    const hit = getCached.get(c.key) as { data: string } | undefined;
    if (hit) {
      const m = JSON.parse(hit.data) as {
        sig: string;
        status: MatchResult["status"];
        confidence: number;
        tmdbId: number | null;
        reason: string;
      };
      if (m.sig === sig) {
        let tmdb = m.tmdbId !== null ? (rawMap.get(titleKey("movie", m.tmdbId)) ?? null) : null;
        if (m.tmdbId !== null && !tmdb) {
          tmdb = await fetchRaw("movie", m.tmdbId, region);
          rawMap.set(titleKey("movie", m.tmdbId), tmdb);
        }
        cacheHits++;
        return {
          status: m.status,
          confidence: m.confidence,
          tmdb,
          reason: m.reason,
        } as MatchResult;
      }
    }
    try {
      const r = await matchCandidate(db, rawMap, region, c);
      putCached.run(
        c.key,
        JSON.stringify({
          sig,
          status: r.status,
          confidence: r.confidence,
          tmdbId: r.tmdb?.id ?? null,
          reason: r.reason,
        }),
      );
      return r;
    } catch (err) {
      problems.push(`match failed for "${c.rawTitle}": ${String(err).slice(0, 80)}`);
      return { status: "none", confidence: 0, tmdb: null, reason: "error" } as MatchResult;
    }
  });

  console.log("[merge] building titles");
  const used = new Set<string>();
  const byRaw = new Map<string, Cand[]>();
  const loose: Cand[] = [];
  const review: MatchReviewEntry[] = [];
  cands.forEach((c, i) => {
    const r = results[i];
    if (r.status === "accepted" && r.tmdb && partTag(c.rawTitle) === "") {
      const k = titleKey("movie", r.tmdb.id);
      byRaw.set(k, [...(byRaw.get(k) ?? []), c]);
      return;
    }
    loose.push(c);
    if (
      (r.status === "review" || (r.status === "accepted" && partTag(c.rawTitle) !== "")) &&
      r.tmdb
    ) {
      review.push({
        ...(c.source.type === "youtube"
          ? { youtubeVideoId: c.source.videoId }
          : c.source.type === "archive"
            ? { archiveIdentifier: c.source.identifier }
            : {}),
        candidateTitleId: `tmdb-movie-${r.tmdb.id}`,
        reason: `"${c.rawTitle}" vs "${r.tmdb.title}": ${r.reason}${partTag(c.rawTitle) ? " (multi-part upload, not auto-merged)" : ""}`,
        confidence: r.confidence,
      });
    }
  });

  db.exec("DELETE FROM titles");
  const titles: Title[] = [];
  const providers: ProvidersByTitle = {};
  for (const raw of rawMap.values()) {
    if (!raw.poster && !raw.overview) continue;
    const members = byRaw.get(titleKey(raw.kind, raw.id)) ?? [];
    const bestYt = members
      .filter((m) => m.origin === "youtube")
      .reduce<Cand | null>((a, m) => (a ? better(a, m) : m), null);
    const bestIa = members
      .filter((m) => m.origin !== "youtube")
      .reduce<Cand | null>((a, m) => (a ? better(a, m) : m), null);
    const chosen = [bestYt, bestIa].filter((m): m is Cand => m !== null);
    const yr = raw.releaseDate?.slice(0, 4) ?? "";
    const slug = uniqueSlug(
      `${slugify(raw.title)}${yr ? "-" + yr : ""}${raw.kind === "tv" ? "-tv" : ""}`,
      used,
    );
    const t = fromRaw(raw, slug, chosen);
    titles.push(t);
    if (t.primarySource.type === "external" && raw.providers.length > 0)
      providers[t.id] = raw.providers;
  }
  for (const c of loose) {
    const id =
      c.source.type === "youtube"
        ? `youtube-${c.source.videoId}`
        : c.source.type === "archive"
          ? `archive-${c.source.identifier}`
          : `direct-${c.key}`;
    const slug = uniqueSlug(
      `${slugify(c.rawTitle.split("|")[0])}${c.year ? "-" + c.year : ""}`,
      used,
    );
    titles.push(standalone(c, slug, id));
  }
  for (const g of grouped.series) {
    const slug = uniqueSlug(`${slugify(g.name)}${g.year ? "-" + g.year : ""}`, used);
    titles.push(seriesTitle(g, slug));
  }
  if (!pilot) titles.push(...sportsTitles(db, approved, used));
  db.transaction(() => titles.forEach((t) => upsertTitle(db, t)))();
  fs.writeFileSync("data/match-review.json", JSON.stringify(review, null, 2));
  if (!pilot) fs.writeFileSync("data/providers.json", JSON.stringify(providers));

  // ------------------------------------------------------------ validation
  const approvedIds = new Set(approved.map((c) => c.channelId));
  const slugs = new Set<string>();
  let bad = 0;
  const fail = (msg: string): void => {
    bad++;
    if (problems.length < 30) problems.push(msg);
  };
  const all = allTitles(db);
  for (const t of all) {
    if (slugs.has(t.slug)) fail(`duplicate slug ${t.slug}`);
    slugs.add(t.slug);
    if (JSON.stringify(t.primarySource) !== JSON.stringify(t.sources[0]))
      fail(`primarySource mismatch ${t.id}`);
    for (const s of t.sources) {
      if (s.type === "youtube" && !approvedIds.has(s.channelId))
        fail(`unapproved channel on ${t.id}`);
      if ((s.type === "archive" || s.type === "direct") && !s.license)
        fail(`no licence on ${t.id}`);
      if (s.type !== "external" && s.qualityLabel === "Low" && !INGEST_CONFIG.includeLowQuality) {
        fail(`Low quality on ${t.id}`);
      }
    }
    if (
      t.kind === "movie" &&
      t.sources[0].type !== "external" &&
      (t.runtimeMinutes ?? 0) < INGEST_CONFIG.minFeatureMinutes
    ) {
      fail(`short runtime ${t.id}`);
    }
  }

  // ----------------------------------------------------------------- report
  const count = <K extends string>(f: (t: Title) => K): Record<string, number> => {
    const o: Record<string, number> = {};
    for (const t of all) o[f(t)] = (o[f(t)] ?? 0) + 1;
    return o;
  };
  const seedSimilar = JSON.parse(
    (
      db.prepare("SELECT value FROM kv WHERE key = 'seedSimilar'").get() as
        { value: string } | undefined
    )?.value ?? "{}",
  ) as Record<string, string[]>;
  const ctx = { currentYear: new Date().getFullYear(), seedSimilar };
  const rowSizes: Record<string, Record<string, number>> = {};
  for (const [pid, p] of Object.entries(PROFILES)) {
    rowSizes[pid] = {};
    for (const row of [...p.rows, ...SHARED_ROWS]) {
      if (row.source.type === "rule")
        rowSizes[pid][row.id] = resolveRule(all, row.source.rule, ctx, 1e9).length;
    }
  }
  const smallRows = Object.entries(rowSizes).flatMap(([pid, rows]) =>
    Object.entries(rows)
      .filter(([, n]) => n < 30)
      .map(([id, n]) => `${pid}/${id}=${n}`),
  );
  const matchCounts = { accepted: 0, review: 0, none: 0 };
  results.forEach((r) => matchCounts[r.status]++);
  const playable = all.filter((t) => t.primarySource.type !== "external");
  const report = {
    titles: all.length,
    catalogOnly: all.length - playable.length,
    playable: playable.length,
    playableDocumentaries: playable.filter((t) => t.isDocumentary).length,
    byKind: count((t) => t.kind),
    primarySource: count((t) => t.primarySource.type),
    withMultipleSources: all.filter((t) => t.sources.length > 1).length,
    quality: count((t) => t.qualityLabel ?? "catalog-only"),
    seriesWithEpisodes: all.filter((t) => t.episodes.length > 0).length,
    episodes: all.reduce((n, t) => n + t.episodes.length, 0),
    withKenyaProviders: Object.keys(providers).length,
    matching: matchCounts,
    matchCacheHits: cacheHits,
    uncertainMatchesLogged: review.length,
    duplicatesDropped: { youtube: ytD.dropped, archive: arD.dropped, direct: dirD.dropped },
    archive: archiveStats.map((s) => ({
      c: s.collection,
      examined: s.examined,
      accepted: s.accepted,
      rejected: s.rejected,
    })),
    rowsUnder30: smallRows,
    quotaAndRequests: {
      youtubeUnits: counters.youtubeUnits,
      tmdbRequests: counters.tmdbRequests,
      archiveRequests: counters.archiveRequests,
    },
    seconds: Math.round((Date.now() - t0) / 1000),
    validationFailures: bad,
    problems: problems.slice(0, 20),
  };
  fs.writeFileSync(
    pilot ? "data/pilot-report.json" : "data/ingest-report.json",
    JSON.stringify(report, null, 2),
  );
  fs.writeFileSync(
    pilot ? "data/pilot-rows.json" : "data/ingest-rows.json",
    JSON.stringify(rowSizes, null, 2),
  );
  console.log("\n=== REPORT ===");
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
