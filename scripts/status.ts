// Prints row counts for the ingestion database: node scripts/status.ts [dbPath]
import { openDb } from "./lib/db.ts";

const db = openDb(process.argv[2] ?? "data/catalog.sqlite");
const n = (sql: string): number => (db.prepare(sql).get() as { n: number }).n;
console.log({
  tmdb: n("SELECT COUNT(*) n FROM tmdb_raw"),
  youtubeRead: n("SELECT COUNT(*) n FROM yt_videos"),
  youtubeKept: n("SELECT COUNT(*) n FROM yt_videos WHERE keep = 1"),
  archiveAccepted: n("SELECT COUNT(*) n FROM archive_items WHERE status = 'accepted'"),
  archiveRejected: n("SELECT COUNT(*) n FROM archive_items WHERE status = 'rejected'"),
  direct: n("SELECT COUNT(*) n FROM direct_items"),
  titles: n("SELECT COUNT(*) n FROM titles"),
});
console.log(
  db
    .prepare("SELECT collection, status, COUNT(*) n FROM archive_items GROUP BY 1, 2 ORDER BY 1, 2")
    .all()
    .map((r) => JSON.stringify(r))
    .join("\n"),
);
