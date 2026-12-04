/**
 * Core data model. Shared by ingestion scripts (scripts/), data access (src/lib)
 * and the UI. Changing these after Phase 1 requires Maurice's approval.
 */

export type ProfileId = "maurice" | "partner";
export type RowProfile = ProfileId | "shared";

export type TitleKind = "movie" | "series";

/** Where a title's metadata originally came from. */
export type TitleSource = "tmdb" | "archive" | "youtube";

/**
 * How (or whether) a title can be played in-site.
 * Only the first two are allowed to play video; `external` is catalog-only.
 */
export type PlaybackSource =
  | {
      type: "archive";
      /** Internet Archive item identifier, e.g. "nightofthelivingdead". */
      identifier: string;
      /** Direct URL of the playable MP4 file. */
      fileUrl: string;
    }
  | {
      type: "youtube";
      /** Official YouTube video id, played via the embed player. */
      videoId: string;
    }
  | { type: "external" };

export interface Title {
  /** Stable internal id, e.g. "tmdb-tv-1399" or "archive-nightofthelivingdead". */
  id: string;
  /** URL slug, unique across the catalog, e.g. "game-of-thrones-2011". */
  slug: string;
  kind: TitleKind;
  title: string;
  year: number | null;
  overview: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  genres: string[];
  /** Movies: runtime in minutes. Videos on archive/youtube also use this. */
  runtimeMinutes: number | null;
  /** Series only. */
  seasons: number | null;
  /** 0–10 scale (TMDB vote average) or null if unrated. */
  rating: number | null;
  tmdbId: number | null;
  source: TitleSource;
  isDocumentary: boolean;
  playback: PlaybackSource;
}

export type WatchProviderKind = "flatrate" | "rent" | "buy" | "free" | "ads";

/** One streaming/rental option for a catalog-only title in region KE. */
export interface WatchProvider {
  name: string;
  logoUrl: string | null;
  /** Deep link (TMDB/JustWatch landing page for the title in the region). */
  link: string;
  kind: WatchProviderKind;
}

/** Contents of data/providers.json: title id -> providers. */
export type ProvidersByTitle = Record<string, WatchProvider[]>;

/** A horizontal row on a home page. Resolved from `titleIds` against titles.json. */
export interface Row {
  id: string;
  label: string;
  profile: RowProfile;
  titleIds: string[];
}

/** One TMDB /discover query used to fill a taste row. */
export interface DiscoverQuery {
  mediaType: "movie" | "tv";
  /** TMDB genre ids. */
  genres: number[];
  /** "and" = all genres required, "or" = any. */
  genreMode: "and" | "or";
  /** Keyword names, resolved to ids at ingestion via /search/keyword. */
  keywords: string[];
}

/** A taste = one personalised row. */
export interface Taste {
  id: string;
  label: string;
  queries: DiscoverQuery[];
  /** Seed titles, resolved via TMDB search at ingestion time (never hard-code ids). */
  seeds: string[];
  /** Max titles kept in the row. */
  limit: number;
}

export interface Profile {
  id: ProfileId;
  displayName: string;
  /** Emoji or image path used as the avatar. */
  avatar: string;
  /** Tailwind-friendly accent colour (hex). */
  accent: string;
  tastes: Taste[];
}

/** Per-profile playback progress, stored in localStorage (Phase 8). */
export interface WatchState {
  titleId: string;
  positionSeconds: number;
  durationSeconds: number;
  /** ISO timestamp of the last update. */
  updatedAt: string;
  /** Manual "I've watched this" flag, used for catalog-only titles. */
  watched?: boolean;
}

export interface WatchlistEntry {
  titleId: string;
  /** ISO timestamp when added. */
  addedAt: string;
}

/** Everything stored locally for one profile. */
export interface ProfileLibrary {
  profileId: ProfileId;
  watchlist: WatchlistEntry[];
  progress: WatchState[];
}
