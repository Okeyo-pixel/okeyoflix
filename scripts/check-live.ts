// Phase 6b DRAFT: daily health check for approved Live TV channels (data/live-channels.json).
//
// Quota-safe (NEXT_STEPS §9.1, BUILD_PLAN Phase 6b):
//   - ONE videos.list call per 50 stored live ids (1 unit each): liveBroadcastContent and
//     contentDetails.regionRestriction (blocked in Kenya?).
//   - search.list (100 units) only for a channel whose stored id has ended or is missing, at
//     most once a week per channel, and at most --max-searches per run (default 5).
//   - official HLS channels: fetch the manifest (no quota).
// Writes nothing unless --write is given (prints what would change).
//
// --turso (Stage B, the 6-hourly Actions job): the previous live ids and search times are read
// from the Turso `live_status` table and the results are written back to it; the JSON files are
// never touched, and nothing is written without it either (dry run unless --write).
//
//   node --env-file-if-exists=.env.local scripts/check-live.ts [--write] [--turso] [--max-searches 5]
import fs from "node:fs";
import type { LiveChannel } from "../src/lib/types.ts";
import { ensureLiveTable, liveClient, readLiveStatus, writeLiveStatus } from "./lib/live-db.ts";
import { counters, fetchJson, parseArgs } from "./lib/util.ts";

const FILE = "data/live-channels.json";
/** Last search per channel id (kept out of live-channels.json, which Maurice reviews). */
const STATE_FILE = "data/live-check-state.json";
const WEEK_MS = 7 * 24 * 3600 * 1000;
const REGION = "KE";

const args = parseArgs(process.argv.slice(2));
const write = args.write === true;
const useTurso = args.turso === true;
const maxSearches = Number(args["max-searches"] ?? 5);
const key = process.env.YOUTUBE_API_KEY;
if (!key) throw new Error("YOUTUBE_API_KEY is not set");

interface FileShape {
  channels: LiveChannel[];
  [k: string]: unknown;
}
const file = JSON.parse(fs.readFileSync(FILE, "utf8")) as FileShape;
const state = (
  fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) : {}
) as Record<string, { lastSearchAt: string }>;

const liveDb = useTurso ? liveClient() : null;
if (liveDb) {
  // Newest known state comes from Turso, not from the (older) file in the checkout.
  await ensureLiveTable(liveDb);
  const prior = new Map((await readLiveStatus(liveDb)).map((r) => [r.channel_id, r]));
  for (const c of file.channels) {
    const r = prior.get(c.id);
    if (!r) continue;
    if (c.source === "youtube-live") {
      if (r.live_video_id) c.liveVideoId = r.live_video_id;
      if (r.last_search_at) state[c.channelId] = { lastSearchAt: r.last_search_at };
    }
  }
}

const yt = <T>(path: string, params: Record<string, string>, units: number): Promise<T> => {
  const u = new URL(`https://www.googleapis.com/youtube/v3/${path}`);
  for (const [k, v] of Object.entries({ ...params, key: key! })) u.searchParams.set(k, v);
  counters.youtubeUnits += units;
  return fetchJson<T>(u);
};

interface VideoItem {
  id: string;
  snippet: { liveBroadcastContent: "live" | "upcoming" | "none"; channelId: string };
  contentDetails?: { regionRestriction?: { allowed?: string[]; blocked?: string[] } };
  status?: { embeddable?: boolean };
}

function blockedIn(v: VideoItem, region: string): boolean {
  const r = v.contentDetails?.regionRestriction;
  if (!r) return false;
  if (r.allowed) return !r.allowed.includes(region);
  return !!r.blocked?.includes(region);
}

const now = new Date().toISOString();
const approved = file.channels.filter((c) => c.approved);
const changes: string[] = [];
const note = (c: LiveChannel, msg: string) => changes.push(`${c.name}: ${msg}`);

// 1. Stored live ids: one videos.list per 50 (1 unit each).
const yts = approved.filter((c): c is Extract<LiveChannel, { source: "youtube-live" }> => {
  return c.source === "youtube-live";
});
const ids = yts.map((c) => c.liveVideoId).filter((x): x is string => !!x);
const videos = new Map<string, VideoItem>();
for (let i = 0; i < ids.length; i += 50) {
  const r = await yt<{ items: VideoItem[] }>(
    "videos",
    { part: "snippet,contentDetails,status", id: ids.slice(i, i + 50).join(",") },
    1,
  );
  for (const v of r.items) videos.set(v.id, v);
}

// 2. Re-discover ended / missing ids (search, 100 units), weekly at most, capped per run.
let searches = 0;
for (const c of yts) {
  const v = c.liveVideoId ? videos.get(c.liveVideoId) : undefined;
  const live = v?.snippet.liveBroadcastContent === "live";
  if (!live) {
    const last = state[c.channelId]?.lastSearchAt;
    const due = !last || Date.now() - Date.parse(last) > WEEK_MS;
    if (due && searches < maxSearches) {
      searches++;
      state[c.channelId] = { lastSearchAt: now };
      const r = await yt<{ items: { id: { videoId: string } }[] }>(
        "search",
        { part: "id", channelId: c.channelId, eventType: "live", type: "video", maxResults: "1" },
        100,
      );
      const found = r.items[0]?.id.videoId ?? null;
      if (found) {
        const d = await yt<{ items: VideoItem[] }>(
          "videos",
          { part: "snippet,contentDetails,status", id: found },
          1,
        );
        if (d.items[0]) videos.set(found, d.items[0]);
        if (found !== c.liveVideoId) note(c, `new live id ${found} (was ${c.liveVideoId})`);
        c.liveVideoId = found;
      }
    }
  }
  const cur = c.liveVideoId ? videos.get(c.liveVideoId) : undefined;
  const embeddable = cur?.status?.embeddable !== false;
  // Fallback channels (Sporty TV) stay listed while live even when the stream can't be
  // embedded: the site then links to YouTube instead of showing a broken player.
  const online =
    cur?.snippet.liveBroadcastContent === "live" && (embeddable || !!c.watchOnYoutubeFallback);
  if (c.watchOnYoutubeFallback) c.embeddable = embeddable;
  const blocked = cur ? blockedIn(cur, REGION) : false;
  if (online !== c.isOnline) note(c, online ? "now ONLINE" : "now offline");
  if (blocked !== (c.blockedInKE ?? false)) note(c, blocked ? "BLOCKED in Kenya" : "unblocked");
  c.isOnline = online;
  c.blockedInKE = blocked;
  c.lastCheckedAt = now;
}

// 3. Official HLS: the manifest must load and look like HLS.
for (const c of approved) {
  if (c.source !== "official-hls") continue;
  let online = false;
  try {
    const res = await fetch(c.url, { signal: AbortSignal.timeout(10_000) });
    online = res.ok && (await res.text()).trimStart().startsWith("#EXTM3U");
  } catch {
    online = false;
  }
  if (online !== c.isOnline) note(c, online ? "now ONLINE" : "now offline");
  c.isOnline = online;
  c.lastCheckedAt = now;
}

const shown = approved.filter((c) => c.isOnline && !c.blockedInKE).length;
console.log(changes.length ? changes.map((x) => `  ${x}`).join("\n") : "  no changes");
console.log(
  `checked ${approved.length} approved channels: ${shown} visible, ${searches} searches, ~${counters.youtubeUnits} YouTube units${write ? "" : " (dry run: nothing written; add --write)"}`,
);
if (write && liveDb) {
  await writeLiveStatus(
    liveDb,
    approved.map((c) => ({
      channel_id: c.id,
      is_online: c.isOnline ? 1 : 0,
      blocked_in_ke: c.blockedInKE ? 1 : 0,
      embeddable: c.embeddable === false ? 0 : 1,
      live_video_id: c.source === "youtube-live" ? (c.liveVideoId ?? null) : null,
      last_search_at: c.source === "youtube-live" ? (state[c.channelId]?.lastSearchAt ?? null) : null,
      checked_at: now,
    })),
  );
  console.log(`wrote ${approved.length} rows to live_status`);
} else if (write) {
  file.checkedAt = now;
  fs.writeFileSync(FILE, `${JSON.stringify(file, null, 2)}\n`);
  fs.writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);
}
