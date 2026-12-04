// Clears the "query already run" cache so a deeper TMDB sweep can re-run (already-fetched titles are kept).
//   node scripts/reset-tmdb-queries.ts [dbPath]
import { openDb } from "./lib/db.ts";

const db = openDb(process.argv[2] ?? "data/catalog.sqlite");
const n = db.prepare("DELETE FROM kv WHERE key LIKE 'q:%'").run().changes;
console.log(`cleared ${n} cached TMDB queries`);
