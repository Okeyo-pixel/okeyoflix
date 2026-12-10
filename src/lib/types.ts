/**
 * Core data model (revision 2, approved with changes after Phase 1 review).
 * Shared by ingestion scripts (scripts/), data access (src/lib) and the UI.
 * Changing these after Phase 1 requires Maurice's approval.
 */

export type ProfileId = "maurice" | "rgee" | "explore";
export type RowProfile = ProfileId | "shared";

export type TitleKind = "movie" | "series";

/** Where a title's metadata originally came from. */
export type TitleSource = "tmdb" | "archive" | "youtube" | "wikimedia" | "nasa" | "blender";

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
      rightsStatus?: RightsStatus;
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
      rightsStatus?: RightsStatus;
    }
  | {
      /** Direct file from another approved public source (Wikimedia Commons, NASA, Blender). */
      type: "direct";
      provider: "wikimedia" | "nasa" | "blender";
      fileUrl: string;
      /** e.g. "video/mp4", "video/webm". */
      mimeType: string;
      videoHeight: number;
      qualityLabel: QualityLabel;
      license: string;
      /** Page the file came from, for attribution. */
      attributionUrl: string;
      rightsStatus?: RightsStatus;
    }
  | { type: "external" };

/**
 * Rights audit status of a playable source (scripts/rights-audit.ts, BUILD_PLAN Phase 9).
 * Exported sources are only ever "ok" or "reviewed-ok": flagged ones are held back.
 */
export type RightsStatus = "ok" | "flagged" | "reviewed-ok" | "reviewed-remove";

/** Why a free source can't play here (scripts/check-playable.ts, BUILD_PLAN Phase 6). */
export type UnplayableReason =
  | "removed" // deleted, or never processed
  | "private"
  | "not-embeddable" // the owner turned off playback outside YouTube
  | "age-restricted" // YouTube blocks embedded playback of age-restricted videos
  | "region-blocked" // not available in Kenya
  | "http-404"
  | "http-403"
  | "http-error"
  | "not-video" // the URL no longer serves a video file
  | "network"
  // Held back by the rights audit (scripts/rights-audit.ts) until Maurice reviews it.
  | "rights-review";

/** Result of the playability check for one source, keyed by sourceKey(). */
export interface SourceCheck {
  ok: boolean;
  reason: UnplayableReason | null;
  checkedAt: string;
}

/** Stable key for a playable source: `yt:<videoId>` or the file URL. */
export function sourceKey(s: PlaybackSource): string | null {
  if (s.type === "youtube") return `yt:${s.videoId}`;
  if (s.type === "archive" || s.type === "direct") return s.fileUrl;
  return null;
}

/** One episode of a series that plays in-site (e.g. a classic TV show on the Archive). */
export interface Episode {
  id: string;
  season: number;
  episode: number;
  title: string;
  overview: string;
  /** ISO date or null. */
  airDate: string | null;
  runtimeMinutes: number | null;
  sources: PlaybackSource[];
  primarySource: PlaybackSource;
}

// ---------------------------------------------------------------------------
// Titles
// ---------------------------------------------------------------------------

export interface CastMember {
  name: string;
  character: string | null;
  /** TMDB profile photo (w185) or null. */
  photoUrl: string | null;
}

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
  /**
   * Origin countries (ISO 3166-1, e.g. "KE", "NG", "ZA") from TMDB; empty for uploads TMDB
   * couldn't match. Added 5 Dec for RGee's African Stories (approved by Maurice).
   */
  originCountries: string[];
  overview: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  /** TMDB genre names, e.g. "Science Fiction", "Sci-Fi & Fantasy". */
  genres: string[];
  /** TMDB keyword names. */
  keywords: string[];
  /** Top-billed cast from TMDB credits (approved by Maurice, Phase 4). Empty when unknown. */
  cast: CastMember[];
  /** Official YouTube trailer key from TMDB videos (Trailer/Teaser on YouTube), or null. */
  trailerYouTubeId: string | null;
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
  /**
   * Cross-cutting topics, e.g. "sports", "news", "africa", "science", "classic".
   * Set at ingestion from the source channel/collection group.
   */
  topics: string[];
  /** Archive collection ids the item came from (e.g. "feature_films", "classic_tv"). */
  collections: string[];
  /** Series that play in-site only; empty for movies and catalog-only series. */
  episodes: Episode[];

  // --- Computed at ingestion (see src/lib/derive.ts) ---
  decade: Decade | null;
  lengthBucket: LengthBucket | null;
  /** Best quality among playable sources; null when catalog-only. */
  qualityLabel: QualityLabel | null;

  /** Playback sources, ordered by priority (YouTube first, then Archive, else a lone `external`). */
  sources: PlaybackSource[];
  /** Computed: `sources[0]`. */
  primarySource: PlaybackSource;
  /**
   * Explicit / exploitation content (detection rules: isSensitive in src/lib/rules.ts).
   * Shown blurred until revealed; never the hero or a row's first card. Set at export.
   * (Added 2026-12-05 at Maurice's request, NEXT_STEPS §6.2.)
   */
  isSensitive?: boolean;
  /** Sports videos (BUILD_PLAN Phase 6c, official league/promotion channels only). */
  sport?: Sport;
  /** League / promotion, e.g. "Premier League", "UFC", "HSBC SVNS". */
  league?: string;
  videoKind?: SportVideoKind;
  /** Upload date (ISO) for sports videos: rows sort newest first. */
  publishedAt?: string;
  /**
   * Set by the export when every free source failed the playability check: the title is shown
   * as catalog-only and the detail page says why (e.g. "not available in Kenya").
   */
  unplayableReason?: UnplayableReason;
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

/** "captivation" = recommender score for a profile's taste (src/lib/rules.ts captivationScore). */
export type RowSort =
  "popularity" | "rating" | "newest" | "oldest" | "title" | "trending" | "captivation";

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
  /** Excludes titles with any of these genres. */
  excludeGenres?: string[];
  /** Excludes titles with any of these keywords (e.g. procedurals out of Soapy Dramas). */
  excludeKeywords?: string[];
  /**
   * Recommender rows: minimum taste match (tasteMatch in src/lib/rules.ts, 0–3), so a
   * single broad genre like Drama isn't enough to count as "your genres".
   */
  minTasteMatch?: number;
  /** Manual overrides: title names (case-insensitive) or ids never shown in this row. */
  excludeTitles?: string[];
  /**
   * Recommender quality bar (NEXT_STEPS §7.2): rating ≥ minRating with enough votes,
   * counted separately for movies and series.
   */
  qualityBar?: {
    minRating: number;
    movieVotes: number;
    seriesVotes: number;
    /** Hidden gems: at most this many votes (well rated but not widely seen). */
    maxVotes?: number;
    /** Not lowered by a profile's `lowerBar` (Critically Acclaimed rows). */
    strict?: boolean;
  };
  /** Matches titles playing from one of these YouTube channel ids ("More from <channel>" rows). */
  channels?: string[];
  /** Matches if the title has at least one of these keywords. */
  keywords?: string[];
  /**
   * Taste rows: English-language titles, titles on a Kenya provider, or free titles with
   * no known language (most Archive/YouTube uploads). Foreign soaps stay in Explore.
   */
  localOnly?: boolean;
  /** Matches if the title has at least one of these topics (e.g. ["sports"]). */
  topics?: string[];
  /** Matches if the title came from at least one of these Archive collections. */
  collections?: string[];
  decade?: Decade[];
  lengthBucket?: LengthBucket[];
  originalLanguage?: string;
  /** Matches if the title's origin countries include any of these (ISO 3166-1). */
  originCountries?: string[];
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
  /**
   * Kinds the profile's audience normally excludes but this row allows (top-level rule only),
   * e.g. RGee's K-Dramas and Romance rows allow "k-drama".
   */
  allowKinds?: ExcludableKind[];
  /** Sports rows (Phase 6c): only these sports / kinds of video / leagues. */
  sports?: Sport[];
  videoKinds?: SportVideoKind[];
  leagues?: string[];
  sort: RowSort;
  limit: number;
}

/** Where a row's titles come from. */
export type RowSourceSpec =
  | { type: "rule"; rule: RowRule }
  /** Computed in the browser from localStorage (Phase 8). */
  | { type: "personal"; list: "continue-watching" | "my-list" }
  /** Computed in the browser by src/lib/suggest.ts (Phase 8). */
  | { type: "suggestion"; kind: "because-you-watched" | "top-picks" }
  /** Live channels (data/live-channels.json), online ones only; optional category filter. */
  | { type: "live"; category?: LiveCategory };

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
  /**
   * Recommender profiles (Maurice, RGee: NEXT_STEPS §7): taste weights used by the
   * "captivation" sort. Such profiles get no generic shared rows and no free-first hero.
   */
  taste?: Taste;
  /** Recommender profiles: languages and kinds of title allowed in every row (§8.2). */
  audience?: Audience;
  /** Recommender profiles: sub-genre rows for the endless feed (§8.1). */
  themes?: Theme[];
}

/** A sub-genre row: titles with any of the keywords (and, if given, any of the genres). */
export interface Theme {
  label: string;
  /** A title matches with any of these keywords, or (if given) any of `originCountries`. */
  keywords: string[];
  originCountries?: string[];
  genres?: string[];
  kind?: TitleKind;
}

/** Kinds of title a profile can opt out of (Explore shows everything). */
export type ExcludableKind = "anime" | "k-drama" | "kids-animation";

/** Which titles may appear in a recommender profile's rows (NEXT_STEPS §8.2). */
export interface Audience {
  /** Original languages allowed (ISO 639-1, e.g. "en"). */
  languages: string[];
  /** Also allow other languages when the title streams in Kenya (or plays free here). */
  allowKenyaAvailable: boolean;
  excludeKinds: ExcludableKind[];
  /** Titles with any of these keywords never appear (e.g. RGee: medical / police procedurals). */
  excludeKeywords?: string[];
  /** Manual exclusions (title names, case-insensitive, or ids). */
  excludeTitles?: string[];
  /** Exceptions to excludeKeywords (e.g. a favourite that happens to be a medical drama). */
  keepTitles?: string[];
}

/** A profile's tastes: genre and keyword weights (0–1) and seed title names. */
export interface Taste {
  genres: Record<string, number>;
  /** Genres this person doesn't want in their feed (endless rows skip any title with one). */
  avoidGenres?: string[];
  keywords: Record<string, number>;
  seeds: string[];
  /** Extra captivation score for titles matching a filter (e.g. RGee: African titles +0.5). */
  boosts?: { filter: RowFilter; amount: number }[];
  /** Extra captivation score for titles on a Kenyan service (Showmax, Netflix KE, Prime KE). */
  kenyaBoost?: number;
  /**
   * A lower quality bar for titles matching a filter (e.g. RGee: African and reality titles,
   * which have fewer TMDB votes). Never lowers a `strict` bar (Critically Acclaimed).
   */
  lowerBar?: { filter: RowFilter; minRating: number; movieVotes: number; seriesVotes: number };
}

/** A RowRule used only as a filter (no sort or limit). */
export type RowFilter = Partial<RowRule>;

// ---------------------------------------------------------------------------
// Data files for ingestion
// ---------------------------------------------------------------------------

export type YouTubeChannelGroup =
  "documentary" | "studio-film" | "classic-film" | "archive" | "africa" | "science" | "sports";

/** Entry in data/youtube-sources.json. Only approved=true channels are ingested. */
/** The only sports on the site (NEXT_STEPS §9.2). */
export type Sport = "football" | "basketball" | "combat" | "rugby";

/** What a sports video is (from its title and length at ingest). Live streams are not ingested. */
export type SportVideoKind = "highlights" | "full-match" | "documentary" | "live";

export interface YouTubeChannelSource {
  name: string;
  handle: string;
  channelId: string;
  group: YouTubeChannelGroup;
  /** Sports channels (NEXT_STEPS §9.2): football, basketball, combat or rugby only. */
  sport?: Sport;
  /** League / promotion shown in Sports rows, e.g. "Premier League", "UFC", "HSBC SVNS". */
  league?: string;
  approved: boolean;
  /** Who approved it and when, e.g. "Maurice (2026-12-04)". */
  approvedBy: string | null;
  /** One-line justification (why this channel is official / a rights-holder). */
  note: string;
  /**
   * "news-talk": long uploads are mostly news bulletins, talk shows or lectures. They get the
   * "news" topic and are never counted as documentaries (Maurice, 2026-12-04).
   */
  contentType?: "news-talk";
  /** Shortest video kept, in minutes (default 20; sports 2). For creator channels. */
  minMinutes?: number;
  /**
   * Legal gate for channels that may carry other people's footage: a video is kept only if its
   * title matches `keepOnly` (regex, case-insensitive) and does not match `hide`.
   */
  keepOnly?: string;
  hide?: string;
}

// ---------------------------------------------------------------------------
// Live TV
// ---------------------------------------------------------------------------

export type LiveCategory =
  "news" | "documentary-science" | "sports" | "kenya-africa" | "entertainment";

/** Live TV rows (NEXT_STEPS §9.1); Kenya first for every profile. */
export type LiveRegion = "kenya" | "africa" | "europe" | "china" | "usa" | "new-york" | "world";

interface LiveChannelBase {
  id: string;
  name: string;
  logoUrl: string | null;
  category: LiveCategory;
  /** §9.3: regional row on the Live TV page. */
  region?: LiveRegion;
  /**
   * §9.3: the channel's current 24/7 live video id, re-checked daily with videos.list
   * (1 unit). Re-discovered with search (100 units) only when it has ended, at most weekly.
   */
  liveVideoId?: string | null;
  /** §9.3: the live video's regionRestriction excludes Kenya (hidden when true). */
  blockedInKE?: boolean;
  /** Who approved it and when, e.g. "Maurice (2026-12-05)". */
  approvedBy?: string | null;
  /** ISO 3166-1 alpha-2 (broadcaster's country). */
  country: string;
  /** ISO 639-1, or "en/sw" style for several. */
  language: string;
  /** Only approved channels are shown. */
  approved: boolean;
  /** false for event-driven channels (NASA, Olympics) that are often offline. */
  expectedAlwaysOn: boolean;
  /** ISO timestamp of the last health check, or null if never checked. */
  lastCheckedAt: string | null;
  /** null = never checked. Offline channels are hidden. */
  isOnline: boolean | null;
  /**
   * Channels whose live stream may not be embeddable (Sporty TV): shown while live with a
   * "Watch on YouTube" link instead of the player.
   */
  watchOnYoutubeFallback?: boolean;
  /** false = the current live video can't be embedded (only tracked for fallback channels). */
  embeddable?: boolean;
  note: string;
}

/**
 * Live channels come only from the broadcaster itself:
 * - youtube-live: the broadcaster's official YouTube live stream, embedded via
 *   https://www.youtube.com/embed/live_stream?channel=<channelId> (or a resolved videoId).
 * - official-hls: an HLS URL the broadcaster publishes for public use on its own site.
 * Never third-party IPTV lists.
 */
export type LiveChannel = LiveChannelBase &
  (
    | { source: "youtube-live"; channelId: string; videoId: string | null; url: null }
    | {
        source: "official-hls";
        url: string;
        publisherPageUrl: string;
        channelId: null;
        videoId: null;
      }
  );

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
