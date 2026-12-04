/** Tunables for ingestion (Phase 2). */
export const INGEST_CONFIG = {
  /** Target titles per row. */
  targetPerRow: 40,
  /** Include Archive files below 480p ("Low"). Off by default. */
  includeLowQuality: false,
  /** Skip film/documentary items shorter than this (minutes). */
  minFeatureMinutes: 20,
  /** Runtime tolerance when matching YouTube/Archive videos to TMDB titles. */
  runtimeTolerance: 0.1,
  /** Matches at or above this confidence are accepted; between review and accept go to match-review.json. */
  matchAcceptConfidence: 0.9,
  matchReviewConfidence: 0.6,
} as const;
