// Favourite YouTube channels (BUILD_PLAN Phase 10): data/channels.json -> data/youtube-sources.json.
// Adding a channel is a one-line edit in channels.json; this script resolves its handle to the
// channel id (channels.list forHandle, 1 unit), checks the id against the API and adds the
// channel to youtube-sources.json, which the normal ingest (uploads playlist) then reads.
// A channel that already exists in youtube-sources.json (e.g. Premier League) is left as is.
//
//   node --env-file-if-exists=.env.local scripts/sync-channels.ts [--report]
// --report (after an ingest): per favourite channel, how many videos are kept and which are
//   hidden by the legal gate (keepOnly / hide), written to data/channels-report.json.
import fs from "node:fs";
import Database from "better-sqlite3";
import type { YouTubeChannelSource } from "../src/lib/types.ts";
import { fetchJson, parseArgs } from "./lib/util.ts";

const FAV = "data/channels.json";
const SRC = "data/youtube-sources.json";

interface Fav {
  name: string;
  handle?: string;
  channelId?: string;
  section: "docs" | "sports";
  profiles: string[];
  live?: boolean;
  league?: string;
  minMinutes?: number;
  keepOnly?: string;
  hide?: string;
  note?: string;
}
const favFile = JSON.parse(fs.readFileSync(FAV, "utf8")) as { _comment?: string; channels: Fav[] };
const srcFile = JSON.parse(fs.readFileSync(SRC, "utf8")) as { channels: YouTubeChannelSource[] };
const args = parseArgs(process.argv.slice(2));

if (args.report === true) {
  const db = new Database("data/catalog.sqlite", { readonly: true });
  const q = db.prepare(
    "SELECT title, duration_s, embeddable, keep FROM yt_videos WHERE channel_id = ? ORDER BY published_at DESC",
  );
  const report: Record<string, unknown> = {};
  for (const f of favFile.channels) {
    if (!f.channelId) continue;
    const keepOnly = f.keepOnly ? new RegExp(f.keepOnly, "i") : null;
    const hide = f.hide ? new RegExp(f.hide, "i") : null;
    const min = (f.minMinutes ?? (f.section === "sports" ? 2 : 20)) * 60;
    let kept = 0;
    let notEmbeddable = 0;
    const hidden: string[] = [];
    for (const v of q.all(f.channelId) as { title: string; duration_s: number; embeddable: number; keep: number }[]) {
      if (v.keep) kept++;
      else if (!v.embeddable) notEmbeddable++;
      else if (v.duration_s >= min && ((keepOnly && !keepOnly.test(v.title)) || hide?.test(v.title)))
        hidden.push(v.title);
    }
    report[f.name] = {
      kept,
      hiddenByLegalGate: hidden.length,
      notEmbeddable,
      hiddenSamples: hidden.slice(0, 15),
    };
    console.log(`${f.name}: ${kept} kept, ${hidden.length} hidden by the legal gate, ${notEmbeddable} not embeddable`);
  }
  fs.writeFileSync("data/channels-report.json", `${JSON.stringify(report, null, 2)}\n`);
  process.exit(0);
}

const key = process.env.YOUTUBE_API_KEY;
if (!key) throw new Error("YOUTUBE_API_KEY is not set");
interface ChannelsResponse {
  items?: { id: string; snippet: { title: string } }[];
}
const yt = (params: Record<string, string>) => {
  const u = new URL("https://www.googleapis.com/youtube/v3/channels");
  for (const [k, v] of Object.entries({ part: "snippet", ...params, key: key! })) u.searchParams.set(k, v);
  return fetchJson<ChannelsResponse>(u);
};

let favChanged = false;
let srcChanged = false;
for (const f of favFile.channels) {
  if (!f.channelId) {
    if (!f.handle) {
      console.log(`  ${f.name}: needs a "handle" (the @name from its YouTube URL); skipped`);
      continue;
    }
    const r = await yt({ forHandle: f.handle });
    if (!r.items?.[0]) {
      console.log(`  ${f.name}: handle @${f.handle} not found; skipped`);
      continue;
    }
    f.channelId = r.items[0].id;
    favChanged = true;
    console.log(`  ${f.name}: resolved @${f.handle} -> ${f.channelId} (${r.items[0].snippet.title})`);
  }
  if (srcFile.channels.some((c) => c.channelId === f.channelId)) continue;
  srcFile.channels.push({
    name: f.name,
    handle: f.handle ?? "",
    channelId: f.channelId,
    group: f.section === "sports" ? "sports" : "documentary",
    ...(f.section === "sports" ? { sport: "football" as const, league: f.league ?? f.name } : {}),
    approved: true,
    approvedBy: "Maurice (2026-12-10, favourite channels)",
    note: f.note ?? "Favourite channel",
    ...(f.minMinutes ? { minMinutes: f.minMinutes } : {}),
    ...(f.keepOnly ? { keepOnly: f.keepOnly } : {}),
    ...(f.hide ? { hide: f.hide } : {}),
  });
  srcChanged = true;
  console.log(`  ${f.name}: added to ${SRC}`);
}
if (favChanged) fs.writeFileSync(FAV, `${JSON.stringify(favFile, null, 2)}\n`);
if (srcChanged) fs.writeFileSync(SRC, `${JSON.stringify(srcFile, null, 2)}\n`);
console.log(srcChanged || favChanged ? "channels synced" : "channels already in sync");
