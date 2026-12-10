// Server-only module (uses node:fs via better-sqlite3): import from server components / route handlers.
import zlib from "node:zlib";
import { catalogDriver, localHandle } from "./catalog-driver";
import type { CardTitle } from "./card";
import type { Decade, LengthBucket, QualityLabel, Title, TitleKind } from "./types";

/**
 * Read-only access to the full catalog (data/catalog.db, built by `npm run ingest` +
 * `npm run export-catalog`). Rows are pre-resolved at export time; Browse, Search and
 * Genre pages page through every title here.
 */

/** Title JSON is stored brotli-compressed (see scripts/export-catalog.ts). */
function decode(data: Buffer): Title {
  return JSON.parse(zlib.brotliDecompressSync(data).toString("utf8")) as Title;
}

// ------------------------------------------------------------------ query helper + dev log

/**
 * NEXT_STEPS.md §2 (Turso free tier, ~500M row reads/month): every query must use an index.
 * In development each query is logged with its time, rows returned and (where known) rows
 * read, and any plan containing a full-table SCAN is flagged once. Set CATALOG_LOG=0 to mute.
 */
const DEV = process.env.NODE_ENV !== "production";
const LOG = DEV && process.env.CATALOG_LOG !== "0";
const checkedPlans = new Set<string>();

function checkPlan(sql: string, args: unknown[]): void {
  if (checkedPlans.has(sql)) return;
  const local = localHandle();
  if (!local) return; // Turso: plans are checked by scripts/check-turso.ts
  checkedPlans.add(sql);
  const plan = local.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args) as { detail: string }[];
  // "SCAN x" without an index = reads every row. (SCAN ... USING INDEX walks an index range.)
  // An FTS5 MATCH ("VIRTUAL TABLE INDEX n:M…") reads only the matching rows: not a scan.
  const scans = plan.filter(
    (p) =>
      /^SCAN (?!.*USING (COVERING )?INDEX)/.test(p.detail) &&
      !/VIRTUAL TABLE INDEX \d+:M/.test(p.detail),
  );
  if (scans.length) {
    console.warn(
      `[catalog] FULL SCAN: ${scans.map((s) => s.detail).join("; ")}\n  ${sql.replace(/\s+/g, " ")}`,
    );
  }
}

async function run<T>(
  label: string,
  sql: string,
  args: unknown[],
  mode: "all" | "get",
  rowsRead?: number,
): Promise<T> {
  if (DEV) checkPlan(sql, args);
  const start = performance.now();
  const d = catalogDriver();
  const result = (mode === "all" ? await d.all(sql, args) : await d.get(sql, args)) as T;
  if (LOG) {
    const n = Array.isArray(result) ? result.length : result ? 1 : 0;
    console.log(
      `[catalog] ${label} ${(performance.now() - start).toFixed(1)}ms returned=${n}${
        rowsRead === undefined ? "" : ` read≈${rowsRead}`
      }`,
    );
  }
  return result;
}

// ------------------------------------------------------------------ browse

export interface BrowseQuery {
  kind?: TitleKind;
  /** true = in-site playable only; false = catalog-only only. */
  playable?: boolean;
  documentary?: boolean;
  genre?: string;
  /** More genres that must all match too ("rom-com" = Romance + Comedy). */
  genres?: string[];
  /** Origin country (ISO 3166-1), e.g. "NG". */
  country?: string;
  quality?: QualityLabel;
  decade?: Decade;
  lengthBucket?: LengthBucket;
  yearFrom?: number;
  yearTo?: number;
  /** Case- and accent-insensitive title search. */
  q?: string;
  /** Keyset cursor for infinite scroll (popularity sort): continue after this title. */
  after?: { popularity: number; id: string };
  sort?: "popularity" | "rating" | "newest" | "oldest" | "title";
  page?: number;
  pageSize?: number;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  /** Cursor for the next page (infinite scroll); null at the end. */
  next: { popularity: number; id: string } | null;
}

// Facet-table columns (f.*) or, for other sorts, the joined titles row (t.*).
const ORDER: Record<NonNullable<BrowseQuery["sort"]>, string> = {
  popularity: "f.popularity DESC",
  rating: "t.rating IS NULL, t.rating DESC, f.popularity DESC",
  newest: "t.year IS NULL, t.year DESC, f.popularity DESC",
  oldest: "t.year IS NULL, t.year ASC, f.popularity DESC",
  title: "t.title COLLATE NOCASE ASC",
};
function normalise(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
}

function pageArgs(page?: number, pageSize?: number): { page: number; pageSize: number } {
  return {
    pageSize: Math.min(Math.max(pageSize ?? 40, 1), 200),
    page: Math.max(Math.floor(page ?? 1), 1),
  };
}

/** Pre-counted facet size across the given kinds (no row reads). */
async function facetSize(facet: string, kinds: string[]): Promise<number> {
  const rows = await run<{ n: number }[]>(
    "facet_counts",
    `SELECT n FROM facet_counts WHERE facet = ? AND kind IN (${kinds.map(() => "?").join(",")})`,
    [facet, ...kinds],
    "all",
  );
  return rows.reduce((s, r) => s + r.n, 0);
}

/**
 * Filtered grid over the facets table: walk the SMALLEST matching facet in popularity order
 * and check the remaining filters on its denormalised columns. Reads ≈ that facet's size
 * (or just offset + page size when it's the only filter), never the whole catalog.
 */
async function browseRows<C extends "card" | "data">(
  column: C,
  q: BrowseQuery,
): Promise<{
  rows: Record<C, C extends "card" ? string : Buffer>[];
  total: number;
  page: number;
  pageSize: number;
  next: Paged<unknown>["next"];
}> {
  // kind "*" facet entries cover "any kind" as one ordered range (no merge/sort).
  const kinds: string[] = [q.kind ?? "*"];
  // Candidate driving facets for the active filters; the smallest one wins.
  const candidates: string[] = [];
  const genres = [...new Set([...(q.genre ? [q.genre] : []), ...(q.genres ?? [])])];
  for (const g of genres) candidates.push(`g:${g}`);
  if (q.country) candidates.push(`c:${q.country}`);
  if (q.playable !== undefined) candidates.push(q.playable ? "free" : "paid");
  if (q.quality === "HD") candidates.push("hd");
  if (q.documentary) candidates.push("doc");
  if (q.decade) candidates.push(`d:${q.decade}`);
  if (q.lengthBucket) candidates.push(`l:${q.lengthBucket}`);
  const sized = await Promise.all(
    candidates.map(async (c) => ({ facet: c, n: await facetSize(c, kinds) })),
  );
  sized.sort((a, b) => a.n - b.n);
  const driver = sized[0] ?? { facet: "all", n: await facetSize("all", kinds) };

  const where = [`f.facet = ?`, `f.kind IN (${kinds.map(() => "?").join(",")})`];
  const args: (string | number)[] = [driver.facet, ...kinds];
  let residual = 0;
  const add = (sql: string, value: string | number): void => {
    where.push(sql);
    args.push(value);
    residual++;
  };
  for (const g of genres) if (driver.facet !== `g:${g}`) add("f.genres LIKE ?", `%|${g}|%`);
  if (q.country && driver.facet !== `c:${q.country}`) add("f.countries LIKE ?", `%|${q.country}|%`);
  if (q.playable !== undefined && !["free", "paid"].includes(driver.facet)) {
    add("f.playable = ?", q.playable ? 1 : 0);
  }
  if (q.documentary !== undefined && !(q.documentary && driver.facet === "doc")) {
    add("f.is_doc = ?", q.documentary ? 1 : 0);
  }
  if (q.quality && !(q.quality === "HD" && driver.facet === "hd")) add("f.quality = ?", q.quality);
  if (q.decade && driver.facet !== `d:${q.decade}`) add("f.decade = ?", q.decade);
  if (q.lengthBucket && driver.facet !== `l:${q.lengthBucket}`) {
    add("f.length_bucket = ?", q.lengthBucket);
  }
  // Year range and text search need the titles row (joined by primary key).
  // Text search moves to SQLite FTS5 in Phase 7.
  if (q.yearFrom !== undefined) add("t.year >= ?", q.yearFrom);
  if (q.yearTo !== undefined) add("t.year <= ?", q.yearTo);
  if (q.q?.trim()) {
    const term = normalise(q.q.trim()).replace(/[\\%_]/g, (c) => `\\${c}`);
    add("t.search LIKE ? ESCAPE '\\'", `%${term}%`);
  }
  const sort = q.sort ?? "popularity";
  if (q.after && sort === "popularity") {
    // Seek past the cursor in the facet's (popularity DESC, id) order: cost stays flat at
    // any depth, unlike OFFSET.
    where.push("(f.popularity < ? OR (f.popularity = ? AND f.id > ?))");
    args.push(q.after.popularity, q.after.popularity, q.after.id);
    residual++;
  }
  const needsTitles = sort !== "popularity" || /\bt\./.test(where.join(" "));
  const from = `facets f${needsTitles ? " JOIN titles t ON t.id = f.id" : ""}`;
  const clause = `WHERE ${where.join(" AND ")}`;
  const { page, pageSize } = pageArgs(q.page, q.pageSize);
  const offset = q.after ? 0 : (page - 1) * pageSize;

  // With a cursor the grid already knows the total from its first page.
  const total = q.after
    ? -1
    : residual === 0
      ? driver.n
      : (
          await run<{ n: number }>(
            `count ${driver.facet}`,
            `SELECT COUNT(*) AS n FROM ${from} ${clause}`,
            args,
            "get",
            driver.n,
          )
        ).n;
  const rows = await run<Record<C, C extends "card" ? string : Buffer>[]>(
    `page ${driver.facet}`,
    `SELECT b.${column} AS ${column}, f.popularity AS _pop, f.id AS _id
     FROM ${from} JOIN title_blobs b ON b.id = f.id
     ${clause} ORDER BY ${ORDER[sort]}, f.id LIMIT ? OFFSET ?`,
    [...args, pageSize, offset],
    "all",
    residual === 0 && sort === "popularity" ? offset + pageSize : driver.n,
  );
  const last = rows.at(-1) as { _pop: number; _id: string } | undefined;
  const next =
    sort === "popularity" && last && rows.length === pageSize
      ? { popularity: last._pop, id: last._id }
      : null;
  return { rows, total, page, pageSize, next };
}

function paged<T>(
  items: T[],
  total: number,
  page: number,
  pageSize: number,
  next: Paged<T>["next"] = null,
): Paged<T> {
  return {
    items,
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
    next,
  };
}

/** Full titles (heavier: decodes each row). */
export async function browse(query: BrowseQuery = {}): Promise<Paged<Title>> {
  const r = await browseRows("data", query);
  return paged(
    r.rows.map((x) => decode(x.data as Buffer)),
    r.total,
    r.page,
    r.pageSize,
    r.next,
  );
}

/** Cards only (fast): for grids. */
export async function browseCards(query: BrowseQuery = {}): Promise<Paged<CardTitle>> {
  const r = await browseRows("card", query);
  return paged(
    r.rows.map((x) => JSON.parse(x.card as string) as CardTitle),
    r.total,
    r.page,
    r.pageSize,
    r.next,
  );
}

// ------------------------------------------------------------------ rows

export type RowType = "rule" | "personal" | "suggestion" | "live";

export interface RowInfo {
  id: string;
  label: string;
  type: RowType;
  /** Titles available for "See all" (capped at export). */
  total: number;
}

/** Rows for a profile ("maurice") or page ("page:movies"), in display order. */
export async function getRows(scope: string): Promise<RowInfo[]> {
  return await run<RowInfo[]>(
    `rows ${scope}`,
    "SELECT id, label, type, total FROM rows WHERE scope = ? ORDER BY pos",
    [scope],
    "all",
  );
}

export async function getRow(scope: string, rowId: string): Promise<RowInfo | null> {
  return (
    (await run<RowInfo | undefined>(
      `row ${scope}/${rowId}`,
      "SELECT id, label, type, total FROM rows WHERE scope = ? AND id = ?",
      [scope, rowId],
      "get",
    )) ?? null
  );
}

export async function getRowCards(
  scope: string,
  rowId: string,
  offset = 0,
  limit = 40,
): Promise<CardTitle[]> {
  return (
    await run<{ card: string }[]>(
      `row cards ${scope}/${rowId}`,
      `SELECT b.card FROM row_items r JOIN title_blobs b ON b.id = r.title_id
     WHERE r.scope = ? AND r.row_id = ? ORDER BY r.pos LIMIT ? OFFSET ?`,
      [scope, rowId, limit, offset],
      "all",
      offset + limit,
    )
  ).map((r) => JSON.parse(r.card) as CardTitle);
}

export async function getRowIds(scope: string, rowId: string, limit = 40): Promise<string[]> {
  return (
    await run<{ title_id: string }[]>(
      `row ids ${scope}/${rowId}`,
      "SELECT title_id FROM row_items WHERE scope = ? AND row_id = ? ORDER BY pos LIMIT ?",
      [scope, rowId, limit],
      "all",
    )
  ).map((r) => r.title_id);
}
export async function getRowPage(
  scope: string,
  rowId: string,
  page = 1,
  pageSize = 40,
): Promise<Paged<CardTitle>> {
  const info = await getRow(scope, rowId);
  const p = pageArgs(page, pageSize);
  if (!info) return paged([], 0, 1, p.pageSize);
  return paged(
    await getRowCards(scope, rowId, (p.page - 1) * p.pageSize, p.pageSize),
    info.total,
    p.page,
    p.pageSize,
  );
}

// ------------------------------------------------------------------ pools (fresh rows)

export interface PoolItem {
  id: string;
  w: number;
  /** Sensitive titles are never placed first in a row (NEXT_STEPS §6.2). */
  sensitive?: boolean;
}

/** Rows sample their cards from this many top titles (export POOL). */
const POOL = 200;

/**
 * A row's sampling pool: its first ~200 titles with weights (NEXT_STEPS 5.3). freeOnly keeps
 * playable titles (scans at most the row's stored list, by primary key).
 */
export async function getRowPool(
  scope: string,
  rowId: string,
  freeOnly = false,
): Promise<PoolItem[]> {
  return (
    await run<{ id: string; w: number; sensitive: number }[]>(
      `pool ${scope}/${rowId}${freeOnly ? " free" : ""}`,
      `SELECT title_id AS id, w, sensitive FROM row_items WHERE scope = ? AND row_id = ?${
        freeOnly ? " AND playable = 1" : ""
      } ORDER BY pos LIMIT ?`,
      [scope, rowId, POOL],
      "all",
    )
  ).map((r) => ({ id: r.id, w: r.w, sensitive: r.sensitive === 1 }));
}

export interface HeroPoolItem extends PoolItem {
  playable: boolean;
}

export async function getHeroPool(scope: string): Promise<HeroPoolItem[]> {
  return (
    await run<{ id: string; w: number; playable: number }[]>(
      `hero pool ${scope}`,
      "SELECT title_id AS id, w, playable FROM hero_pool WHERE scope = ? ORDER BY pos",
      [scope],
      "all",
    )
  ).map((r) => ({ id: r.id, w: r.w, playable: r.playable === 1 }));
}

// ------------------------------------------------------------------ titles

export async function getTitleBySlug(slug: string): Promise<Title | null> {
  const row = await run<{ data: Buffer } | undefined>(
    `title ${slug}`,
    "SELECT b.data FROM titles t JOIN title_blobs b ON b.id = t.id WHERE t.slug = ?",
    [slug],
    "get",
  );
  return row ? decode(row.data) : null;
}

export async function getTitlesByIds(ids: string[]): Promise<Title[]> {
  if (ids.length === 0) return [];
  const rows = await run<{ id: string; data: Buffer }[]>(
    `titles ×${ids.length}`,
    `SELECT id, data FROM title_blobs WHERE id IN (${ids.map(() => "?").join(",")})`,
    ids,
    "all",
  );
  const byId = new Map(rows.map((r) => [r.id, decode(r.data)]));
  // Keep the caller's order.
  return ids.flatMap((id) => byId.get(id) ?? []);
}

export async function getCardsByIds(ids: string[]): Promise<CardTitle[]> {
  if (ids.length === 0) return [];
  const rows = await run<{ id: string; card: string }[]>(
    `cards ×${ids.length}`,
    `SELECT id, card FROM title_blobs WHERE id IN (${ids.map(() => "?").join(",")})`,
    ids,
    "all",
  );
  const byId = new Map(rows.map((r) => [r.id, JSON.parse(r.card) as CardTitle]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/** Genres present for a kind (or all kinds), most titles first (pre-counted at export). */
export async function genresFor(kind?: TitleKind, documentary?: boolean): Promise<string[]> {
  const doc = documentary === undefined ? -1 : documentary ? 1 : 0;
  return (
    await run<{ genre: string }[]>(
      `genres ${kind ?? "*"}/${doc}`,
      "SELECT genre FROM genres WHERE kind = ? AND doc = ? ORDER BY n DESC",
      [kind ?? "*", doc],
      "all",
    )
  ).map((r) => r.genre);
}

/** Total titles (stored at export, so no table scan). */
export async function catalogCount(): Promise<number> {
  const row = await run<{ value: string } | undefined>(
    "count",
    "SELECT value FROM meta WHERE key = 'count'",
    [],
    "get",
  );
  return Number(row?.value ?? 0);
}

/** ISO time of the export now being served (the last refresh that reached the site), or null. */
export async function catalogExportedAt(): Promise<string | null> {
  const row = await run<{ value: string } | undefined>(
    "exportedAt",
    "SELECT value FROM meta WHERE key = 'exportedAt'",
    [],
    "get",
  );
  return row?.value ?? null;
}

// ------------------------------------------------------------------ endless feed (§8.1)

export interface ExtraRowInfo {
  id: string;
  label: string;
}

/** Number of endless-feed rows for a scope (pre-counted in meta). */
export async function extraRowCount(scope: string): Promise<number> {
  const row = await run<{ value: string } | undefined>(
    `extra count ${scope}`,
    "SELECT value FROM meta WHERE key = ?",
    [`extra:${scope}`],
    "get",
  );
  return Number(row?.value ?? 0);
}

/** Endless-feed rows `pos` in [from, from + n): a primary-key range read. */
export async function getExtraRows(
  scope: string,
  from: number,
  n: number,
): Promise<ExtraRowInfo[]> {
  return await run<ExtraRowInfo[]>(
    `extra rows ${scope} ${from}+${n}`,
    "SELECT id, label FROM extra_rows WHERE scope = ? AND pos >= ? AND pos < ? ORDER BY pos",
    [scope, from, from + n],
    "all",
  );
}

// ------------------------------------------------------------------ search (Phase 7)

export interface SearchQuery {
  q: string;
  kind?: TitleKind;
  genre?: string;
  /** A topic ("documentary", "news", "africa", "science", "classic", "sports") or a sport. */
  topic?: string;
  decade?: Decade;
  lengthBucket?: LengthBucket;
  /** ISO 639-1 original language, e.g. "en", "sw", "ko". */
  language?: string;
  hd?: boolean;
  free?: boolean;
  /** Provider name, e.g. "Netflix". */
  provider?: string;
  limit?: number;
}

export interface SearchResult {
  items: CardTitle[];
  /** "Did you mean" when nothing matched (null otherwise). */
  suggestion: string | null;
  ms: number;
}

const words = (x: string): string[] =>
  normalise(x)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** FTS5 query: every word must match (as a prefix for the last word, as you type). */
function ftsQuery(ws: string[]): string {
  return ws
    .map((w, i) => `"${w.replace(/"/g, "")}"${i === ws.length - 1 && w.length >= 2 ? "*" : ""}`)
    .join(" ");
}

/**
 * Full-catalog title search (FTS5 index; filters on the matched rows only), ranked by text
 * relevance and popularity. Under 100 ms for the full catalog.
 */
export async function searchCards(sq: SearchQuery): Promise<SearchResult> {
  const start = performance.now();
  const ws = words(sq.q);
  if (ws.length === 0) return { items: [], suggestion: null, ms: 0 };
  const where = ["title_fts MATCH ?"];
  const args: unknown[] = [ftsQuery(ws)];
  const add = (sql: string, v: unknown) => {
    where.push(sql);
    args.push(v);
  };
  if (sq.kind) add("t.kind = ?", sq.kind);
  if (sq.genre) add("t.genres LIKE ?", `%|${sq.genre}|%`);
  if (sq.topic) add("m.topics LIKE ?", `%|${sq.topic}|%`);
  if (sq.decade) add("t.decade = ?", sq.decade);
  if (sq.lengthBucket) add("t.length_bucket = ?", sq.lengthBucket);
  if (sq.language) add("m.language = ?", sq.language);
  if (sq.hd) add("t.quality = ?", "HD");
  if (sq.free) add("t.playable = ?", 1);
  if (sq.provider) add("m.providers LIKE ?", `%|${sq.provider}|%`);
  const rows = await run<{ id: string; r: number; popularity: number }[]>(
    "search",
    `SELECT t.id, bm25(title_fts, 10.0, 1.0) AS r, t.popularity FROM title_fts
       JOIN titles t ON t.rowid = title_fts.rowid
       JOIN search_meta m ON m.rowid = title_fts.rowid
     WHERE ${where.join(" AND ")} ORDER BY r LIMIT 300`,
    args,
    "all",
  );
  // bm25 is negative (lower = better); popularity breaks near-ties toward known titles.
  const score = (x: { r: number; popularity: number }) => -x.r + 0.6 * Math.log10(1 + x.popularity);
  const ids = rows
    .sort((a, b) => score(b) - score(a))
    .slice(0, sq.limit ?? 48)
    .map((x) => x.id);
  const items = await getCardsByIds(ids);
  const suggestion = items.length === 0 ? await didYouMean(ws) : null;
  return { items, suggestion, ms: Math.round(performance.now() - start) };
}

/** Closest known title word per word (same first two letters, edit distance ≤ 2). */
async function didYouMean(ws: string[]): Promise<string | null> {
  let changed = false;
  const out = await Promise.all(
    ws.map(async (w) => {
      if (w.length < 3) return w;
      const prefix = w.slice(0, 2);
      const cands = await run<{ term: string; n: number }[]>(
        "terms",
        "SELECT term, n FROM terms WHERE term >= ? AND term < ? LIMIT 3000",
        [prefix, `${prefix}\uffff`],
        "all",
      );
      if (cands.some((c) => c.term === w)) return w;
      let best: { term: string; d: number; n: number } | null = null;
      for (const c of cands) {
        if (Math.abs(c.term.length - w.length) > 2) continue;
        const d = editDistance(w, c.term);
        if (d <= 2 && (!best || d < best.d || (d === best.d && c.n > best.n))) {
          best = { term: c.term, d, n: c.n };
        }
      }
      if (best) {
        changed = true;
        return best.term;
      }
      return w;
    }),
  );
  return changed ? out.join(" ") : null;
}

function editDistance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/** Search filter options stored at export: "providers" or "languages", most titles first. */
export async function metaList(key: "providers" | "languages"): Promise<string[]> {
  const row = await run<{ value: string } | undefined>(
    `meta ${key}`,
    "SELECT value FROM meta WHERE key = ?",
    [key],
    "get",
  );
  return row ? (JSON.parse(row.value) as string[]) : [];
}

// ------------------------------------------------------------------ hero decks

export interface DeckMeta {
  /** Pool version: changes only when the pool changes (starts a new cycle). */
  v: string;
  free: number;
  paid: number;
  /** Mixed deck (recommender homes). */
  all: number;
}

export async function getDeckMeta(scope: string): Promise<DeckMeta | null> {
  const row = await run<{ value: string } | undefined>(
    `deck meta ${scope}`,
    "SELECT value FROM meta WHERE key = ?",
    [`deck:${scope}`],
    "get",
  );
  return row ? (JSON.parse(row.value) as DeckMeta) : null;
}

/** Title id at a deck position (primary-key lookup). deck: 1 free, 0 paid, 2 mixed. */
export async function getDeckId(
  scope: string,
  deck: 0 | 1 | 2,
  pos: number,
): Promise<string | null> {
  const row = await run<{ id: string } | undefined>(
    `deck ${scope}/${deck}`,
    "SELECT id FROM hero_deck WHERE scope = ? AND deck = ? AND pos = ?",
    [scope, deck, pos],
    "get",
  );
  return row?.id ?? null;
}

/** Is this title in the scope's hero deck? Returns its deck, or null. (Indexed.) */
export async function deckOf(scope: string, id: string): Promise<0 | 1 | 2 | null> {
  const row = await run<{ deck: 0 | 1 | 2 } | undefined>(
    `deck has ${scope}`,
    "SELECT deck FROM hero_deck WHERE scope = ? AND id = ?",
    [scope, id],
    "get",
  );
  return row?.deck ?? null;
}

/** The catalog's query runner (dev query-plan check included), for src/lib/smart-search.ts. */
export const catalogQuery = run;
