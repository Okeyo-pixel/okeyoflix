import type { ArtChoice } from "./artwork";
import type { QualityLabel, Title, TitleKind, WatchProvider } from "./types";

/** Small, serialisable view of a title for cards and rows (client props stay light). */
export interface CardTitle {
  id: string;
  slug: string;
  title: string;
  kind: TitleKind;
  year: number | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  runtimeMinutes: number | null;
  seasons: number | null;
  episodeCount: number;
  quality: QualityLabel | null;
  genres: string[];
  rating: number | null;
  playable: boolean;
  /** Catalog-only: first subscription/free provider in Kenya, else first any-kind provider. */
  providerName: string | null;
  /** Kenya providers to show on the card (subscription/free first; max 3, de-duplicated). */
  providers: { name: string; logoUrl: string | null }[];
  /**
   * Card art (src/lib/artwork.ts, chosen at export): a TMDB "poster" (2:3), "landscape" 16:9
   * art (TMDB backdrop or 1280-wide YouTube maxres; never cropped into a portrait frame), or a
   * "designed" tile (channel logo + title) when the only art is poor. "none": exports made
   * before the artwork pass.
   */
  art: "poster" | "landscape" | "designed" | "none";
  /** The image for poster/landscape art. */
  artUrl?: string | null;
  /** Designed tile: the channel's official logo. */
  logoUrl?: string | null;
  /** Sports: league / promotion logo badge. */
  badgeUrl?: string | null;
  /** Designed tile without a logo: "Internet Archive", "NASA"… */
  sourceLabel?: string | null;
  /** Letterboxed 16:9 art: fraction to zoom away at the top and bottom (each). */
  artCrop?: number;
  /** Blurred until revealed (NEXT_STEPS §6.2). */
  sensitive: boolean;
}

const KIND_ORDER: Record<string, number> = { flatrate: 0, free: 1, ads: 2, rent: 3, buy: 4 };

export function toCard(t: Title, providers: WatchProvider[] = [], art?: ArtChoice): CardTitle {
  const preferred =
    providers.find((p) => p.kind === "flatrate" || p.kind === "free" || p.kind === "ads") ??
    providers[0];
  return {
    id: t.id,
    slug: t.slug,
    title: t.title,
    kind: t.kind,
    year: t.year,
    posterUrl: t.posterUrl,
    backdropUrl: t.backdropUrl,
    runtimeMinutes: t.runtimeMinutes,
    seasons: t.seasons,
    episodeCount: t.episodes.length,
    quality: t.qualityLabel,
    genres: t.genres.slice(0, 3),
    rating: t.rating,
    playable: t.primarySource.type !== "external",
    providerName: preferred?.name ?? null,
    providers: [...providers]
      .sort((a, b) => (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9))
      .filter((p, i, all) => all.findIndex((q) => q.name === p.name) === i)
      .slice(0, 3)
      .map((p) => ({ name: p.name, logoUrl: p.logoUrl })),
    ...(art ?? {
      art: t.posterUrl?.startsWith("https://image.tmdb.org/")
        ? "poster"
        : t.posterUrl || t.backdropUrl
          ? "landscape"
          : "none",
    }),
    sensitive: t.isSensitive === true,
  };
}

/** "1h 52m", "45m", "3 Seasons", "12 Episodes". */
export function lengthLabel(c: CardTitle): string | null {
  if (c.kind === "series") {
    if (c.seasons) return c.seasons === 1 ? "1 Season" : `${c.seasons} Seasons`;
    if (c.episodeCount) return `${c.episodeCount} Episodes`;
    return null;
  }
  if (!c.runtimeMinutes) return null;
  const h = Math.floor(c.runtimeMinutes / 60);
  const m = c.runtimeMinutes % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
}

/**
 * Rows made mostly of 16:9 thumbnails (YouTube / Archive / Wikimedia) use wide cards, so
 * that art is never squeezed into a poster frame (NEXT_STEPS §7.5).
 */
export function isLandscapeRow(cards: CardTitle[]): boolean {
  if (cards.length === 0) return false;
  return cards.filter((c) => c.art !== "poster").length / cards.length >= 0.5;
}
