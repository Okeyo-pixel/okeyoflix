// Writes the slim, read-only catalog the site ships with: data/catalog.db
//   - titles: indexed columns for browse/search, a small `card` JSON, and the full Title
//     (brotli-compressed) for detail pages
//   - rows / row_items: every rule row of every profile and page, resolved once here
//     (ordered title ids, up to SEE_ALL_CAP each, so "See all" pages need no rule engine)
// Each export writes a new versioned file (data/catalog-<stamp>.db) and then points
// data/catalog.json at it, so a running server (which keeps the old file open; Windows can't
// replace open files) switches over without a restart. Older versions are deleted when free.
//   node scripts/export-catalog.ts [workDbPath]
import crypto from "node:crypto";
import fs from "node:fs";
import zlib from "node:zlib";
import Database from "better-sqlite3";
import { PAGES } from "../src/config/pages.ts";
import { SPORTS, sportRows } from "../src/config/sports.ts";
import { PROFILES, QUALITY, SHARED_ROWS } from "../src/config/profiles.ts";
import {
  type ArtContext,
  chooseArt,
  cleanFileTitle,
  looksLikeFileName,
} from "../src/lib/artwork.ts";
import { toCard } from "../src/lib/card.ts";
import { isPlayable, isSensitive, resolveRule, type RuleContext } from "../src/lib/rules.ts";
import {
  type PlaybackSource,
  type ProvidersByTitle,
  type Row,
  type RowRule,
  type SourceCheck,
  sourceKey,
  type Title,
  type UnplayableReason,
} from "../src/lib/types.ts";
import { allTitles, openDb } from "./lib/db.ts";
import { browseExtras, recommenderExtras, type ExtraRow } from "./lib/extra-rows.ts";

/** "See all" pages page through at most this many titles per row. */
const SEE_ALL_CAP = 1000;
/** Rows shown on a page are trimmed to this many cards. */
const ROW_DISPLAY = 40;
/** Rows with fewer titles than this are hidden. */
const MIN_ROW = 6;
// Requests sample each row's cards from its first ~200 titles (src/lib/catalog.ts getRowPool).
/** Hero candidates kept per profile/page. */
const HERO_POOL = 120;

const src = openDb(process.argv[2] ?? "data/catalog.sqlite");
const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
const outName = `catalog-${stamp}.db`;
const out = `data/${outName}`;
const tmp = `${out}.tmp`;
fs.rmSync(tmp, { force: true });

const providers = JSON.parse(fs.readFileSync("data/providers.json", "utf8")) as ProvidersByTitle;
const titles = allTitles(src);
const kv = (key: string): string | undefined =>
  (src.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined)
    ?.value;
const ctx: RuleContext = {
  currentYear: new Date().getFullYear(),
  seedSimilar: JSON.parse(kv("seedSimilar") ?? "{}") as Record<string, string[]>,
  kenyaIds: new Set(Object.keys(providers).filter((id) => providers[id]?.length)),
};
// Seeds added to profiles after the last ingest are resolved locally (no API calls): the seed
// is the catalog title with that name (most votes) plus its stored TMDB recommendations, the
// same "similar" set ingestion builds. Seeds not in the catalog are reported.
{
  const wanted = new Set<string>();
  const collect = (r: Partial<RowRule>): void => {
    r.similarToSeeds?.forEach((s) => wanted.add(s));
    r.any?.forEach(collect);
  };
  for (const p of Object.values(PROFILES)) {
    p.taste?.seeds.forEach((s) => wanted.add(s));
    for (const row of p.rows) if (row.source.type === "rule") collect(row.source.rule);
    p.taste?.boosts?.forEach((b) => collect(b.filter));
    if (p.taste?.lowerBar) collect(p.taste.lowerBar.filter);
  }
  const byName = new Map<string, Title>();
  for (const t of titles) {
    const k = t.title.toLowerCase();
    const prev = byName.get(k);
    if (t.tmdbId !== null && (!prev || t.voteCount > prev.voteCount)) byName.set(k, t);
  }
  const ids = new Set(titles.map((t) => t.id));
  const missing: string[] = [];
  for (const s of wanted) {
    if (ctx.seedSimilar[s]?.length) continue;
    const t = byName.get(s.toLowerCase());
    if (!t) {
      missing.push(s);
      continue;
    }
    ctx.seedSimilar[s] = [t.id, ...t.tmdbRecommendationIds.filter((id) => ids.has(id))];
  }
  if (missing.length) console.log(`seeds not in the catalog (need ingest): ${missing.join(", ")}`);
}
// Trailer check (BUILD_PLAN Phase 4): each trailer belongs to exactly one title. Log any
// YouTube trailer id shared by several titles (it would show one title's trailer on another).
{
  const byTrailer = new Map<string, Title[]>();
  for (const t of titles) {
    if (!t.trailerYouTubeId) continue;
    const list = byTrailer.get(t.trailerYouTubeId) ?? [];
    list.push(t);
    byTrailer.set(t.trailerYouTubeId, list);
  }
  const shared = [...byTrailer].filter(([, list]) => list.length > 1);
  console.log(`trailers shared by more than one title: ${shared.length}`);
  // TMDB sometimes lists a sequel's trailer on the original (Top Gun / Maverick) or one
  // trailer on a whole trilogy. Keep it only on the newest title (usually the owner); the
  // others show their backdrop only, never a borrowed trailer.
  for (const [key, list] of shared) {
    const owner = [...list].sort((a, b) =>
      (b.releaseDate ?? `${b.year ?? 0}`).localeCompare(a.releaseDate ?? `${a.year ?? 0}`),
    )[0];
    for (const t of list) if (t !== owner) t.trailerYouTubeId = null;
    console.log(
      `  ${key}: kept for ${owner.title} (${owner.id}); removed from ${list
        .filter((t) => t !== owner)
        .map((t) => t.title)
        .join(" | ")}`,
    );
  }
}
// Playability (scripts/check-playable.ts, BUILD_PLAN Phase 6): drop free sources that can't
// play here (removed, not embeddable, age-restricted, blocked in Kenya, dead files). A title left
// with none becomes catalog-only (no Free badge, no Play) with the reason on its page, and is
// hidden from rows and grids when no Kenyan service has it either. Unchecked sources are kept.
const hiddenIds = new Set<string>();
if (fs.existsSync("data/playability.json")) {
  const checks = JSON.parse(fs.readFileSync("data/playability.json", "utf8")) as Record<
    string,
    SourceCheck
  >;
  const failing = (x: PlaybackSource): UnplayableReason | null => {
    const k = sourceKey(x);
    const c = k ? checks[k] : undefined;
    // "network" (old runs: timeouts, rate limits) says nothing about the file: keep it.
    return c && !c.ok && c.reason !== "network" ? c.reason : null;
  };
  let dropped = 0;
  let demoted = 0;
  const why: Record<string, number> = {};
  for (const t of titles) {
    if (t.primarySource.type === "external") continue;
    let firstReason: UnplayableReason | null = null;
    const keep = (list: PlaybackSource[]): PlaybackSource[] =>
      list.filter((x) => {
        const r = failing(x);
        if (r) {
          firstReason ??= r;
          dropped++;
        }
        return !r;
      });
    t.sources = keep(t.sources);
    if (t.episodes.length) {
      t.episodes = t.episodes
        .map((e) => ({ ...e, sources: keep(e.sources) }))
        .filter((e) => e.sources.length > 0)
        .map((e) => ({ ...e, primarySource: e.sources[0] }));
    }
    const playableLeft = t.sources.filter((x) => x.type !== "external");
    if (playableLeft.length === 0 && (t.episodes.length === 0 || t.sources.length === 0)) {
      if (t.episodes.length > 0) {
        // A series whose episodes still play keeps its first episode's source as primary.
        t.primarySource = t.episodes[0].primarySource;
        t.sources = [t.primarySource];
        continue;
      }
      demoted++;
      const reason = firstReason ?? "removed";
      why[reason] = (why[reason] ?? 0) + 1;
      t.unplayableReason = reason;
      t.sources = [{ type: "external" }];
      t.primarySource = t.sources[0];
      if (!providers[t.id]?.length) hiddenIds.add(t.id);
    } else {
      t.primarySource = playableLeft[0];
    }
  }
  console.log(
    `playability: ${dropped} sources dropped, ${demoted} titles now catalog-only (${hiddenIds.size} hidden: no Kenyan provider)`,
    why,
  );
} else {
  console.log("playability: data/playability.json missing (run npm run check-playable)");
}

// Display titles (BUILD_PLAN Phase 6): unmatched YouTube uploads often carry noise such as
// "Watch …", "FULL DOCUMENTARY | …" or "Official …". Keep the meaningful title.
const NOISE_PREFIX =
  /^(?:watch\s+|(?:official|full (?:documentary|movie|film|episode)|documentary|free movie)\s*[:|\-–—]\s*)/i;
const NOISE_SUFFIX =
  /\s*[|\-–—:]\s*(?:full (?:documentary|movie|film|episode)|documentary|official (?:trailer|video)|free movie|hd|4k)\s*$/i;
function cleanDisplayTitle(raw: string): string {
  let s = raw.trim();
  for (let i = 0; i < 3; i++) {
    const next = s.replace(NOISE_PREFIX, "").replace(NOISE_SUFFIX, "").trim();
    if (next === s || next.length < 3) break;
    s = next;
  }
  return s;
}
let cleaned = 0;
for (const t of titles) {
  if (t.source !== "youtube" || t.tmdbId !== null) continue;
  const c = cleanDisplayTitle(t.title);
  if (c !== t.title) {
    t.title = c;
    cleaned++;
  }
}
console.log(`display titles cleaned: ${cleaned}`);

// Raw file-name titles (BUILD_PLAN backlog 0): Archive / Wikimedia / NASA items whose title
// is a file name ("Make_A_Wish_1937") get a readable title; items with nothing readable stay
// searchable and playable but are kept out of rows, hero and decks.
const noRows = new Set<string>();
let renamed = 0;
for (const t of titles) {
  if (t.source === "tmdb" || t.source === "youtube" || !looksLikeFileName(t.title)) continue;
  const c = cleanFileTitle(t.title);
  if (c === null) noRows.add(t.id);
  else if (c !== t.title) {
    t.title = c;
    renamed++;
  }
}
console.log(`file-name titles: ${renamed} renamed, ${noRows.size} kept out of rows`);

// Card artwork (backlog 0): official channel logos (scripts/fetch-channel-logos.ts) for
// designed tiles, and league channel logos for the sports corner badge.
const LOGO_DIR = "public/channel-logos";
const logoFiles = new Set(fs.existsSync(LOGO_DIR) ? fs.readdirSync(LOGO_DIR) : []);
const artCtx: ArtContext = {
  channelLogos: new Map(),
  leagueLogos: new Map(),
  // Letterbox / blank-frame flags (scripts/scan-thumbs.ts); missing file = no flags.
  thumbScan: new Map(
    Object.entries(
      fs.existsSync("data/thumb-scan.json")
        ? (JSON.parse(fs.readFileSync("data/thumb-scan.json", "utf8")) as Record<
            string,
            { top: number; bottom: number; dark: boolean }
          >)
        : {},
    ),
  ),
};
for (const f of logoFiles) artCtx.channelLogos.set(f.replace(/\.jpg$/, ""), `/channel-logos/${f}`);
for (const ch of (
  JSON.parse(fs.readFileSync("data/youtube-sources.json", "utf8")) as {
    channels: { channelId: string; league?: string; approved: boolean }[];
  }
).channels) {
  const logo = artCtx.channelLogos.get(ch.channelId);
  if (ch.approved && ch.league && logo && !artCtx.leagueLogos.has(ch.league)) {
    artCtx.leagueLogos.set(ch.league, logo);
  }
}

// Sensitive titles (NEXT_STEPS §6.2) stay everywhere, flagged so the UI blurs them; they're
// kept out of hero pools and a row's first slot.
for (const t of titles) t.isSensitive = isSensitive(t);
const searchable = titles.filter((t) => !hiddenIds.has(t.id));
const visible = searchable.filter((t) => !noRows.has(t.id));
console.log(`sensitive (shown blurred): ${titles.filter((t) => t.isSensitive).length}`);

const db = new Database(tmp);
db.exec(`
  CREATE TABLE titles (
    id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL,
    search TEXT NOT NULL, year INTEGER, decade TEXT, length_bucket TEXT, source TEXT NOT NULL,
    playable INTEGER NOT NULL, is_doc INTEGER NOT NULL, quality TEXT, popularity REAL NOT NULL,
    rating REAL, genres TEXT NOT NULL
  );
  -- Heavy columns live apart so filters/counts only scan the small rows above.
  CREATE TABLE title_blobs (id TEXT PRIMARY KEY, card TEXT NOT NULL, data BLOB NOT NULL);
  -- Genre dropdowns. kind '*' = any kind; doc -1 = any, 1 = documentaries only, 0 = none.
  CREATE TABLE genres (
    kind TEXT NOT NULL, doc INTEGER NOT NULL, genre TEXT NOT NULL, n INTEGER NOT NULL,
    PRIMARY KEY (kind, doc, genre)
  ) WITHOUT ROWID;
  -- Facet index for filtered grids (NEXT_STEPS.md §2: no full-table scans). One entry per
  -- (title, facet it matches): 'all', 'g:<genre>', 'free', 'paid', 'hd', 'doc',
  -- 'd:<decade>', 'l:<length>'. A query walks ONE facet's range in popularity order and
  -- checks the other filters on the denormalised columns, so it reads only matching titles.
  CREATE TABLE facets (
    facet TEXT NOT NULL, kind TEXT NOT NULL, popularity REAL NOT NULL, id TEXT NOT NULL,
    playable INTEGER NOT NULL, is_doc INTEGER NOT NULL, quality TEXT, decade TEXT,
    length_bucket TEXT, genres TEXT NOT NULL,
    PRIMARY KEY (facet, kind, popularity DESC, id)
  ) WITHOUT ROWID;
  -- Pre-counted facet sizes: single-filter totals need no row reads at all.
  CREATE TABLE facet_counts (
    facet TEXT NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (facet, kind)
  ) WITHOUT ROWID;
  -- scope = profile id ("maurice") or page id ("page:movies")
  CREATE TABLE rows (
    scope TEXT NOT NULL, pos INTEGER NOT NULL, id TEXT NOT NULL, label TEXT NOT NULL,
    type TEXT NOT NULL, total INTEGER NOT NULL, PRIMARY KEY (scope, id)
  );
  -- playable + w (sampling weight: rank, rating, HD) let each request sample a fresh row
  -- from the first POOL items, optionally free-only, without touching titles.
  CREATE TABLE row_items (
    scope TEXT NOT NULL, row_id TEXT NOT NULL, pos INTEGER NOT NULL, title_id TEXT NOT NULL,
    playable INTEGER NOT NULL, w REAL NOT NULL, sensitive INTEGER NOT NULL,
    PRIMARY KEY (scope, row_id, pos)
  ) WITHOUT ROWID;
  -- Hero decks: every eligible hero title per scope, dealt in a seeded shuffle (position → id).
  CREATE TABLE hero_deck (
    scope TEXT NOT NULL, deck INTEGER NOT NULL, pos INTEGER NOT NULL, id TEXT NOT NULL,
    PRIMARY KEY (scope, deck, pos)
  ) WITHOUT ROWID;
  CREATE INDEX hero_deck_id ON hero_deck(scope, id);
  -- Hero candidates per scope (backdrop + real synopsis), weighted to free / HD / trailer.
  CREATE TABLE hero_pool (
    scope TEXT NOT NULL, pos INTEGER NOT NULL, title_id TEXT NOT NULL,
    playable INTEGER NOT NULL, w REAL NOT NULL, PRIMARY KEY (scope, pos)
  ) WITHOUT ROWID;
  -- Endless feed (NEXT_STEPS §8.1): extra rows per scope in feed order; their items live in
  -- row_items under row_id 'x:<id>'. Batches read a pos range (primary key).
  CREATE TABLE extra_rows (
    scope TEXT NOT NULL, pos INTEGER NOT NULL, id TEXT NOT NULL, label TEXT NOT NULL,
    PRIMARY KEY (scope, pos)
  ) WITHOUT ROWID;
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);

// ---------------------------------------------------------------- titles
const ins = db.prepare(
  `INSERT INTO titles VALUES (@id, @slug, @kind, @title, @search, @year, @decade, @lengthBucket,
     @source, @playable, @isDoc, @quality, @popularity, @rating, @genres)`,
);
const insBlob = db.prepare("INSERT INTO title_blobs VALUES (?, ?, ?)");
db.transaction((list: Title[]) => {
  for (const t of list) {
    ins.run({
      id: t.id,
      slug: t.slug,
      kind: t.kind,
      title: t.title,
      search: t.title.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, ""),
      year: t.year,
      decade: t.decade,
      lengthBucket: t.lengthBucket,
      source: t.source,
      playable: t.primarySource.type === "external" ? 0 : 1,
      isDoc: t.isDocumentary ? 1 : 0,
      quality: t.qualityLabel,
      popularity: t.popularity,
      rating: t.rating,
      // "|Drama|Comedy|" so LIKE '%|Drama|%' matches whole genre names
      genres: `|${t.genres.join("|")}|`,
    });
    insBlob.run(
      t.id,
      JSON.stringify(toCard(t, providers[t.id] ?? [], chooseArt(t, artCtx))),
      // brotli-compressed JSON keeps the shipped file small
      zlib.brotliCompressSync(JSON.stringify(t), {
        params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 },
      }),
    );
  }
})(titles);

// ---------------------------------------------------------------- search (Phase 7)
// FTS5 over title + extra words (original title words, league, top cast), keyed by the titles
// rowid; search_meta holds the extra filter columns; terms feeds "did you mean".
db.exec(`
  CREATE VIRTUAL TABLE title_fts USING fts5(
    name, extra, content='', tokenize='unicode61 remove_diacritics 2', prefix='2 3'
  );
  CREATE TABLE search_meta (
    rowid INTEGER PRIMARY KEY, topics TEXT NOT NULL, language TEXT, providers TEXT NOT NULL,
    sensitive INTEGER NOT NULL
  );
  CREATE TABLE terms (term TEXT PRIMARY KEY, n INTEGER NOT NULL) WITHOUT ROWID;
`);
{
  const rowidOf = db.prepare("SELECT rowid FROM titles WHERE id = ?").pluck();
  const insFts = db.prepare("INSERT INTO title_fts (rowid, name, extra) VALUES (?, ?, ?)");
  const insMeta = db.prepare("INSERT INTO search_meta VALUES (?, ?, ?, ?, ?)");
  const termCount = new Map<string, number>();
  const words = (x: string): string[] =>
    x
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 3);
  db.transaction(() => {
    for (const t of searchable) {
      const rowid = rowidOf.get(t.id) as number;
      const extra = [t.league ?? "", t.sport ?? "", ...t.cast.slice(0, 5).map((c) => c.name)].join(
        " ",
      );
      insFts.run(rowid, t.title, extra);
      const topics = [...t.topics, ...(t.sport ? [t.sport] : [])];
      insMeta.run(
        rowid,
        `|${topics.join("|")}|`,
        t.originalLanguage,
        `|${[...new Set((providers[t.id] ?? []).map((p) => p.name))].join("|")}|`,
        t.isSensitive ? 1 : 0,
      );
      for (const w of words(t.title)) termCount.set(w, (termCount.get(w) ?? 0) + 1);
    }
    const insTerm = db.prepare("INSERT INTO terms VALUES (?, ?)");
    for (const [w, n] of termCount) insTerm.run(w, n);
  })();
  console.log(`search: ${searchable.length} titles indexed, ${termCount.size} terms`);
}

// ---------------------------------------------------------------- facets (filtered grids)
const insFacet = db.prepare("INSERT INTO facets VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
const facetCounts = new Map<string, number>();
db.transaction(() => {
  for (const t of visible) {
    // Sports videos live on /sports, not in the Movies / Free / Documentaries grids.
    if (t.sport) continue;
    const playable = t.primarySource.type === "external" ? 0 : 1;
    const keys = [
      "all",
      playable ? "free" : "paid",
      ...t.genres.map((g) => `g:${g}`),
      ...(t.qualityLabel === "HD" ? ["hd"] : []),
      ...(t.isDocumentary ? ["doc"] : []),
      ...(t.decade ? [`d:${t.decade}`] : []),
      ...(t.lengthBucket ? [`l:${t.lengthBucket}`] : []),
    ];
    // kind '*' entries serve "any kind" grids (Documentaries, Free) as one ordered range.
    for (const k of keys)
      for (const kind of [t.kind, "*"]) {
        insFacet.run(
          k,
          kind,
          t.popularity,
          t.id,
          playable,
          t.isDocumentary ? 1 : 0,
          t.qualityLabel,
          t.decade,
          t.lengthBucket,
          `|${t.genres.join("|")}|`,
        );
        facetCounts.set(`${k}\t${kind}`, (facetCounts.get(`${k}\t${kind}`) ?? 0) + 1);
      }
  }
  const insCount = db.prepare("INSERT INTO facet_counts VALUES (?, ?, ?)");
  for (const [key, n] of facetCounts) insCount.run(...key.split("\t"), n);
})();

// ---------------------------------------------------------------- genre lists (for dropdowns)
const insGenre = db.prepare("INSERT INTO genres VALUES (?, ?, ?, ?)");
db.transaction(() => {
  for (const kind of ["movie", "series", "*"]) {
    for (const doc of [-1, 1, 0]) {
      const counts = new Map<string, number>();
      for (const t of visible) {
        if (kind !== "*" && t.kind !== kind) continue;
        if (doc !== -1 && (t.isDocumentary ? 1 : 0) !== doc) continue;
        for (const g of t.genres) counts.set(g, (counts.get(g) ?? 0) + 1);
      }
      for (const [g, n] of counts) if (n >= 10) insGenre.run(kind, doc, g, n);
    }
  }
})();

// ---------------------------------------------------------------- rows
const insRow = db.prepare("INSERT INTO rows VALUES (?, ?, ?, ?, ?, ?)");
const insItem = db.prepare("INSERT INTO row_items VALUES (?, ?, ?, ?, ?, ?, ?)");
const insHero = db.prepare("INSERT INTO hero_pool VALUES (?, ?, ?, ?, ?)");
/** Hero candidates collected per scope while rows are written. */
const heroCandidates = new Map<string, Map<string, { t: Title; rank: number }>>();

/**
 * Sampling weight: earlier in the rule's order, better rated, HD, and real TMDB artwork
 * (unmatched uploads only have video-frame thumbnails) = more likely.
 */
function weight(t: Title, rank: number): number {
  const rankW = 1 / (1 + rank / 40);
  const ratingW = t.rating ? 0.5 + t.rating / 10 : 0.9;
  return rankW * ratingW * (t.qualityLabel === "HD" ? 1.25 : 1) * (t.tmdbId !== null ? 1.6 : 1);
}
const summary: Record<string, number> = {};
/**
 * Hero eligibility: a large backdrop (TMDB w1280 or YouTube maxres), a real overview, a
 * sensible title, not sensitive, and something to do (plays here, or a Kenyan provider).
 */
function heroEligible(t: Title): boolean {
  const b = t.backdropUrl ?? "";
  const big =
    b.includes("/t/p/w1280/") || b.includes("/t/p/original/") || b.includes("maxresdefault");
  return (
    big &&
    !t.isSensitive &&
    t.overview.length >= 60 &&
    t.title.length <= 60 &&
    (isPlayable(t) || (providers[t.id]?.length ?? 0) > 0)
  );
}
/** Titles in any rule row of a recommender profile (its hero deck before eligibility). */
const tasteTitles = new Map<string, Map<string, Title>>();
const RECOMMENDERS = new Set(
  Object.entries(PROFILES)
    .filter(([, p]) => p.taste)
    .map(([id]) => id),
);

function writeRule(
  scope: string,
  pos: number,
  id: string,
  label: string,
  rule: RowRule,
  rowCtx: RuleContext = ctx,
): void {
  const list = resolveRule(visible, rule, rowCtx, SEE_ALL_CAP);
  if (list.length < MIN_ROW) return;
  // Recommender hero decks: every title passing the profile's taste and quality rules.
  if (RECOMMENDERS.has(scope)) {
    const set = tasteTitles.get(scope) ?? new Map<string, Title>();
    tasteTitles.set(scope, set);
    for (const t of list) set.set(t.id, t);
  }
  insRow.run(scope, pos, id, label, "rule", list.length);
  list.forEach((t, i) =>
    insItem.run(scope, id, i, t.id, isPlayable(t) ? 1 : 0, weight(t, i), t.isSensitive ? 1 : 0),
  );
  // Hero pool: top of every row of this scope, with a backdrop and a real synopsis.
  // Recommender homes: only the strongest taste rows (Top Picks, taste rows, "Because you
  // liked"), not the broader "...in Your Genres" rows (NEXT_STEPS §7.2).
  if (RECOMMENDERS.has(scope) && id.endsWith("-yours")) {
    summary[`${scope}/${id}`] = list.length;
    return;
  }
  const heroes = heroCandidates.get(scope) ?? new Map<string, { t: Title; rank: number }>();
  heroCandidates.set(scope, heroes);
  // Recommender heroes come from the very top of each taste row (best matches only).
  list.slice(0, RECOMMENDERS.has(scope) ? 15 : 60).forEach((t, rank) => {
    if (t.isSensitive || !t.backdropUrl || t.overview.length < 60 || t.title.length > 60) return;
    const prev = heroes.get(t.id);
    if (!prev || rank < prev.rank) heroes.set(t.id, { t, rank });
  });
  summary[`${scope}/${id}`] = list.length;
}

const insExtra = db.prepare("INSERT INTO extra_rows VALUES (?, ?, ?, ?)");
const extraCounts: Record<string, number> = {};
function writeExtras(scope: string, rows: ExtraRow[]): void {
  rows.forEach((r, pos) => {
    insExtra.run(scope, pos, r.id, r.label);
    r.titles.forEach((t, i) =>
      insItem.run(
        scope,
        `x:${r.id}`,
        i,
        t.id,
        isPlayable(t) ? 1 : 0,
        weight(t, i),
        t.isSensitive ? 1 : 0,
      ),
    );
  });
  extraCounts[scope] = rows.length;
}

db.transaction(() => {
  // Profiles: own rows first, then shared rows (an id already used is shown once).
  for (const [pid, profile] of Object.entries(PROFILES)) {
    const seen = new Set<string>();
    // Recommender profiles (Maurice, RGee) get no generic shared rows: only Continue
    // Watching, My List and history-based suggestions (NEXT_STEPS §7.2).
    const shared = profile.taste
      ? SHARED_ROWS.filter((r) => r.source.type === "personal" || r.source.type === "suggestion")
      : SHARED_ROWS;
    const profileCtx: RuleContext = profile.taste
      ? { ...ctx, taste: profile.taste, audience: profile.audience }
      : ctx;
    const rows: Row[] = [...profile.rows, ...shared].filter((r) => {
      if (seen.has(r.id)) return false;
      seen.add(r.id);
      return true;
    });
    rows.forEach((r, pos) => {
      if (r.source.type === "rule") writeRule(pid, pos, r.id, r.label, r.source.rule, profileCtx);
      // personal / suggestion / live rows are filled in the browser (Phases 6b, 8)
      else insRow.run(pid, pos, r.id, r.label, r.source.type, 0);
    });
  }

  // Pages: listed rows, then one row per genre with enough titles.
  for (const page of Object.values(PAGES)) {
    const scope = `page:${page.id}`;
    let pos = 0;
    for (const r of page.rows) writeRule(scope, pos++, r.id, r.label, { ...r.rule, limit: 0 });
    if (page.genreRowsMin > 0 && page.kind) {
      const counts = new Map<string, number>();
      for (const t of visible) {
        if (t.kind !== page.kind) continue;
        for (const g of t.genres) counts.set(g, (counts.get(g) ?? 0) + 1);
      }
      [...counts]
        .filter(([, n]) => n >= page.genreRowsMin)
        .sort((a, b) => b[1] - a[1])
        .forEach(([g]) =>
          writeRule(scope, pos++, `genre-${g}`, g, {
            kind: page.kind ?? undefined,
            genres: [g],
            sort: "popularity",
            limit: 0,
          }),
        );
    }
  }

  // Sports (Phase 6c): one scope per sport for /sports.
  for (const sport of SPORTS) {
    sportRows(sport).forEach((r, pos) =>
      writeRule(`sports:${sport.id}`, pos, r.id, r.label, { ...r.rule, limit: 0 }),
    );
  }

  // Endless feed rows (§8.1).
  for (const [pid, profile] of Object.entries(PROFILES)) {
    const profileCtx: RuleContext = { ...ctx, taste: profile.taste, audience: profile.audience };
    writeExtras(
      pid,
      profile.taste
        ? recommenderExtras(visible, profile, profileCtx, QUALITY)
        : browseExtras(visible.filter((t) => !t.sport)),
    );
  }
  for (const page of Object.values(PAGES)) {
    writeExtras(
      `page:${page.id}`,
      browseExtras(
        visible.filter(
          (t) =>
            !t.sport &&
            (!page.kind || t.kind === page.kind) &&
            (page.documentary === undefined || t.isDocumentary === page.documentary) &&
            (!page.playable || isPlayable(t)),
        ),
      ),
    );
  }

  // Hero pools: prefer free, HD and trailer titles; earlier rank in a row helps too.
  for (const [scope, heroes] of heroCandidates) {
    [...heroes.values()]
      .map(({ t, rank }) => ({
        t,
        w:
          (1 / (1 + rank / 15)) *
          // Explore and pages prefer free heroes; recommender homes don't (§7.2).
          (isPlayable(t) && !RECOMMENDERS.has(scope) ? 1.5 : 1) *
          (t.qualityLabel === "HD" ? 1.3 : 1) *
          (t.trailerYouTubeId ? 1.4 : 1),
      }))
      .sort((a, b) => b.w - a.w)
      .slice(0, HERO_POOL)
      .forEach(({ t, w }, pos) => insHero.run(scope, pos, t.id, isPlayable(t) ? 1 : 0, w));
  }

  // Hero decks (BUILD_PLAN Phase 4, "shuffle deck"): EVERY eligible title per scope. The
  // server deals them in a per-visitor seeded order with no repeats until the deck is done
  // (src/lib/hero-deck.ts). deck: 1 = free, 0 = paid, 2 = mixed (recommender homes).
  const insDeck = db.prepare("INSERT INTO hero_deck VALUES (?, ?, ?, ?)");
  const deckSizes: Record<string, Record<number, number>> = {};
  const deckHash: Record<string, string> = {};
  const writeDeck = (scope: string, list: Title[], mixed: boolean) => {
    const sorted = [...new Map(list.filter(heroEligible).map((t) => [t.id, t])).values()].sort(
      (a, b) => a.id.localeCompare(b.id),
    );
    const counts: Record<number, number> = {};
    for (const t of sorted) {
      const deck = mixed ? 2 : isPlayable(t) ? 1 : 0;
      counts[deck] = (counts[deck] ?? 0) + 1;
      insDeck.run(scope, deck, counts[deck] - 1, t.id);
    }
    deckSizes[scope] = counts;
    deckHash[scope] = crypto
      .createHash("sha1")
      .update(sorted.map((t) => t.id).join("|"))
      .digest("hex")
      .slice(0, 8);
  };
  for (const [pid, profile] of Object.entries(PROFILES)) {
    if (profile.taste) writeDeck(pid, [...(tasteTitles.get(pid)?.values() ?? [])], true);
    else writeDeck(pid, visible, false);
  }
  for (const page of Object.values(PAGES)) {
    writeDeck(
      `page:${page.id}`,
      visible.filter(
        (t) =>
          !t.sport &&
          (!page.kind || t.kind === page.kind) &&
          (page.documentary === undefined || t.isDocumentary === page.documentary) &&
          (!page.playable || isPlayable(t)),
      ),
      false,
    );
  }
  for (const [scope, counts] of Object.entries(deckSizes)) {
    // Only a changed pool gets a new version, which starts a new cycle for every visitor.
    const version = deckHash[scope];
    db.prepare("INSERT INTO meta VALUES (?, ?)").run(
      `deck:${scope}`,
      JSON.stringify({
        v: version,
        free: counts[1] ?? 0,
        paid: counts[0] ?? 0,
        all: counts[2] ?? 0,
      }),
    );
  }
  console.log("hero decks:", deckSizes);
})();

db.exec(`
  -- Filtered grids use the facets table; title search moves to FTS5 in Phase 7.
  CREATE INDEX rows_order ON rows(scope, pos);
  ANALYZE;
`);
db.prepare(
  "INSERT INTO meta VALUES ('exportedAt', ?), ('count', ?), ('rowDisplay', ?), ('seeAllCap', ?)",
).run(new Date().toISOString(), String(titles.length), String(ROW_DISPLAY), String(SEE_ALL_CAP));
const insMeta = db.prepare("INSERT INTO meta VALUES (?, ?)");
for (const [scope, n] of Object.entries(extraCounts)) insMeta.run(`extra:${scope}`, String(n));
// Search filter options (Phase 7): providers and original languages, most titles first.
{
  const count = (keys: (string | null)[][]): string[] => {
    const m = new Map<string, number>();
    for (const ks of keys) for (const k of ks) if (k) m.set(k, (m.get(k) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  };
  insMeta.run(
    "providers",
    JSON.stringify(
      count(visible.map((t) => [...new Set((providers[t.id] ?? []).map((p) => p.name))])),
    ),
  );
  insMeta.run(
    "languages",
    JSON.stringify(count(visible.map((t) => [t.originalLanguage])).slice(0, 40)),
  );
}
db.exec("VACUUM");
db.close();
fs.renameSync(tmp, out);
// Atomically repoint the site at the new file.
fs.writeFileSync(
  "data/catalog.json.tmp",
  JSON.stringify({ file: outName, exportedAt: new Date().toISOString() }),
);
fs.renameSync("data/catalog.json.tmp", "data/catalog.json");
// Remove older exports (and the pre-versioning catalog.db) unless a server still holds them.
for (const f of fs.readdirSync("data")) {
  if (f === outName || !/^catalog(-\d{14})?\.db$/.test(f)) continue;
  try {
    fs.rmSync(`data/${f}`);
  } catch {
    console.log(`  kept ${f} (in use; removed on a later export)`);
  }
}

const small = Object.entries(summary).filter(([, n]) => n < 30);
console.log(
  `exported ${titles.length} titles and ${Object.keys(summary).length} rule rows to ${out} (${(fs.statSync(out).size / 1e6).toFixed(1)} MB)`,
);
if (small.length) console.log("rows under 30:", small.map(([k, n]) => `${k}=${n}`).join(", "));
console.log(
  "endless-feed rows:",
  Object.entries(extraCounts)
    .map(([k, n]) => `${k}=${n}`)
    .join(", "),
);
