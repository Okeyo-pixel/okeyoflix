import Database from "better-sqlite3";
import type { Title } from "../../src/lib/types.ts";

export type Db = Database.Database;

export interface YtVideoRow {
  video_id: string;
  channel_id: string;
  title: string;
  description: string;
  published_at: string;
  duration_s: number;
  definition: string;
  embeddable: number;
  view_count: number;
  thumb: string;
  keep: number;
}

export function openDb(path: string): Db {
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 60000");
  db.exec(`
    CREATE TABLE IF NOT EXISTS titles (
      id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, kind TEXT NOT NULL,
      year INTEGER, source TEXT NOT NULL, title TEXT NOT NULL, data TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS titles_title ON titles(title);
    CREATE TABLE IF NOT EXISTS yt_videos (
      video_id TEXT PRIMARY KEY, channel_id TEXT NOT NULL, title TEXT, description TEXT,
      published_at TEXT, duration_s INTEGER, definition TEXT, embeddable INTEGER,
      view_count INTEGER, thumb TEXT, keep INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS yt_channel ON yt_videos(channel_id);
    CREATE TABLE IF NOT EXISTS yt_cursor (
      channel_id TEXT PRIMARY KEY, newest_video_id TEXT, scanned INTEGER NOT NULL DEFAULT 0, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS tmdb_queue (kind TEXT NOT NULL, id INTEGER NOT NULL, PRIMARY KEY (kind, id));
    CREATE TABLE IF NOT EXISTS tmdb_raw (kind TEXT NOT NULL, id INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (kind, id));
    CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS match_cache (key TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS direct_items (id TEXT PRIMARY KEY, provider TEXT NOT NULL, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS archive_items (
      identifier TEXT PRIMARY KEY, collection TEXT NOT NULL, status TEXT NOT NULL,
      reason TEXT, data TEXT
    );
  `);
  return db;
}

export function upsertTitle(db: Db, t: Title): void {
  db.prepare(
    `INSERT INTO titles (id, slug, kind, year, source, title, data)
     VALUES (@id, @slug, @kind, @year, @source, @title, @data)
     ON CONFLICT(id) DO UPDATE SET slug=excluded.slug, kind=excluded.kind, year=excluded.year,
       source=excluded.source, title=excluded.title, data=excluded.data`,
  ).run({
    id: t.id,
    slug: t.slug,
    kind: t.kind,
    year: t.year,
    source: t.source,
    title: t.title,
    data: JSON.stringify(t),
  });
}

export function allTitles(db: Db): Title[] {
  return (db.prepare("SELECT data FROM titles").all() as { data: string }[]).map(
    (r) => JSON.parse(r.data) as Title,
  );
}
