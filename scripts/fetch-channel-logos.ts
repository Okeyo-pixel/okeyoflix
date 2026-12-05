// Official channel logos for card artwork (BUILD_PLAN parallel backlog 0): each approved
// YouTube source channel's own profile image (channels.list, 1 unit per 50 channels), saved
// at 240×240 to public/channel-logos/<channelId>.jpg. Used by the export for designed
// fallback cards (channel logo + clean title) and, for league channels, the sports corner
// badge. Served from this site: no new image domain.
//
//   node --env-file-if-exists=.env.local scripts/fetch-channel-logos.ts
import fs from "node:fs";
import { counters, fetchJson } from "./lib/util.ts";

const SOURCES = "data/youtube-sources.json";
const DIR = "public/channel-logos";
/** Generic client name only (no personal or project details in outgoing requests). */
const UA = "channel-logos/1.0";

const key = process.env.YOUTUBE_API_KEY;
if (!key) throw new Error("YOUTUBE_API_KEY is not set");

interface Source {
  name: string;
  channelId: string;
  approved: boolean;
}
interface ChannelItem {
  id: string;
  snippet: { thumbnails: Record<string, { url: string }> };
}

const channels = (
  JSON.parse(fs.readFileSync(SOURCES, "utf8")) as { channels: Source[] }
).channels.filter((c) => c.approved && c.channelId);
fs.mkdirSync(DIR, { recursive: true });

const thumbs = new Map<string, string>();
for (let i = 0; i < channels.length; i += 50) {
  const u = new URL("https://www.googleapis.com/youtube/v3/channels");
  u.searchParams.set("part", "snippet");
  u.searchParams.set(
    "id",
    channels
      .slice(i, i + 50)
      .map((c) => c.channelId)
      .join(","),
  );
  u.searchParams.set("maxResults", "50");
  u.searchParams.set("key", key);
  counters.youtubeUnits += 1;
  const r = await fetchJson<{ items?: ChannelItem[] }>(u);
  for (const it of r.items ?? []) {
    const t = it.snippet.thumbnails;
    const best = t.medium ?? t.high ?? t.default; // 240×240: plenty for a 40–64 px logo
    if (best) thumbs.set(it.id, best.url);
  }
}

let saved = 0;
const missing: string[] = [];
for (const c of channels) {
  const url = thumbs.get(c.channelId);
  const res = url ? await fetch(url, { headers: { "User-Agent": UA } }) : null;
  if (!res?.ok) {
    missing.push(c.name);
    continue;
  }
  fs.writeFileSync(`${DIR}/${c.channelId}.jpg`, Buffer.from(await res.arrayBuffer()));
  saved++;
}
console.log(
  `channel logos: ${saved} saved, ${missing.length} missing${missing.length ? ` (${missing.join(", ")})` : ""}; ~${counters.youtubeUnits} YouTube units`,
);
