// The small `live_status` database on Turso (BUILD_PLAN Phase 10, Stage B step 1).
// Separate from the catalog on purpose: push-turso re-creates the catalog database on every
// publish, which would wipe a table kept there. About 80 rows, rewritten every 6 hours.
import { createClient, type Client } from "@libsql/client";

export interface LiveStatusRow {
  channel_id: string;
  is_online: number;
  blocked_in_ke: number;
  embeddable: number;
  live_video_id: string | null;
  last_search_at: string | null;
  checked_at: string;
}

export function liveClient(): Client {
  const url = process.env.TURSO_LIVE_DATABASE_URL;
  const authToken = process.env.TURSO_LIVE_AUTH_TOKEN;
  if (!url || !authToken) throw new Error("TURSO_LIVE_DATABASE_URL / TURSO_LIVE_AUTH_TOKEN not set");
  return createClient({ url, authToken, intMode: "number" });
}

export async function ensureLiveTable(db: Client): Promise<void> {
  await db.execute(`CREATE TABLE IF NOT EXISTS live_status (
    channel_id TEXT PRIMARY KEY,
    is_online INTEGER NOT NULL,
    blocked_in_ke INTEGER NOT NULL,
    live_video_id TEXT,
    last_search_at TEXT,
    checked_at TEXT NOT NULL,
    embeddable INTEGER NOT NULL DEFAULT 1
  )`);
  // Tables created before the Sporty TV fallback have no embeddable column yet.
  try {
    await db.execute("ALTER TABLE live_status ADD COLUMN embeddable INTEGER NOT NULL DEFAULT 1");
  } catch {
    /* already there */
  }
}

export async function readLiveStatus(db: Client): Promise<LiveStatusRow[]> {
  const rs = await db.execute("SELECT * FROM live_status");
  return rs.rows as unknown as LiveStatusRow[];
}

export async function writeLiveStatus(db: Client, rows: LiveStatusRow[]): Promise<void> {
  await db.batch(
    rows.map((r) => ({
      sql: `INSERT INTO live_status (channel_id, is_online, blocked_in_ke, embeddable, live_video_id, last_search_at, checked_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(channel_id) DO UPDATE SET is_online = excluded.is_online,
              blocked_in_ke = excluded.blocked_in_ke, embeddable = excluded.embeddable, live_video_id = excluded.live_video_id,
              last_search_at = excluded.last_search_at, checked_at = excluded.checked_at`,
      args: [r.channel_id, r.is_online, r.blocked_in_ke, r.embeddable, r.live_video_id, r.last_search_at, r.checked_at],
    })),
    "write",
  );
}
