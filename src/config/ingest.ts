/** Tunables for ingestion (Phase 2). */
export const INGEST_CONFIG = {
  /** Rows show this many titles; Browse/Search/Genre pages cover the whole catalog. */
  targetPerRow: 40,
  /** Include sources below 480p ("Low"). Off by default. */
  includeLowQuality: false,
  /** Skip film/documentary items shorter than this (minutes). */
  minFeatureMinutes: 20,
  /** Runtime tolerance when matching YouTube/Archive videos to TMDB titles. */
  runtimeTolerance: 0.1,
  /** Matches at or above this confidence are accepted; between review and accept go to match-review.json. */
  matchAcceptConfidence: 0.9,
  matchReviewConfidence: 0.6,
  /** Switch catalog storage from JSON to SQLite (better-sqlite3) above this many titles. */
  sqliteThreshold: 5000,
} as const;

export const YOUTUBE_CONFIG = {
  /** API quota is 10,000 units/day. Stop a run at this many units and resume the next day. */
  dailyQuotaBudget: 8500,
  /** Max newest uploads read per channel (playlistItems + videos.list = 2 units per 50 videos). */
  maxVideosPerChannel: 2000,
  /** Only videos at least this long become titles. */
  minVideoMinutes: 20,
  /** Sports are exempt from the 20-minute minimum but skip shorts and teasers (Phase 6c). */
  minSportsMinutes: 2,
  /** Newest uploads read per sports channel (highlights age fast). */
  sportsMaxPerChannel: 400,
  /** YouTube API policy: stored API data must be refreshed within 30 days. Refresh weekly. */
  refreshEveryDays: 7,
  /** Videos with status.embeddable=false are never ingested. */
  requireEmbeddable: true,
} as const;

/**
 * Internet Archive collections to ingest in full (subject to the quality/licence rules).
 * Collection identifiers must be confirmed against archive.org at Phase 2 start; the
 * ones marked `verify` returned 0 results in a Phase 1 probe and need the right id.
 */
export const ARCHIVE_COLLECTIONS: { id: string; topics: string[]; verify?: boolean }[] = [
  { id: "feature_films", topics: ["film"] },
  { id: "classic_tv", topics: ["classic", "tv"] },
  { id: "prelinger", topics: ["classic", "archive"] },
  { id: "silent_films", topics: ["classic", "silent"] },
  { id: "SciFi_Horror", topics: ["classic", "film"] },
  { id: "animationandcartoons", topics: ["animation"] },
  { id: "sports", topics: ["sports"] },
  { id: "nasa", topics: ["science", "space"] },
  { id: "Film_Noir", topics: ["classic", "film"] },
  { id: "fadimandocumentaries", topics: ["documentary"] },
  { id: "bbs_documentary", topics: ["documentary"] },
  { id: "naraweb", topics: ["archive", "history"], verify: true },
];

export const ARCHIVE_CONFIG = {
  /**
   * Policy (b): an item is accepted only if its licenseurl is a Creative Commons BY-family
   * licence, CC0 or the public-domain mark, OR its collection is in `trustedCollections`.
   * The old uploader-asserted `licenses/publicdomain/` URL is NOT accepted on its own.
   */
  requireLicenseUrl: true,
  trustedCollections: ["prelinger", "nasa"] as string[],
} as const;

/** Other approved direct sources. */
export const DIRECT_SOURCES = ["wikimedia", "nasa", "blender"] as const;
