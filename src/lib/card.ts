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
}

export function toCard(t: Title, providers: WatchProvider[] = []): CardTitle {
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
