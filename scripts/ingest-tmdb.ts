import { PROFILES, SHARED_ROWS } from "../src/config/profiles.ts";
import type { RowRule } from "../src/lib/types.ts";
import type { Db } from "./lib/db.ts";
import { discoverIds, fetchRaw, genreMap, keywordId, search, tmdbGet } from "./lib/tmdb.ts";
import type { RawTmdb, TmdbKind } from "./lib/tmdb.ts";
import { cleanTitle, dice, pool } from "./lib/util.ts";

export interface TmdbOptions {
  region: string;
  /** Pages (20 results each) per genre per sort. */
  pagesPerSort: number;
  /** Epoch ms after which the run stops cleanly (resume later). */
  deadline: number;
}

function kvGet(db: Db, key: string): string | undefined {
  return (
    db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined
  )?.value;
}
function kvSet(db: Db, key: string, value: string): void {
  db.prepare("INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)").run(key, value);
}

function collect(rule: RowRule, kw: Set<string>, seeds: Set<string>): void {
  rule.keywords?.forEach((k) => kw.add(k));
  rule.similarToSeeds?.forEach((s) => seeds.add(s));
  rule.any?.forEach((r) => collect(r, kw, seeds));
}

/** Keywords and seed titles referenced by any row rule. */
export function rulesKeywordsAndSeeds(): { keywords: string[]; seeds: string[] } {
  const kw = new Set<string>();
  const seeds = new Set<string>();
  const rows = [...Object.values(PROFILES).flatMap((p) => p.rows), ...SHARED_ROWS];
  for (const row of rows) if (row.source.type === "rule") collect(row.source.rule, kw, seeds);
  // Profile seed lists too (e.g. RGee's Blood & Water, which no row names directly).
  for (const p of Object.values(PROFILES)) p.taste?.seeds.forEach((s) => seeds.add(s));
  return { keywords: [...kw], seeds: [...seeds] };
}

function queue(db: Db, kind: TmdbKind, ids: number[]): void {
  const ins = db.prepare("INSERT OR IGNORE INTO tmdb_queue (kind, id) VALUES (?, ?)");
  db.transaction(() => ids.forEach((id) => ins.run(kind, id)))();
}

/** Runs a discover query once (cached in kv) and queues its ids. */
async function runDiscover(
  db: Db,
  key: string,
  kind: TmdbKind,
  params: Record<string, string>,
  pages: number,
): Promise<void> {
  if (kvGet(db, `q:${key}`)) return;
  queue(db, kind, await discoverIds(kind, params, pages));
  kvSet(db, `q:${key}`, "1");
}

export async function ingestTmdb(db: Db, opts: TmdbOptions): Promise<void> {
  const p = opts.pagesPerSort;
  const [movieGenres, tvGenres] = await Promise.all([genreMap("movie"), genreMap("tv")]);
  const timeLeft = (): boolean => Date.now() < opts.deadline;

  // --- 0. Daily (BUILD_PLAN Phase 10): new releases (cached per day) and titles TMDB changed
  // since the last run (fresh KE providers). Discover queries below are cached for good.
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  await runDiscover(
    db,
    `movie:new:${today}`,
    "movie",
    {
      "primary_release_date.gte": monthAgo,
      "primary_release_date.lte": today,
      sort_by: "popularity.desc",
      "vote_count.gte": "20",
    },
    2,
  );
  await runDiscover(
    db,
    `tv:new:${today}`,
    "tv",
    {
      "first_air_date.gte": monthAgo,
      "first_air_date.lte": today,
      sort_by: "popularity.desc",
      "vote_count.gte": "10",
    },
    2,
  );
  await refreshChanged(db, opts);

  // --- 1. Genre sweeps: every movie and TV genre, by popularity and by rating
  console.log("  discovering by genre");
  for (const [kind, genres] of [
    ["movie", movieGenres],
    ["tv", tvGenres],
  ] as [TmdbKind, Record<string, number>][]) {
    for (const [name, id] of Object.entries(genres)) {
      if (!timeLeft()) return;
      await runDiscover(
        db,
        `${kind}:g${id}:pop`,
        kind,
        { with_genres: String(id), sort_by: "popularity.desc" },
        p,
      );
      await runDiscover(
        db,
        `${kind}:g${id}:rat`,
        kind,
        { with_genres: String(id), sort_by: "vote_average.desc", "vote_count.gte": "300" },
        Math.ceil(p * 0.75),
      );
      void name;
    }
  }

  // --- 2. Mixed rows (K-dramas, anime, classics, new this year)
  console.log("  discovering mixed rows");
  const year = String(new Date().getFullYear());
  await runDiscover(
    db,
    "tv:ko",
    "tv",
    { with_original_language: "ko", sort_by: "popularity.desc" },
    p,
  );
  await runDiscover(
    db,
    "tv:ja-anim",
    "tv",
    {
      with_original_language: "ja",
      with_genres: String(tvGenres["Animation"]),
      sort_by: "popularity.desc",
    },
    p,
  );
  await runDiscover(
    db,
    "movie:ja-anim",
    "movie",
    {
      with_original_language: "ja",
      with_genres: String(movieGenres["Animation"]),
      sort_by: "popularity.desc",
    },
    p,
  );
  await runDiscover(
    db,
    "movie:classics",
    "movie",
    {
      "primary_release_date.lte": "1969-12-31",
      sort_by: "vote_average.desc",
      "vote_count.gte": "100",
    },
    p,
  );
  await runDiscover(
    db,
    `movie:new${year}`,
    "movie",
    { primary_release_year: year, sort_by: "popularity.desc" },
    Math.ceil(p / 2),
  );
  await runDiscover(
    db,
    `tv:new${year}`,
    "tv",
    { first_air_date_year: year, sort_by: "popularity.desc" },
    Math.ceil(p / 2),
  );

  // --- 2b. African titles (RGee's African Stories, approved by Maurice 5 Dec): everything
  // popular from Kenya, Nigeria and South Africa, plus the best rated.
  console.log("  discovering African titles (KE, NG, ZA)");
  for (const country of ["KE", "NG", "ZA"]) {
    for (const kind of ["movie", "tv"] as TmdbKind[]) {
      await runDiscover(
        db,
        `${kind}:oc${country}:pop`,
        kind,
        { with_origin_country: country, sort_by: "popularity.desc" },
        p,
      );
      await runDiscover(
        db,
        `${kind}:oc${country}:votes`,
        kind,
        { with_origin_country: country, sort_by: "vote_count.desc" },
        Math.ceil(p / 2),
      );
    }
  }

  // --- 3. Keyword rows from the profile rules
  console.log("  discovering by keyword");
  const { keywords, seeds } = rulesKeywordsAndSeeds();
  const kwIds: number[] = [];
  for (const k of keywords) {
    let id = kvGet(db, `kw:${k}`);
    if (!id) {
      const found = await keywordId(k);
      if (found === null) continue;
      id = String(found);
      kvSet(db, `kw:${k}`, id);
    }
    kwIds.push(Number(id));
  }
  for (const id of kwIds) {
    for (const kind of ["movie", "tv"] as TmdbKind[]) {
      await runDiscover(
        db,
        `${kind}:kw${id}`,
        kind,
        { with_keywords: String(id), sort_by: "popularity.desc" },
        3,
      );
    }
  }

  // --- 4. Seed titles: resolve by search (never hard-coded ids), queue them and their recommendations
  console.log("  resolving seed titles");
  const seedIds: Record<string, { kind: TmdbKind; id: number }> = {};
  for (const s of seeds) {
    const cached = kvGet(db, `seed:${s}`);
    if (cached) {
      seedIds[s] = JSON.parse(cached) as { kind: TmdbKind; id: number };
      continue;
    }
    let best: { kind: TmdbKind; id: number; sim: number; pop: number } | null = null;
    for (const kind of ["movie", "tv"] as TmdbKind[]) {
      for (const h of await search(kind, s, null)) {
        const sim = dice(cleanTitle(s), cleanTitle(h.title ?? h.name ?? ""));
        if (
          sim >= 0.85 &&
          (!best || sim > best.sim || (sim === best.sim && h.popularity > best.pop))
        ) {
          best = { kind, id: h.id, sim, pop: h.popularity };
        }
      }
    }
    if (best) {
      seedIds[s] = { kind: best.kind, id: best.id };
      kvSet(db, `seed:${s}`, JSON.stringify(seedIds[s]));
      queue(db, best.kind, [best.id]);
    } else console.log(`  seed not found: ${s}`);
  }

  // --- 5. Trending (rank across movie + tv)
  console.log("  trending");
  const trending: { kind: TmdbKind; id: number }[] = [];
  for (const kind of ["movie", "tv"] as TmdbKind[]) {
    for (let page = 1; page <= 3; page++) {
      const r = await tmdbGet<{ results: { id: number }[] }>(`/trending/${kind}/week`, {
        page: String(page),
      });
      r.results.forEach((x) => trending.push({ kind, id: x.id }));
    }
  }
  for (const t of trending) queue(db, t.kind, [t.id]);
  kvSet(db, "trending", JSON.stringify(trending));

  // --- 6. Fetch details for everything queued (resumable)
  await fetchQueued(db, opts);

  // --- 7. Seeds' recommendations join the catalog, then similar-id sets are stored
  const similar: Record<string, string[]> = {};
  for (const [name, s] of Object.entries(seedIds)) {
    const row = db
      .prepare("SELECT data FROM tmdb_raw WHERE kind = ? AND id = ?")
      .get(s.kind, s.id) as { data: string } | undefined;
    if (!row) continue;
    const raw = JSON.parse(row.data) as RawTmdb;
    queue(db, s.kind, raw.recs);
    similar[name] = [`tmdb-${s.kind}-${s.id}`, ...raw.recs.map((id) => `tmdb-${s.kind}-${id}`)];
  }
  kvSet(db, "seedSimilar", JSON.stringify(similar));
  await fetchQueued(db, opts);
}

/** Most changed titles re-fetched per run (each is one request). */
const CHANGED_CAP = 3000;

/**
 * Re-fetch catalog titles that TMDB lists as changed since the last run (at most 14 days back,
 * the API's limit): details and KE watch providers. Only titles already in the catalog.
 */
async function refreshChanged(db: Db, opts: TmdbOptions): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const floor = new Date(Date.now() - 13 * 864e5).toISOString().slice(0, 10);
  const last =
    kvGet(db, "changes-since") ?? new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const start = last < floor ? floor : last;
  const has = db.prepare("SELECT data FROM tmdb_raw WHERE kind = ? AND id = ?");
  const save = db.prepare("INSERT OR REPLACE INTO tmdb_raw (kind, id, data) VALUES (?, ?, ?)");
  const todo: { kind: TmdbKind; id: number; rank: number | null }[] = [];
  for (const kind of ["movie", "tv"] as TmdbKind[]) {
    for (let page = 1; page <= 50; page++) {
      const r = await tmdbGet<{ results: { id: number }[]; total_pages: number }>(
        `/${kind}/changes`,
        { start_date: start, end_date: today, page: String(page) },
      );
      for (const { id } of r.results) {
        const row = has.get(kind, id) as { data: string } | undefined;
        if (row) {
          const rank = (JSON.parse(row.data) as RawTmdb).trendingRank ?? null;
          todo.push({ kind, id, rank });
        }
      }
      if (page >= r.total_pages) break;
    }
  }
  const batch = todo.slice(0, CHANGED_CAP);
  console.log(
    `  changed since ${start}: ${todo.length} catalog titles, re-fetching ${batch.length}`,
  );
  let failed = 0;
  await pool(batch, 8, async (t) => {
    if (Date.now() > opts.deadline) return;
    try {
      const raw = await fetchRaw(t.kind, t.id, opts.region);
      raw.trendingRank = t.rank;
      save.run(t.kind, t.id, JSON.stringify(raw));
    } catch {
      failed++;
    }
  });
  // Move the marker unless fetches failed or time ran out (then the next run retries). Titles
  // beyond the cap are left for the weekly rebuild.
  if (failed === 0 && Date.now() <= opts.deadline) {
    kvSet(db, "changes-since", today);
  }
}

async function fetchQueued(db: Db, opts: TmdbOptions): Promise<void> {
  const todo = db
    .prepare(
      "SELECT q.kind AS kind, q.id AS id FROM tmdb_queue q LEFT JOIN tmdb_raw r ON r.kind = q.kind AND r.id = q.id WHERE r.id IS NULL",
    )
    .all() as { kind: TmdbKind; id: number }[];
  console.log(`  fetching details for ${todo.length} titles`);
  const save = db.prepare("INSERT OR REPLACE INTO tmdb_raw (kind, id, data) VALUES (?, ?, ?)");
  const trending = JSON.parse(kvGet(db, "trending") ?? "[]") as { kind: TmdbKind; id: number }[];
  let done = 0;
  await pool(todo, 8, async (t) => {
    if (Date.now() > opts.deadline) return;
    try {
      const raw = await fetchRaw(t.kind, t.id, opts.region);
      const rank = trending.findIndex((x) => x.kind === t.kind && x.id === t.id);
      raw.trendingRank = rank >= 0 ? rank + 1 : null;
      save.run(t.kind, t.id, JSON.stringify(raw));
    } catch (err) {
      console.log(`  skip ${t.kind}/${t.id}: ${String(err).slice(0, 60)}`);
    }
    if (++done % 500 === 0) console.log(`  ... ${done}/${todo.length}`);
  });
}

export function loadAllRaw(db: Db): RawTmdb[] {
  return (db.prepare("SELECT data FROM tmdb_raw").all() as { data: string }[]).map(
    (r) => JSON.parse(r.data) as RawTmdb,
  );
}
