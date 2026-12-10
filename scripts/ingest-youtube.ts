import fs from "node:fs";
import type { YouTubeChannelSource } from "../src/lib/types.ts";
import { YOUTUBE_CONFIG } from "../src/config/ingest.ts";
import type { Db } from "./lib/db.ts";
import { counters, fetchJson, parseIsoDuration } from "./lib/util.ts";

const API = "https://www.googleapis.com/youtube/v3";

interface PlaylistPage {
  items: { contentDetails: { videoId: string } }[];
  nextPageToken?: string;
}
interface VideoListResponse {
  items: {
    id: string;
    snippet: {
      title: string;
      description: string;
      publishedAt: string;
      channelId: string;
      thumbnails: Record<string, { url: string }>;
      liveBroadcastContent?: "live" | "upcoming" | "none";
    };
    contentDetails: {
      duration: string;
      definition: string;
      regionRestriction?: { allowed?: string[]; blocked?: string[] };
    };
    status: { embeddable: boolean; privacyStatus: string };
    statistics?: { viewCount?: string };
  }[];
}

function yt<T>(path: string, params: Record<string, string>): Promise<T> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) throw new Error("YOUTUBE_API_KEY is not set");
  const u = new URL(`${API}/${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  u.searchParams.set("key", key);
  counters.youtubeUnits++; // playlistItems.list and videos.list cost 1 unit per call
  return fetchJson<T>(u);
}

export function loadApprovedChannels(path = "data/youtube-sources.json"): YouTubeChannelSource[] {
  const doc = JSON.parse(fs.readFileSync(path, "utf8")) as { channels: YouTubeChannelSource[] };
  return doc.channels.filter((c) => c.approved);
}

export interface YoutubeOptions {
  channels: YouTubeChannelSource[];
  /** Newest uploads read per channel (first run); later runs stop at the cached newest id. */
  maxPerChannel: number;
  /** Stop when this many units have been spent in this run. */
  quotaBudget: number;
}

/** Reads new uploads for each channel into the yt_videos cache. Incremental and resumable. */
export async function ingestYoutube(db: Db, opts: YoutubeOptions): Promise<void> {
  const getCursor = db.prepare(
    "SELECT newest_video_id, scanned FROM yt_cursor WHERE channel_id = ?",
  );
  const setCursor = db.prepare(
    `INSERT INTO yt_cursor (channel_id, newest_video_id, scanned, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(channel_id) DO UPDATE SET newest_video_id=excluded.newest_video_id,
       scanned=excluded.scanned, updated_at=excluded.updated_at`,
  );
  const insert = db.prepare(
    `INSERT OR REPLACE INTO yt_videos
     (video_id, channel_id, title, description, published_at, duration_s, definition, embeddable, view_count, thumb, keep)
     VALUES (@video_id, @channel_id, @title, @description, @published_at, @duration_s, @definition, @embeddable, @view_count, @thumb, @keep)`,
  );
  const startUnits = counters.youtubeUnits;
  const blockedInKenya = (r?: { allowed?: string[]; blocked?: string[] }): boolean =>
    !!r && (r.allowed ? !r.allowed.includes("KE") : !!r.blocked?.includes("KE"));

  for (const ch of opts.channels) {
    // Sports (Phase 6c): exempt from the 20-minute minimum (>= 2 min, no shorts), and videos
    // blocked in Kenya or still live / upcoming are skipped.
    const sports = ch.group === "sports";
    const minSeconds =
      (ch.minMinutes ??
        (sports ? YOUTUBE_CONFIG.minSportsMinutes : YOUTUBE_CONFIG.minVideoMinutes)) * 60;
    // Legal gate for favourite channels that may carry other people's footage (channels.json).
    const keepOnly = ch.keepOnly ? new RegExp(ch.keepOnly, "i") : null;
    const hide = ch.hide ? new RegExp(ch.hide, "i") : null;
    const ownContent = (title: string): boolean =>
      (!keepOnly || keepOnly.test(title)) && !(hide && hide.test(title));
    if (counters.youtubeUnits - startUnits >= opts.quotaBudget) {
      console.log(`  quota budget reached; ${ch.name} and later channels resume next run`);
      break;
    }
    const cursor = getCursor.get(ch.channelId) as
      { newest_video_id: string | null; scanned: number } | undefined;
    const known = cursor?.newest_video_id ?? null;
    const uploads = "UU" + ch.channelId.slice(2);
    const ids: string[] = [];
    let token: string | undefined;
    let hitKnown = false;
    while (ids.length < opts.maxPerChannel && !hitKnown) {
      const page = await yt<PlaylistPage>("playlistItems", {
        part: "contentDetails",
        playlistId: uploads,
        maxResults: "50",
        ...(token ? { pageToken: token } : {}),
      });
      for (const it of page.items) {
        if (it.contentDetails.videoId === known) {
          hitKnown = true;
          break;
        }
        ids.push(it.contentDetails.videoId);
        if (ids.length >= opts.maxPerChannel) break;
      }
      token = page.nextPageToken;
      if (!token) break;
    }

    let kept = 0;
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50);
      const res = await yt<VideoListResponse>("videos", {
        part: "snippet,contentDetails,status,statistics",
        id: chunk.join(","),
      });
      db.transaction(() => {
        for (const v of res.items) {
          const secs = parseIsoDuration(v.contentDetails.duration);
          const sportsOk =
            !sports ||
            (!blockedInKenya(v.contentDetails.regionRestriction) &&
              (v.snippet.liveBroadcastContent ?? "none") === "none");
          const keep =
            secs >= minSeconds &&
            sportsOk &&
            ownContent(v.snippet.title) &&
            (!YOUTUBE_CONFIG.requireEmbeddable || v.status.embeddable) &&
            v.status.privacyStatus === "public"
              ? 1
              : 0;
          kept += keep;
          const th = v.snippet.thumbnails;
          insert.run({
            video_id: v.id,
            channel_id: ch.channelId,
            title: v.snippet.title,
            description: v.snippet.description.slice(0, 1500),
            published_at: v.snippet.publishedAt,
            duration_s: secs,
            definition: v.contentDetails.definition,
            embeddable: v.status.embeddable ? 1 : 0,
            view_count: Number(v.statistics?.viewCount ?? 0),
            thumb: (th.maxres ?? th.high ?? th.medium ?? th.default)?.url ?? "",
            keep,
          });
        }
      })();
    }
    if (ids.length > 0) {
      setCursor.run(
        ch.channelId,
        ids[0],
        (cursor?.scanned ?? 0) + ids.length,
        new Date().toISOString(),
      );
    }
    console.log(
      `  ${ch.name}: ${ids.length} new uploads read, ${kept} kept (>=${minSeconds / 60} min, embeddable${sports ? ", not blocked in KE" : ""})`,
    );
  }
}
