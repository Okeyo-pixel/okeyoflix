// Phase 6b expansion: find candidate official 24/7 live channels per region (≥ 10 each).
//
// Read-only research: writes a report to the path given with --out, never touches
// data/live-channels.json (approval is applied separately, after review).
//
// Quota: search.list (100 units) once per query with eventType=live, then videos.list and
// channels.list in batches of 50 ids (1 unit each). ~16 queries ≈ 1,650 units.
//
//   node --env-file-if-exists=.env.local scripts/discover-live.ts --out <file.json>
import fs from "node:fs";
import { counters, fetchJson, parseArgs } from "./lib/util.ts";

const args = parseArgs(process.argv.slice(2));
const out = String(args.out ?? "");
if (!out) throw new Error("--out <file.json> is required");
const key = process.env.YOUTUBE_API_KEY;
if (!key) throw new Error("YOUTUBE_API_KEY is not set");

const yt = <T>(path: string, params: Record<string, string>, units: number): Promise<T> => {
  const u = new URL(`https://www.googleapis.com/youtube/v3/${path}`);
  for (const [k, v] of Object.entries({ ...params, key: key! })) u.searchParams.set(k, v);
  counters.youtubeUnits += units;
  return fetchJson<T>(u);
};

/** Topic queries per target region (plan Phase 6b table). */
const QUERIES = [
  "Kenya news live",
  "Kenya TV live",
  "Africa news live",
  "Nigeria news live",
  "South Africa news live",
  "Ghana Uganda Tanzania news live",
  "CGTN live",
  "China English news live",
  "New York news live",
  "US news live 24/7",
  "business news live",
  "Europe news English live",
  "world news live English",
  "India Asia news English live",
  "Australia news live",
  "space science live",
];

interface SearchRes {
  items: { id: { videoId: string }; snippet: { channelId: string; channelTitle: string } }[];
}
interface VideosRes {
  items: {
    id: string;
    snippet: {
      title: string;
      channelId: string;
      channelTitle: string;
      liveBroadcastContent: string;
    };
    status: { embeddable: boolean; privacyStatus: string };
    contentDetails: { regionRestriction?: { blocked?: string[]; allowed?: string[] } };
    liveStreamingDetails?: { concurrentViewers?: string; actualStartTime?: string };
  }[];
}
interface ChannelsRes {
  items: {
    id: string;
    snippet: { title: string; customUrl?: string; country?: string; description: string };
    statistics: { subscriberCount?: string; videoCount?: string };
  }[];
}

const found = new Map<string, { query: string; channelId: string }>();
for (const q of QUERIES) {
  const r = await yt<SearchRes>(
    "search",
    { part: "snippet", q, eventType: "live", type: "video", maxResults: "50", regionCode: "KE" },
    100,
  );
  for (const it of r.items)
    if (!found.has(it.id.videoId))
      found.set(it.id.videoId, { query: q, channelId: it.snippet.channelId });
  console.log(`${q}: ${r.items.length} live videos`);
}

const ids = [...found.keys()];
const videos: VideosRes["items"] = [];
for (let i = 0; i < ids.length; i += 50) {
  const r = await yt<VideosRes>(
    "videos",
    {
      part: "snippet,status,contentDetails,liveStreamingDetails",
      id: ids.slice(i, i + 50).join(","),
    },
    1,
  );
  videos.push(...r.items);
}
const chIds = [...new Set(videos.map((v) => v.snippet.channelId))];
const channels = new Map<string, ChannelsRes["items"][number]>();
for (let i = 0; i < chIds.length; i += 50) {
  const r = await yt<ChannelsRes>(
    "channels",
    { part: "snippet,statistics", id: chIds.slice(i, i + 50).join(",") },
    1,
  );
  for (const c of r.items) channels.set(c.id, c);
}

const blockedInKE = (v: VideosRes["items"][number]) => {
  const rr = v.contentDetails.regionRestriction;
  return !!(rr?.blocked?.includes("KE") || (rr?.allowed && !rr.allowed.includes("KE")));
};
const report = chIds
  .map((cid) => {
    const c = channels.get(cid);
    const vs = videos.filter((v) => v.snippet.channelId === cid);
    return {
      channelId: cid,
      title: c?.snippet.title,
      handle: c?.snippet.customUrl,
      country: c?.snippet.country,
      subscribers: Number(c?.statistics.subscriberCount ?? 0),
      description: c?.snippet.description.slice(0, 160),
      queries: [...new Set(vs.map((v) => found.get(v.id)!.query))],
      live: vs.map((v) => ({
        videoId: v.id,
        title: v.snippet.title,
        embeddable: v.status.embeddable,
        blockedInKE: blockedInKE(v),
        viewers: Number(v.liveStreamingDetails?.concurrentViewers ?? 0),
        since: v.liveStreamingDetails?.actualStartTime,
      })),
    };
  })
  .sort((a, b) => b.subscribers - a.subscribers);

const tmp = `${out}.tmp`;
fs.writeFileSync(tmp, JSON.stringify(report, null, 1));
fs.renameSync(tmp, out);
console.log(
  `${report.length} channels, ${videos.length} live videos, ~${counters.youtubeUnits} YouTube units → ${out}`,
);
