// Server-only: Live TV channels (BUILD_PLAN Phase 6b). Only approved channels from the
// broadcaster's own YouTube live stream or official HLS, and only those the daily health check
// (scripts/check-live.ts) found live and not blocked in Kenya.
import { cacheLife } from "next/cache";
import channelsFile from "../../data/live-channels.json";
import { libsqlDriver } from "./catalog-driver";
import type { LiveChannel, LiveRegion } from "./types";

export const LIVE_REGIONS: { id: LiveRegion; label: string }[] = [
  { id: "kenya", label: "Kenya" },
  { id: "africa", label: "Africa" },
  { id: "europe", label: "Europe" },
  { id: "china", label: "China" },
  { id: "usa", label: "USA" },
  { id: "new-york", label: "New York" },
  { id: "world", label: "World" },
];

/** What the browser needs to show and play a channel. */
export interface LiveCardData {
  id: string;
  name: string;
  country: string;
  region: LiveRegion;
  /** YouTube embed URL (without query) or the official HLS URL. */
  kind: "youtube" | "hls";
  src: string;
  /** 16:9 thumbnail (YouTube live frame) or null (logo tile). */
  thumbUrl: string | null;
  logoUrl: string | null;
  /**
   * Set when the live stream can't be embedded (Sporty TV): the card links to this YouTube
   * page ("Watch on YouTube") instead of playing in-site.
   */
  watchUrl: string | null;
}

const channels = (channelsFile as unknown as { channels: LiveChannel[] }).channels;

function toCard(c: LiveChannel): LiveCardData {
  if (c.source === "official-hls") {
    return {
      id: c.id,
      name: c.name,
      country: c.country,
      region: c.region ?? "world",
      kind: "hls",
      src: c.url,
      thumbUrl: null,
      logoUrl: c.logoUrl,
      watchUrl: null,
    };
  }
  const vid = c.liveVideoId ?? c.videoId;
  return {
    id: c.id,
    name: c.name,
    country: c.country,
    region: c.region ?? "world",
    kind: "youtube",
    src: vid
      ? `https://www.youtube-nocookie.com/embed/${vid}`
      : `https://www.youtube-nocookie.com/embed/live_stream?channel=${c.channelId}`,
    thumbUrl: vid ? `https://i.ytimg.com/vi/${vid}/hqdefault_live.jpg` : null,
    logoUrl: c.logoUrl,
    watchUrl:
      c.watchOnYoutubeFallback && c.embeddable === false
        ? vid
          ? `https://www.youtube.com/watch?v=${vid}`
          : `https://www.youtube.com/channel/${c.channelId}/live`
        : null,
  };
}

interface LiveOverride {
  isOnline: boolean;
  blockedInKE: boolean;
  embeddable: boolean;
  liveVideoId: string | null;
  checkedAt: string;
}

/**
 * Stage B: the 6-hourly Actions job writes the live `live_status` table in its own small Turso
 * database; the site reads it (cached 5 minutes) instead of the status baked into
 * live-channels.json. Any problem (not configured, unreachable, empty) falls back to the file.
 */
async function liveOverrides(): Promise<Record<string, LiveOverride>> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  let out: Record<string, LiveOverride> = {};
  const explicit = process.env.TURSO_LIVE_DATABASE_URL;
  const catalogUrl = process.env.TURSO_DATABASE_URL ?? "";
  const url =
    explicit ??
    (catalogUrl.startsWith("libsql://")
      ? catalogUrl.replace("//okeyoflix-catalog-", "//okeyoflix-live-")
      : "");
  if (!url || url === catalogUrl) return out;
  try {
    const rows = await libsqlDriver(
      url,
      process.env.TURSO_LIVE_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN || undefined,
    ).all("SELECT * FROM live_status", []);
    for (const r of rows) {
      out[String(r.channel_id)] = {
        isOnline: Number(r.is_online) === 1,
        blockedInKE: Number(r.blocked_in_ke) === 1,
        embeddable: r.embeddable === undefined || Number(r.embeddable) === 1,
        liveVideoId: r.live_video_id ? String(r.live_video_id) : null,
        checkedAt: String(r.checked_at),
      };
    }
  } catch {
    out = {};
  }
  return out;
}

/** For /status: when the live job last wrote, and how many channels are live now. */
export async function liveJobStatus(): Promise<{
  checkedAt: string | null;
  fromJob: boolean;
  approved: number;
  visible: number;
}> {
  const o = await liveOverrides();
  const times = Object.values(o).map((s) => s.checkedAt).sort();
  const fileAt = (channelsFile as unknown as { checkedAt?: string }).checkedAt ?? null;
  return {
    checkedAt: times.length ? times[times.length - 1] : fileAt,
    fromJob: times.length > 0,
    approved: channels.filter((c) => c.approved).length,
    visible: (await liveChannels()).length,
  };
}

/** The file's channels with the newer of (file, live_status) status applied. */
async function currentChannels(): Promise<LiveChannel[]> {
  const o = await liveOverrides();
  if (Object.keys(o).length === 0) return channels;
  return channels.map((c) => {
    const s = o[c.id];
    if (!s || (c.lastCheckedAt && Date.parse(s.checkedAt) <= Date.parse(c.lastCheckedAt))) return c;
    const next = {
      ...c,
      isOnline: s.isOnline,
      blockedInKE: s.blockedInKE,
      embeddable: s.embeddable,
      lastCheckedAt: s.checkedAt,
    };
    if (next.source === "youtube-live" && s.liveVideoId) next.liveVideoId = s.liveVideoId;
    return next;
  });
}

/** Visible channels: approved, online at the last check, not blocked in Kenya. */
export async function liveChannels(): Promise<LiveCardData[]> {
  return (
    (await currentChannels())
      .filter((c) => c.approved && c.isOnline === true && !c.blockedInKE)
      .map((c, i) => ({ c, i }))
      // Plan order within a row: news first, then sports news, documentary/science,
      // entertainment; file order otherwise (stable).
      .sort((a, b) => PRIORITY[a.c.category] - PRIORITY[b.c.category] || a.i - b.i)
      .map(({ c }) => toCard(c))
  );
}

const PRIORITY: Record<LiveChannel["category"], number> = {
  news: 0,
  "kenya-africa": 0,
  sports: 1,
  "documentary-science": 2,
  entertainment: 3,
};

/** Visible channels grouped into regional rows (Kenya first), empty regions dropped. */
export async function liveRows(): Promise<
  { id: LiveRegion; label: string; channels: LiveCardData[] }[]
> {
  const all = await liveChannels();
  return LIVE_REGIONS.map((r) => ({ ...r, channels: all.filter((c) => c.region === r.id) })).filter(
    (r) => r.channels.length > 0,
  );
}

/** "KE" → 🇰🇪 */
export function flag(country: string): string {
  return /^[A-Z]{2}$/.test(country)
    ? String.fromCodePoint(...[...country].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65))
    : "";
}
