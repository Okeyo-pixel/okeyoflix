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
let checkedAt = 0;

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
  const now = Date.now();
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
}

const ORDER: Record<NonNullable<BrowseQuery["sort"]>, string> = {
  popularity: "popularity DESC",
  rating: "rating IS NULL, rating DESC, popularity DESC",
  newest: "year IS NULL, year DESC, popularity DESC",
  oldest: "year IS NULL, year ASC, popularity DESC",
  title: "title COLLATE NOCASE ASC",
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

function browseRows<C extends "card" | "data">(
  column: C,
  query: BrowseQuery,
): {
  rows: Record<C, C extends "card" ? string : Buffer>[];
  total: number;
  page: number;
  pageSize: number;
} {
  const where: string[] = [];
  const args: (string | number)[] = [];
  const add = (sql: string, value: string | number): void => {
    where.push(sql);
    args.push(value);
  };
  if (query.kind) add("kind = ?", query.kind);
  if (query.playable !== undefined) add("playable = ?", query.playable ? 1 : 0);
  if (query.documentary !== undefined) add("is_doc = ?", query.documentary ? 1 : 0);
  if (query.genre) add("genres LIKE ?", `%|${query.genre}|%`);
  if (query.quality) add("quality = ?", query.quality);
  if (query.decade) add("decade = ?", query.decade);
  if (query.lengthBucket) add("length_bucket = ?", query.lengthBucket);
  if (query.yearFrom !== undefined) add("year >= ?", query.yearFrom);
  if (query.yearTo !== undefined) add("year <= ?", query.yearTo);
  if (query.q?.trim()) {
    const term = normalise(query.q.trim()).replace(/[\\%_]/g, (c) => `\\${c}`);
    add("search LIKE ? ESCAPE '\\'", `%${term}%`);
  }
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const { page, pageSize } = pageArgs(query.page, query.pageSize);
  const total = (
    conn()
      .prepare(`SELECT COUNT(*) AS n FROM titles t ${clause}`)
      .get(...args) as { n: number }
  ).n;
  const rows = conn()
    .prepare(
      `SELECT b.${column} AS ${column} FROM titles t JOIN title_blobs b ON b.id = t.id ${clause} ORDER BY ${ORDER[query.sort ?? "popularity"]} LIMIT ? OFFSET ?`,
    )
    .all(...args, pageSize, (page - 1) * pageSize) as Record<
    C,
    C extends "card" ? string : Buffer
  >[];
  return { rows, total, page, pageSize };
}

function paged<T>(items: T[], total: number, page: number, pageSize: number): Paged<T> {
  return { items, total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

/** Full titles (heavier: decodes each row). */
export function browse(query: BrowseQuery = {}): Paged<Title> {
  const r = browseRows("data", query);
  return paged(
    r.rows.map((x) => decode(x.data as Buffer)),
    r.total,
    r.page,
    r.pageSize,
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
  return conn()
    .prepare("SELECT id, label, type, total FROM rows WHERE scope = ? ORDER BY pos")
    .all(scope) as RowInfo[];
}

export function getRow(scope: string, rowId: string): RowInfo | null {
  return (
    (conn()
      .prepare("SELECT id, label, type, total FROM rows WHERE scope = ? AND id = ?")
      .get(scope, rowId) as RowInfo | undefined) ?? null
  );
}

export function getRowCards(scope: string, rowId: string, offset = 0, limit = 40): CardTitle[] {
  const rows = conn()
    .prepare(
      `SELECT b.card FROM row_items r JOIN title_blobs b ON b.id = r.title_id
       WHERE r.scope = ? AND r.row_id = ? ORDER BY r.pos LIMIT ? OFFSET ?`,
    )
    .all(scope, rowId, limit, offset) as { card: string }[];
  return rows.map((r) => JSON.parse(r.card) as CardTitle);
}

export function getRowIds(scope: string, rowId: string, limit = 40): string[] {
  return (
    conn()
      .prepare("SELECT title_id FROM row_items WHERE scope = ? AND row_id = ? ORDER BY pos LIMIT ?")
      .all(scope, rowId, limit) as { title_id: string }[]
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

// ------------------------------------------------------------------ titles

export function getTitleBySlug(slug: string): Title | null {
  const row = conn()
    .prepare("SELECT b.data FROM titles t JOIN title_blobs b ON b.id = t.id WHERE t.slug = ?")
    .get(slug) as { data: Buffer } | undefined;
  return row ? decode(row.data) : null;
}

export function getTitlesByIds(ids: string[]): Title[] {
  if (ids.length === 0) return [];
  const rows = conn()
    .prepare(`SELECT id, data FROM title_blobs WHERE id IN (${ids.map(() => "?").join(",")})`)
    .all(...ids) as { id: string; data: Buffer }[];
  const byId = new Map(rows.map((r) => [r.id, decode(r.data)]));
  // Keep the caller's order.
  return ids.flatMap((id) => byId.get(id) ?? []);
}

export function getCardsByIds(ids: string[]): CardTitle[] {
  if (ids.length === 0) return [];
  const rows = conn()
    .prepare(`SELECT id, card FROM title_blobs WHERE id IN (${ids.map(() => "?").join(",")})`)
    .all(...ids) as { id: string; card: string }[];
  const byId = new Map(rows.map((r) => [r.id, JSON.parse(r.card) as CardTitle]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/** Genres present for a kind (or all kinds), most titles first. */
/** Genres present for a kind (or all kinds), most titles first (pre-counted at export). */
export function genresFor(kind?: TitleKind, documentary?: boolean): string[] {
  const doc = documentary === undefined ? null : documentary ? 1 : 0;
  return (
    conn()
      .prepare("SELECT genre FROM genres WHERE kind = ? AND is_doc IS ? ORDER BY n DESC")
      .all(kind ?? "*", doc) as { genre: string }[]
  ).map((r) => r.genre);
}
export function catalogCount(): number {
  return (conn().prepare("SELECT COUNT(*) AS n FROM titles").get() as { n: number }).n;
}
