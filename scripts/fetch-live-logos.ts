// Official logos for Live TV cards (BUILD_PLAN Phase 6b): each approved YouTube channel's own
// channel image (channels.list, 1 unit per 50 channels), saved to public/live-logos/<id>.jpg
// and referenced from data/live-channels.json (logoUrl). Served from this site, so no extra
// image domain is needed. Channels without a YouTube channel keep a name tile.
//
//   node --env-file-if-exists=.env.local scripts/fetch-live-logos.ts
import fs from "node:fs";
import type { LiveChannel } from "../src/lib/types.ts";
import { counters, fetchJson } from "./lib/util.ts";

const FILE = "data/live-channels.json";
const DIR = "public/live-logos";
/** Generic client name only (no personal or project details in outgoing requests). */
const UA = "live-logos/1.0";

const key = process.env.YOUTUBE_API_KEY;
if (!key) throw new Error("YOUTUBE_API_KEY is not set");

interface FileShape {
  channels: LiveChannel[];
  [k: string]: unknown;
}
interface ChannelItem {
  id: string;
  snippet: { thumbnails: Record<string, { url: string; width?: number }> };
}

const file = JSON.parse(fs.readFileSync(FILE, "utf8")) as FileShape;
const withChannel = file.channels.filter((c) => c.approved && c.channelId);
fs.mkdirSync(DIR, { recursive: true });

const thumbs = new Map<string, string>();
for (let i = 0; i < withChannel.length; i += 50) {
  const ids = withChannel.slice(i, i + 50).map((c) => c.channelId!);
  const u = new URL("https://www.googleapis.com/youtube/v3/channels");
  u.searchParams.set("part", "snippet");
  u.searchParams.set("id", ids.join(","));
  u.searchParams.set("maxResults", "50");
  u.searchParams.set("key", key);
  counters.youtubeUnits += 1;
  const r = await fetchJson<{ items?: ChannelItem[] }>(u);
  for (const it of r.items ?? []) {
    const t = it.snippet.thumbnails;
    const best = t.high ?? t.medium ?? t.default;
    if (best) thumbs.set(it.id, best.url);
  }
}

let saved = 0;
const missing: string[] = [];
for (const c of withChannel) {
  const url = thumbs.get(c.channelId!);
  if (!url) {
    missing.push(c.name);
    continue;
  }
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) {
    missing.push(`${c.name} (HTTP ${res.status})`);
    continue;
  }
  const out = `${DIR}/${c.id}.jpg`;
  fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  c.logoUrl = `/live-logos/${c.id}.jpg`;
  saved++;
}

// Atomic swap: write a temp file, then rename over the original.
fs.writeFileSync(`${FILE}.tmp`, `${JSON.stringify(file, null, 2)}\n`);
fs.renameSync(`${FILE}.tmp`, FILE);
console.log(
  `logos: ${saved} saved, ${missing.length} missing${missing.length ? ` (${missing.join(", ")})` : ""}; ~${counters.youtubeUnits} YouTube units`,
);
