/**
 * Core data model (revision 2, approved with changes after Phase 1 review).
 * Shared by ingestion scripts (scripts/), data access (src/lib) and the UI.
 * Changing these after Phase 1 requires Maurice's approval.
 */

export type ProfileId = "maurice" | "rgee" | "explore";
export type RowProfile = ProfileId | "shared";

export type TitleKind = "movie" | "series";

/** Where a title's metadata originally came from. */
export type TitleSource = "tmdb" | "archive" | "youtube";

/** "HD" >= 720p, "SD" 480–719p, "Low" < 480p. */
export type QualityLabel = "HD" | "SD" | "Low";

/** e.g. "1990s". */
export type Decade = string;

/**
 * movies: short (<90 min), standard (90–120), long (>120)
 * series: limited (1 season), few (2–3), long-running (4+)
 */
export type LengthBucket = "short" | "standard" | "long" | "limited" | "few" | "long-running";

// ---------------------------------------------------------------------------
// Playback
// ---------------------------------------------------------------------------

/** Only `youtube` and `archive` play in-site. `external` is catalog-only. */
export type PlaybackSource =
  | {
      type: "youtube";
      /** Official YouTube video id, played via the embed player. */
      videoId: string;
      /** Must belong to an approved channel in data/youtube-sources.json. */
      channelId: string;
      qualityLabel: QualityLabel;
    }
  | {
      type: "archive";
      /** Internet Archive item identifier. */
      identifier: string;
      /** Direct URL of the chosen MP4 file. */
      fileUrl: string;
      videoHeight: number;
      /** Bits per second (0 if unknown). */
      videoBitrate: number;
      qualityLabel: QualityLabel;
      /** Licence URL or text recorded from the item's metadata (required to be present). */
      license: string;
    }
  | { type: "external" };

// ---------------------------------------------------------------------------
// Titles
// ---------------------------------------------------------------------------

export interface Title {
  /** Stable internal id, e.g. "tmdb-tv-1399", "archive-<identifier>", "youtube-<videoId>". */
  id: string;
  /** URL slug, unique across the catalog. */
  slug: string;
  kind: TitleKind;
  title: string;
  year: number | null;
  /** ISO date (YYYY-MM-DD) or null. */
  releaseDate: string | null;
  /** ISO 639-1, e.g. "en", "ko", "ja". */
  originalLanguage: string | null;
  overview: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  /** TMDB genre names, e.g. "Science Fiction", "Sci-Fi & Fantasy". */
  genres: string[];
  /** TMDB keyword names. */
  keywords: string[];
  /** Movies (and archive/youtube videos): minutes. */
  runtimeMinutes: number | null;
  /** Series only. */
  seasons: number | null;
  /** 0–10 (TMDB vote average) or null. */
  rating: number | null;
  voteCount: number;
  popularity: number;
  /** Position in TMDB "trending this week" (1 = top), null if not trending. */
  trendingRank: number | null;
  tmdbId: number | null;
  /** Title ids recommended by TMDB for this title (may reference titles not in the catalog). */
  tmdbRecommendationIds: string[];
  source: TitleSource;
  isDocumentary: boolean;

  // --- Computed at ingestion (see src/lib/derive.ts) ---
  decade: Decade | null;
  lengthBucket: LengthBucket | null;
  /** Best quality among playable sources; null when catalog-only. */
  qualityLabel: QualityLabel | null;

  /** Playback sources, ordered by priority (YouTube first, then Archive, else a lone `external`). */
  sources: PlaybackSource[];
  /** Computed: `sources[0]`. */
  primarySource: PlaybackSource;
}

export type WatchProviderKind = "flatrate" | "rent" | "buy" | "free" | "ads";

/** One streaming/rental option for a catalog-only title in region KE. */
export interface WatchProvider {
  name: string;
  logoUrl: string | null;
  link: string;
  kind: WatchProviderKind;
}

/** Contents of data/providers.json: title id -> providers. */
export type ProvidersByTitle = Record<string, WatchProvider[]>;

// ---------------------------------------------------------------------------
// Rows (rule-based)
// ---------------------------------------------------------------------------

export type RowSort = "popularity" | "rating" | "newest" | "oldest" | "title" | "trending";

/**
 * Filters evaluated against the catalog. All specified fields must match (AND).
 * `any` makes a union: a title qualifies if it matches ANY of the sub-rules
 * (each sub-rule is itself AND). Sort/limit apply to the combined result.
 */
export interface RowRule {
  kind?: TitleKind;
  /** TMDB genre names. */
  genres?: string[];
  /** "all" (default) requires every genre; "any" requires at least one. */
  genreMode?: "all" | "any";
  /** Matches if the title has at least one of these keywords. */
  keywords?: string[];
  decade?: Decade[];
  lengthBucket?: LengthBucket[];
  originalLanguage?: string;
  /** Title must have one of these labels (e.g. ["HD"]). */
  qualityLabel?: QualityLabel[];
  /** true = plays in-site, false = catalog-only. */
  playable?: boolean;
  minYear?: number | "current";
  maxYear?: number;
  minRating?: number;
  minVoteCount?: number;
  /** For "hidden gems": exclude very popular titles. */
  maxPopularity?: number;
  trending?: boolean;
  /**
   * Seed title names (resolved to ids at ingestion). Matches the seeds themselves and
   * titles in their `tmdbRecommendationIds`.
   */
  similarToSeeds?: string[];
  /** Union of alternative sub-rules. */
  any?: RowRule[];
  sort: RowSort;
  limit: number;
}

/** Where a row's titles come from. */
export type RowSourceSpec =
  | { type: "rule"; rule: RowRule }
  /** Computed in the browser from localStorage (Phase 8). */
  | { type: "personal"; list: "continue-watching" | "my-list" }
  /** Computed in the browser by src/lib/suggest.ts (Phase 8). */
  | { type: "suggestion"; kind: "because-you-watched" | "top-picks" };

/** A row definition. Rule rows are resolved against titles.json at build/request time. */
export interface Row {
  id: string;
  label: string;
  profile: RowProfile;
  source: RowSourceSpec;
}

export interface ResolvedRow {
  id: string;
  label: string;
  titleIds: string[];
}

export interface Profile {
  id: ProfileId;
  displayName: string;
  /** Emoji or image path. */
  avatar: string;
  /** Accent colour (hex). */
  accent: string;
  /** Ordered: taste/genre rows first. Shared rows are appended by the home page. */
  rows: Row[];
}

// ---------------------------------------------------------------------------
// Data files for ingestion
// ---------------------------------------------------------------------------

/** Entry in data/youtube-sources.json. Only approved=true channels are ingested. */
export interface YouTubeChannelSource {
  name: string;
  handle: string;
  channelId: string;
  category: "documentary" | "film";
  tier: "recommended" | "review";
  approved: boolean;
  note: string;
}

/** Entry in data/match-review.json: an uncertain YouTube/Archive/TMDB match for Maurice to check. */
export interface MatchReviewEntry {
  youtubeVideoId?: string;
  archiveIdentifier?: string;
  candidateTitleId: string;
  reason: string;
  /** 0–1. */
  confidence: number;
}

// ---------------------------------------------------------------------------
// Personal state (localStorage, per profile — Phase 8)
// ---------------------------------------------------------------------------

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

export interface ProfileLibrary {
  profileId: ProfileId;
  watchlist: WatchlistEntry[];
  progress: WatchState[];
}
