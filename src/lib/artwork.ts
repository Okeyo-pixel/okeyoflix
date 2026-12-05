// Card artwork choice (BUILD_PLAN parallel backlog 0), computed once at export
// (scripts/export-catalog.ts → toCard), never per request.
//
//   poster     a TMDB poster (2:3)
//   landscape  TMDB backdrop or a 1280-wide YouTube maxresdefault (16:9)
//   designed   anything poorer (YouTube hq/sd thumbnails with built-in bars, small Archive
//              thumbnails, no art): a clean tile with the channel's official logo and title
import type { Title } from "./types";

export type ArtKind = "poster" | "landscape" | "designed";

export interface ArtChoice {
  art: ArtKind;
  /** The image for poster/landscape art; null for designed tiles. */
  artUrl: string | null;
  /** Designed tile: the uploading channel's official logo (local /channel-logos path). */
  logoUrl: string | null;
  /** Sports: the league's / promotion's official logo, shown as a corner badge. */
  badgeUrl: string | null;
  /** Designed tile without a logo: where the video comes from. */
  sourceLabel: string | null;
  /** Letterboxed art: fraction of the height to zoom away at the top and bottom (each). */
  artCrop?: number;
}

/** What the export knows about local logo files. */
export interface ArtContext {
  /** channelId → "/channel-logos/<id>.jpg" (only files that exist). */
  channelLogos: Map<string, string>;
  /** league name → its official channel's logo path. */
  leagueLogos: Map<string, string>;
  /** videoId → scan result (scripts/scan-thumbs.ts); empty when not scanned yet. */
  thumbScan?: Map<string, { top: number; bottom: number; dark: boolean }>;
}

const TMDB = /^https:\/\/image\.tmdb\.org\/t\/p\/(w\d+|original)\//;
const YT_MAXRES = /^https:\/\/i\.ytimg\.com\/vi\/[^/]+\/maxresdefault\.jpg/;

const SOURCE_LABEL: Record<string, string> = {
  archive: "Internet Archive",
  wikimedia: "Wikimedia Commons",
  nasa: "NASA",
  blender: "Blender Studio",
};

export function chooseArt(t: Title, ctx: ArtContext): ArtChoice {
  const ps = t.primarySource;
  const channelId = ps.type === "youtube" ? ps.channelId : null;
  const logoUrl = (channelId && ctx.channelLogos.get(channelId)) || null;
  const badgeUrl = (t.sport && t.league && ctx.leagueLogos.get(t.league)) || null;
  const base = { logoUrl, badgeUrl };

  // TMDB art always wins (the title is matched).
  if (t.posterUrl && TMDB.test(t.posterUrl))
    return { ...base, art: "poster", artUrl: t.posterUrl, sourceLabel: null };
  if (t.backdropUrl && TMDB.test(t.backdropUrl)) {
    return { ...base, art: "landscape", artUrl: t.backdropUrl, sourceLabel: null };
  }
  // YouTube: only the 1280-wide maxresdefault (no built-in letterbox bars).
  const yt = [t.posterUrl, t.backdropUrl].find((u) => u && YT_MAXRES.test(u));
  const scan = yt ? ctx.thumbScan?.get(yt.split("/")[4]) : undefined;
  if (yt && !scan?.dark) {
    const crop = scan && scan.top > 0 ? +Math.max(scan.top, scan.bottom).toFixed(3) : 0;
    return {
      ...base,
      art: "landscape",
      artUrl: yt,
      sourceLabel: null,
      ...(crop ? { artCrop: crop } : {}),
    };
  }

  const provider =
    ps.type === "direct" ? ps.provider : ps.type === "archive" ? "archive" : t.source;
  return {
    ...base,
    art: "designed",
    artUrl: null,
    sourceLabel: logoUrl ? null : (SOURCE_LABEL[provider] ?? null),
  };
}

// ------------------------------------------------------------------ raw file-name titles

/** "Make_A_Wish_1937", "s01e04_The-Dark-Room-720p", "MonsterpieceTheaterPresents01". */
export function looksLikeFileName(s: string): boolean {
  return (
    /_/.test(s) ||
    /\.(mp4|avi|mkv|ogv|mpe?g|webm|mov)$/i.test(s) ||
    (/^\S{12,}$/.test(s) && /[a-z][A-Z]/.test(s))
  );
}

const EXT = /\.(mp4|avi|mkv|ogv|mpe?g|webm|mov|mxf|wmv|m4v|flv)$/i;
const JUNK =
  /\b(?:\d{3,4}p|hd|sd|hires|dvd(?:rip)?|xvid|divx|x264|h264|web-?dl|bluray|updated|s\d{1,2}e\d{1,3}|dl \d+|v\d)\b/gi;
/** Collection tags some uploaders append ("_weirdnessBadMovie"). */
const TAGS = /\b(?:weirdness\s*bad\s*movie|weirdnessbadmovie)\b/gi;
/** Asset ids: "iss061m263081349", "jsc2022m000278", "art002m1500920859". */
const ASSET_ID = /\b[a-z]{2,4}\d{3,4}m\d{6,}\b/gi;

/**
 * A readable title from an Archive / Wikimedia file-name title, or null when nothing
 * readable is left (the export then keeps the item out of rows).
 */
export function cleanFileTitle(raw: string): string | null {
  // Underscores first: they are word characters, so \b would not see the tokens around them.
  let s = raw.replace(EXT, "").replace(/_+/g, " ");
  s = s.replace(ASSET_ID, " ").replace(TAGS, " ");
  s = s.replace(/[([](?:dvd|hd|sd|vhs)[)\]]/gi, " ");
  // camelCase runs: "WhileNewYorkSleeps" → "While New York Sleeps" ("SpaceX" stays whole)
  s = s.replace(/([a-z])([A-Z][a-z])/g, "$1 $2").replace(/(\p{L}{3,})(\d{1,3})\b/gu, "$1 $2");
  s = s.replace(/(\w)-(?=\w)/g, "$1 ");
  s = s.replace(JUNK, " ");
  // Pure-number tokens of 3+ digits are dates, times and upload ids ("2019 0928 1254378");
  // a lone release year is kept only inside the title, never at the end.
  s = s
    .split(/\s+/)
    .filter((w) => !/^\d{3,}$/.test(w) || /^(?:19|20)\d{2}$/.test(w))
    .join(" ");
  s = s.replace(/(?:\s+(?:19|20)\d{2})+$/, "");
  s = s.replace(/[\s\-–—:.]+$/, "").replace(/^[\s\-–—:.]+/, "");
  s = s.replace(/\s+/g, " ").trim();
  // Raw NASA TV recordings with no subject at all.
  if (/^shared ntv local$/i.test(s)) return null;
  const words = s.split(" ").filter(Boolean);
  // Readable: at least two real words (3+ letters with a vowel).
  const real = words
    .map((w) => w.replace(/[^\p{L}]/gu, ""))
    .filter((w) => w.length >= 3 && /[aeiouy]/i.test(w));
  if (real.length < 2 && !(real.length === 1 && words.length <= 2 && real[0].length >= 4))
    return null;
  // ALL CAPS or all lower case → Title Case.
  if (s === s.toUpperCase() || s === s.toLowerCase()) {
    s = s
      .toLowerCase()
      .replace(/(^|\s)(\p{L})/gu, (_, sp: string, c: string) => sp + c.toUpperCase());
  }
  return s;
}
