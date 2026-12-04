// Server-only module (uses node:fs via better-sqlite3): import from server components / route handlers.
import path from "node:path";
import zlib from "node:zlib";
import Database from "better-sqlite3";
import type { QualityLabel, Title, TitleKind } from "./types";

/**
 * Read-only access to the full catalog (data/catalog.db, built by `npm run ingest` +
 * `npm run export-catalog`). Rows on the home page show ~40 titles; Browse, Search and
 * Genre pages page through everything here.
 */

/** Title JSON is stored brotli-compressed (see scripts/export-catalog.ts). */
function decode(data: Buffer): Title {
  return JSON.parse(zlib.brotliDecompressSync(data).toString("utf8")) as Title;
}

let db: Database.Database | null = null;
function conn(): Database.Database {
  db ??= new Database(path.join(process.cwd(), "data", "catalog.db"), {
    readonly: true,
    fileMustExist: true,
  });
  return db;
}

export interface BrowseQuery {
  kind?: TitleKind;
  /** true = in-site playable only; false = catalog-only only. */
  playable?: boolean;
  documentary?: boolean;
  genre?: string;
  quality?: QualityLabel;
  yearFrom?: number;
  yearTo?: number;
  /** Case- and accent-insensitive title search. */
  q?: string;
  sort?: "popularity" | "rating" | "newest" | "oldest" | "title";
  page?: number;
  pageSize?: number;
}

export interface BrowsePage {
  items: Title[];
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

export function browse(query: BrowseQuery = {}): BrowsePage {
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
  if (query.yearFrom !== undefined) add("year >= ?", query.yearFrom);
  if (query.yearTo !== undefined) add("year <= ?", query.yearTo);
  if (query.q?.trim()) {
    const term = normalise(query.q.trim()).replace(/[\\%_]/g, (c) => `\\${c}`);
    add("search LIKE ? ESCAPE '\\'", `%${term}%`);
  }
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const pageSize = Math.min(Math.max(query.pageSize ?? 40, 1), 200);
  const page = Math.max(query.page ?? 1, 1);
  const total = (
    conn()
      .prepare(`SELECT COUNT(*) AS n FROM titles ${clause}`)
      .get(...args) as { n: number }
  ).n;
  const rows = conn()
    .prepare(
      `SELECT data FROM titles ${clause} ORDER BY ${ORDER[query.sort ?? "popularity"]} LIMIT ? OFFSET ?`,
    )
    .all(...args, pageSize, (page - 1) * pageSize) as { data: Buffer }[];
  return {
    items: rows.map((r) => decode(r.data)),
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export function getTitleBySlug(slug: string): Title | null {
  const row = conn().prepare("SELECT data FROM titles WHERE slug = ?").get(slug) as
    { data: Buffer } | undefined;
  return row ? decode(row.data) : null;
}

export function getTitlesByIds(ids: string[]): Title[] {
  if (ids.length === 0) return [];
  const rows = conn()
    .prepare(`SELECT data FROM titles WHERE id IN (${ids.map(() => "?").join(",")})`)
    .all(...ids) as { data: Buffer }[];
  return rows.map((r) => decode(r.data));
}

export function catalogCount(): number {
  return (conn().prepare("SELECT COUNT(*) AS n FROM titles").get() as { n: number }).n;
}
