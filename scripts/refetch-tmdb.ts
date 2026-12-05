// Re-fetches TMDB details for records older than RAW_VERSION (scripts/lib/tmdb.ts), keeping
// trending ranks. Resumable: only out-of-date records are fetched, so a rerun continues.
//   node --env-file-if-exists=.env.local scripts/refetch-tmdb.ts [--max-minutes 60] [--db path]
import { openDb } from "./lib/db.ts";
import { fetchRaw, RAW_VERSION } from "./lib/tmdb.ts";
import type { RawTmdb, TmdbKind } from "./lib/tmdb.ts";
import { counters, parseArgs, pool } from "./lib/util.ts";

const args = parseArgs(process.argv.slice(2));
const db = openDb(typeof args.db === "string" ? args.db : "data/catalog.sqlite");
const deadline = Date.now() + Number(args["max-minutes"] ?? 60) * 60_000;
const region = "KE";

const todo = (
  db
    .prepare(
      `SELECT kind, id, data FROM tmdb_raw WHERE data NOT LIKE '%"rawVersion":${RAW_VERSION}%'`,
    )
    .all() as {
    kind: TmdbKind;
    id: number;
    data: string;
  }[]
).map((r) => ({
  kind: r.kind,
  id: r.id,
  trendingRank: (JSON.parse(r.data) as RawTmdb).trendingRank,
}));

console.log(
  `refetching ${todo.length} TMDB records (to version ${RAW_VERSION}: origin countries, official trailer only)`,
);
const save = db.prepare("UPDATE tmdb_raw SET data = ? WHERE kind = ? AND id = ?");
const started = Date.now();
let done = 0;
let failed = 0;
await pool(todo, 8, async (t) => {
  if (Date.now() > deadline) return;
  try {
    const raw = await fetchRaw(t.kind, t.id, region);
    raw.trendingRank = t.trendingRank;
    save.run(JSON.stringify(raw), t.kind, t.id);
  } catch (err) {
    failed++;
    if (failed <= 20) console.log(`  skip ${t.kind}/${t.id}: ${String(err).slice(0, 80)}`);
  }
  if (++done % 1000 === 0) {
    const rate = done / ((Date.now() - started) / 1000);
    console.log(`  ${done}/${todo.length} (${rate.toFixed(1)}/s)`);
  }
});
const left = (
  db
    .prepare(`SELECT COUNT(*) n FROM tmdb_raw WHERE data NOT LIKE '%"rawVersion":${RAW_VERSION}%'`)
    .get() as {
    n: number;
  }
).n;
console.log(
  `done: ${done} processed, ${failed} failed, ${left} still missing, ${counters.tmdbRequests} requests, ${Math.round((Date.now() - started) / 1000)}s`,
);
