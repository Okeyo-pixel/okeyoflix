// Server-only: Live TV channels (BUILD_PLAN Phase 6b). Only approved channels from the
// broadcaster's own YouTube live stream or official HLS, and only those the daily health check
// (scripts/check-live.ts) found live and not blocked in Kenya.
import channelsFile from "../../data/live-channels.json";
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
  };
}

/** Visible channels: approved, online at the last check, not blocked in Kenya. */
export function liveChannels(): LiveCardData[] {
  return (
    channels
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
export function liveRows(): { id: LiveRegion; label: string; channels: LiveCardData[] }[] {
  const all = liveChannels();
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
