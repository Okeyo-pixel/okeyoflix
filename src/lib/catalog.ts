// Server-only module (uses node:fs via better-sqlite3): import from server components / route handlers.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import Database from "better-sqlite3";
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

/**
 * data/catalog.json names the current export (scripts/export-catalog.ts writes a new versioned
 * file each time). It's re-checked at most every 10 s, so a fresh export goes live without
 * restarting the server. Falls back to data/catalog.db (pre-versioning exports).
 */
const DATA_DIR = path.join(process.cwd(), "data");
const RECHECK_MS = 10_000;
let db: Database.Database | null = null;
let openFile = "";
let checkedAt = -Infinity;

function currentFile(): string {
  try {
    const p = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "catalog.json"), "utf8")) as {
      file?: string;
    };
    if (p.file && /^catalog-\d{14}\.db$/.test(p.file)) return p.file;
  } catch {
    /* no pointer yet */
  }
  return "catalog.db";
}

function conn(): Database.Database {
  // performance.now(): elapsed-time check only (Date.now() is disallowed while prerendering).
  const now = performance.now();
  if (db && now - checkedAt < RECHECK_MS) return db;
  checkedAt = now;
  const file = currentFile();
  if (!db || file !== openFile) {
    const next = new Database(path.join(DATA_DIR, file), { readonly: true, fileMustExist: true });
    db?.close();
    db = next;
    openFile = file;
  }
  return db;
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
  checkedPlans.add(sql);
  const plan = conn()
    .prepare(`EXPLAIN QUERY PLAN ${sql}`)
    .all(...args) as { detail: string }[];
  // "SCAN x" without an index = reads every row. (SCAN ... USING INDEX walks an index range.)
  const scans = plan.filter((p) => /^SCAN (?!.*USING (COVERING )?INDEX)/.test(p.detail));
  if (scans.length) {
    console.warn(
      `[catalog] FULL SCAN: ${scans.map((s) => s.detail).join("; ")}\n  ${sql.replace(/\s+/g, " ")}`,
    );
  }
}

function run<T>(
  label: string,
  sql: string,
  args: unknown[],
  mode: "all" | "get",
  rowsRead?: number,
): T {
  if (DEV) checkPlan(sql, args);
  const start = performance.now();
  const stmt = conn().prepare(sql);
  const result = (mode === "all" ? stmt.all(...args) : stmt.get(...args)) as T;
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
function facetSize(facet: string, kinds: string[]): number {
  const rows = run<{ n: number }[]>(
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
function browseRows<C extends "card" | "data">(
  column: C,
  q: BrowseQuery,
): {
  rows: Record<C, C extends "card" ? string : Buffer>[];
  total: number;
  page: number;
  pageSize: number;
  next: Paged<unknown>["next"];
} {
  // kind "*" facet entries cover "any kind" as one ordered range (no merge/sort).
  const kinds: string[] = [q.kind ?? "*"];
  // Candidate driving facets for the active filters; the smallest one wins.
  const candidates: string[] = [];
  if (q.genre) candidates.push(`g:${q.genre}`);
  if (q.playable !== undefined) candidates.push(q.playable ? "free" : "paid");
  if (q.quality === "HD") candidates.push("hd");
  if (q.documentary) candidates.push("doc");
  if (q.decade) candidates.push(`d:${q.decade}`);
  if (q.lengthBucket) candidates.push(`l:${q.lengthBucket}`);
  const sized = candidates.map((c) => ({ facet: c, n: facetSize(c, kinds) }));
  sized.sort((a, b) => a.n - b.n);
  const driver = sized[0] ?? { facet: "all", n: facetSize("all", kinds) };

  const where = [`f.facet = ?`, `f.kind IN (${kinds.map(() => "?").join(",")})`];
  const args: (string | number)[] = [driver.facet, ...kinds];
  let residual = 0;
  const add = (sql: string, value: string | number): void => {
    where.push(sql);
    args.push(value);
    residual++;
  };
  if (q.genre && driver.facet !== `g:${q.genre}`) add("f.genres LIKE ?", `%|${q.genre}|%`);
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
      : run<{ n: number }>(
          `count ${driver.facet}`,
          `SELECT COUNT(*) AS n FROM ${from} ${clause}`,
          args,
          "get",
          driver.n,
        ).n;
  const rows = run<Record<C, C extends "card" ? string : Buffer>[]>(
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
export function browse(query: BrowseQuery = {}): Paged<Title> {
  const r = browseRows("data", query);
  return paged(
    r.rows.map((x) => decode(x.data as Buffer)),
    r.total,
    r.page,
    r.pageSize,
    r.next,
  );
}

/** Cards only (fast): for grids. */
export function browseCards(query: BrowseQuery = {}): Paged<CardTitle> {
  const r = browseRows("card", query);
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
export function getRows(scope: string): RowInfo[] {
  return run<RowInfo[]>(
    `rows ${scope}`,
    "SELECT id, label, type, total FROM rows WHERE scope = ? ORDER BY pos",
    [scope],
    "all",
  );
}

export function getRow(scope: string, rowId: string): RowInfo | null {
  return (
    run<RowInfo | undefined>(
      `row ${scope}/${rowId}`,
      "SELECT id, label, type, total FROM rows WHERE scope = ? AND id = ?",
      [scope, rowId],
      "get",
    ) ?? null
  );
}

export function getRowCards(scope: string, rowId: string, offset = 0, limit = 40): CardTitle[] {
  return run<{ card: string }[]>(
    `row cards ${scope}/${rowId}`,
    `SELECT b.card FROM row_items r JOIN title_blobs b ON b.id = r.title_id
     WHERE r.scope = ? AND r.row_id = ? ORDER BY r.pos LIMIT ? OFFSET ?`,
    [scope, rowId, limit, offset],
    "all",
    offset + limit,
  ).map((r) => JSON.parse(r.card) as CardTitle);
}

export function getRowIds(scope: string, rowId: string, limit = 40): string[] {
  return run<{ title_id: string }[]>(
    `row ids ${scope}/${rowId}`,
    "SELECT title_id FROM row_items WHERE scope = ? AND row_id = ? ORDER BY pos LIMIT ?",
    [scope, rowId, limit],
    "all",
  ).map((r) => r.title_id);
}
export function getRowPage(
  scope: string,
  rowId: string,
  page = 1,
  pageSize = 40,
): Paged<CardTitle> {
  const info = getRow(scope, rowId);
  const p = pageArgs(page, pageSize);
  if (!info) return paged([], 0, 1, p.pageSize);
  return paged(
    getRowCards(scope, rowId, (p.page - 1) * p.pageSize, p.pageSize),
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
export function getRowPool(scope: string, rowId: string, freeOnly = false): PoolItem[] {
  return run<{ id: string; w: number; sensitive: number }[]>(
    `pool ${scope}/${rowId}${freeOnly ? " free" : ""}`,
    `SELECT title_id AS id, w, sensitive FROM row_items WHERE scope = ? AND row_id = ?${
      freeOnly ? " AND playable = 1" : ""
    } ORDER BY pos LIMIT ?`,
    [scope, rowId, POOL],
    "all",
  ).map((r) => ({ id: r.id, w: r.w, sensitive: r.sensitive === 1 }));
}

export interface HeroPoolItem extends PoolItem {
  playable: boolean;
}

export function getHeroPool(scope: string): HeroPoolItem[] {
  return run<{ id: string; w: number; playable: number }[]>(
    `hero pool ${scope}`,
    "SELECT title_id AS id, w, playable FROM hero_pool WHERE scope = ? ORDER BY pos",
    [scope],
    "all",
  ).map((r) => ({ id: r.id, w: r.w, playable: r.playable === 1 }));
}

// ------------------------------------------------------------------ titles

export function getTitleBySlug(slug: string): Title | null {
  const row = run<{ data: Buffer } | undefined>(
    `title ${slug}`,
    "SELECT b.data FROM titles t JOIN title_blobs b ON b.id = t.id WHERE t.slug = ?",
    [slug],
    "get",
  );
  return row ? decode(row.data) : null;
}

export function getTitlesByIds(ids: string[]): Title[] {
  if (ids.length === 0) return [];
  const rows = run<{ id: string; data: Buffer }[]>(
    `titles ×${ids.length}`,
    `SELECT id, data FROM title_blobs WHERE id IN (${ids.map(() => "?").join(",")})`,
    ids,
    "all",
  );
  const byId = new Map(rows.map((r) => [r.id, decode(r.data)]));
  // Keep the caller's order.
  return ids.flatMap((id) => byId.get(id) ?? []);
}

export function getCardsByIds(ids: string[]): CardTitle[] {
  if (ids.length === 0) return [];
  const rows = run<{ id: string; card: string }[]>(
    `cards ×${ids.length}`,
    `SELECT id, card FROM title_blobs WHERE id IN (${ids.map(() => "?").join(",")})`,
    ids,
    "all",
  );
  const byId = new Map(rows.map((r) => [r.id, JSON.parse(r.card) as CardTitle]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/** Genres present for a kind (or all kinds), most titles first (pre-counted at export). */
export function genresFor(kind?: TitleKind, documentary?: boolean): string[] {
  const doc = documentary === undefined ? -1 : documentary ? 1 : 0;
  return run<{ genre: string }[]>(
    `genres ${kind ?? "*"}/${doc}`,
    "SELECT genre FROM genres WHERE kind = ? AND doc = ? ORDER BY n DESC",
    [kind ?? "*", doc],
    "all",
  ).map((r) => r.genre);
}

/** Total titles (stored at export, so no table scan). */
export function catalogCount(): number {
  const row = run<{ value: string } | undefined>(
    "count",
    "SELECT value FROM meta WHERE key = 'count'",
    [],
    "get",
  );
  return Number(row?.value ?? 0);
}

// ------------------------------------------------------------------ endless feed (§8.1)

export interface ExtraRowInfo {
  id: string;
  label: string;
}

/** Number of endless-feed rows for a scope (pre-counted in meta). */
export function extraRowCount(scope: string): number {
  const row = run<{ value: string } | undefined>(
    `extra count ${scope}`,
    "SELECT value FROM meta WHERE key = ?",
    [`extra:${scope}`],
    "get",
  );
  return Number(row?.value ?? 0);
}

/** Endless-feed rows `pos` in [from, from + n): a primary-key range read. */
export function getExtraRows(scope: string, from: number, n: number): ExtraRowInfo[] {
  return run<ExtraRowInfo[]>(
    `extra rows ${scope} ${from}+${n}`,
    "SELECT id, label FROM extra_rows WHERE scope = ? AND pos >= ? AND pos < ? ORDER BY pos",
    [scope, from, from + n],
    "all",
  );
}
