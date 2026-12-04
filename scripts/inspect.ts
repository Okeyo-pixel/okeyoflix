// Ad-hoc inspection of the catalog DB: node scripts/inspect.ts <titleId> [dbPath]
import fs from "node:fs";
import { openDb } from "./lib/db.ts";

const db = openDb(process.argv[3] ?? "data/catalog.sqlite");
const id = process.argv[2];
if (id) {
  const row = db.prepare("SELECT data FROM titles WHERE id = ?").get(id) as
    { data: string } | undefined;
  const t = row ? JSON.parse(row.data) : null;
  console.log(
    t
      ? { title: t.title, year: t.year, runtime: t.runtimeMinutes, sources: t.sources }
      : "not found",
  );
  const raw = db
    .prepare("SELECT data FROM tmdb_raw WHERE kind='movie' AND id = ?")
    .get(Number(id.split("-").pop())) as { data: string } | undefined;
  if (raw) console.log("tmdb runtime:", JSON.parse(raw.data).runtime);
}
// Random sample of playable YouTube titles per channel group, to eyeball content quality.
const sources = JSON.parse(fs.readFileSync("data/youtube-sources.json", "utf8")).channels as {
  channelId: string;
  group: string;
  name: string;
}[];
const byId = new Map(sources.map((c) => [c.channelId, c]));
const rows = db
  .prepare("SELECT data FROM titles WHERE source = 'youtube' ORDER BY RANDOM() LIMIT 4000")
  .all() as { data: string }[];
const perGroup: Record<string, string[]> = {};
for (const r of rows) {
  const t = JSON.parse(r.data);
  const ch = byId.get(t.primarySource.channelId);
  const g = ch?.group ?? "?";
  perGroup[g] ??= [];
  if (perGroup[g].length < 6)
    perGroup[g].push(`${t.title.slice(0, 60)} (${t.runtimeMinutes}m, ${ch?.name})`);
}
for (const [g, list] of Object.entries(perGroup)) console.log(`\n[${g}]\n  ` + list.join("\n  "));
console.log(
  "\nDB size MB:",
  (fs.statSync(process.argv[3] ?? "data/catalog.sqlite").size / 1e6).toFixed(1),
);
