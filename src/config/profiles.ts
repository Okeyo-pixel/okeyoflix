import { INGEST_CONFIG } from "./ingest.ts";
import type { Profile, ProfileId, Row, RowRule } from "../lib/types.ts";

const LIMIT = INGEST_CONFIG.targetPerRow;

/** Builds a rule with the default limit and popularity sort. */
function rule(r: Partial<RowRule> & Pick<RowRule, "sort">): RowRule {
  return { limit: LIMIT, ...r };
}

function ruleRow(id: string, label: string, profile: Row["profile"], r: RowRule): Row {
  return { id, label, profile, source: { type: "rule", rule: r } };
}

// ---------------------------------------------------------------------------
// Maurice
// ---------------------------------------------------------------------------

const MAURICE_ROWS: Row[] = [
  ruleRow(
    "psychological-thrillers",
    "Psychological Thrillers",
    "maurice",
    rule({
      sort: "popularity",
      any: [
        {
          kind: "movie",
          genres: ["Thriller", "Mystery"],
          genreMode: "all",
          sort: "popularity",
          limit: LIMIT,
        },
        {
          kind: "series",
          genres: ["Mystery", "Crime"],
          genreMode: "all",
          sort: "popularity",
          limit: LIMIT,
        },
        { keywords: ["psychological thriller"], sort: "popularity", limit: LIMIT },
        {
          similarToSeeds: ["Gone Girl", "Shutter Island", "Prisoners", "Mindhunter", "You"],
          sort: "popularity",
          limit: LIMIT,
        },
      ],
    }),
  ),
  ruleRow(
    "epic-fantasy",
    "Epic Fantasy & Political Drama",
    "maurice",
    rule({
      sort: "popularity",
      any: [
        {
          kind: "series",
          genres: ["Sci-Fi & Fantasy", "Drama"],
          genreMode: "all",
          sort: "popularity",
          limit: LIMIT,
        },
        { kind: "series", genres: ["War & Politics"], sort: "popularity", limit: LIMIT },
        {
          kind: "series",
          keywords: ["medieval", "political intrigue", "kingdom"],
          sort: "popularity",
          limit: LIMIT,
        },
        {
          similarToSeeds: [
            "Game of Thrones",
            "House of the Dragon",
            "The Witcher",
            "Vikings",
            "The Last Kingdom",
          ],
          sort: "popularity",
          limit: LIMIT,
        },
      ],
    }),
  ),
  ruleRow(
    "mind-bending-mysteries",
    "Mind-Bending Mysteries",
    "maurice",
    rule({
      sort: "popularity",
      any: [
        {
          kind: "series",
          genres: ["Mystery", "Sci-Fi & Fantasy"],
          genreMode: "all",
          sort: "popularity",
          limit: LIMIT,
        },
        {
          keywords: ["time travel", "time loop", "parallel world"],
          sort: "popularity",
          limit: LIMIT,
        },
        {
          similarToSeeds: ["Dark", "1899", "Severance", "Stranger Things", "Westworld"],
          sort: "popularity",
          limit: LIMIT,
        },
      ],
    }),
  ),
  // Same id as the shared documentaries row, so the home page shows it once.
  ruleRow(
    "documentaries",
    "Documentaries",
    "maurice",
    rule({ genres: ["Documentary"], sort: "popularity" }),
  ),
];

// ---------------------------------------------------------------------------
// RGee
// ---------------------------------------------------------------------------

const RGEE_ROWS: Row[] = [
  ruleRow(
    "soapy-dramas",
    "Soapy Dramas",
    "rgee",
    rule({
      sort: "popularity",
      any: [
        { kind: "series", genres: ["Soap"], sort: "popularity", limit: LIMIT },
        {
          kind: "series",
          keywords: ["family drama", "love triangle", "secret"],
          sort: "popularity",
          limit: LIMIT,
        },
        {
          kind: "movie",
          genres: ["Drama", "Romance"],
          genreMode: "all",
          sort: "popularity",
          limit: LIMIT,
        },
        {
          similarToSeeds: [
            "Grey's Anatomy",
            "Gossip Girl",
            "Bridgerton",
            "Riverdale",
            "Virgin River",
          ],
          sort: "popularity",
          limit: LIMIT,
        },
      ],
    }),
  ),
  ruleRow(
    "teen-movies-series",
    "Teen Movies & Series",
    "rgee",
    rule({
      sort: "popularity",
      any: [
        {
          genres: ["Romance", "Comedy", "Drama"],
          genreMode: "any",
          keywords: ["teenager", "high school", "coming of age"],
          sort: "popularity",
          limit: LIMIT,
        },
        {
          similarToSeeds: [
            "To All the Boys I've Loved Before",
            "The Kissing Booth",
            "Mean Girls",
            "Never Have I Ever",
            "Outer Banks",
          ],
          sort: "popularity",
          limit: LIMIT,
        },
      ],
    }),
  ),
];

// ---------------------------------------------------------------------------
// Explore: every TMDB genre, plus mixed rows
// ---------------------------------------------------------------------------

const MOVIE_GENRES = [
  "Action",
  "Adventure",
  "Animation",
  "Comedy",
  "Crime",
  "Documentary",
  "Drama",
  "Family",
  "Fantasy",
  "History",
  "Horror",
  "Music",
  "Mystery",
  "Romance",
  "Science Fiction",
  "Thriller",
  "War",
  "Western",
] as const;

const TV_GENRES = [
  "Action & Adventure",
  "Animation",
  "Comedy",
  "Crime",
  "Documentary",
  "Drama",
  "Family",
  "Kids",
  "Mystery",
  "Reality",
  "Sci-Fi & Fantasy",
  "Soap",
  "War & Politics",
  "Western",
] as const;

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const EXPLORE_MOVIE_ROWS: Row[] = MOVIE_GENRES.map((g) =>
  ruleRow(
    `movies-${slugify(g)}`,
    `${g} Movies`,
    "explore",
    rule({ kind: "movie", genres: [g], sort: "popularity" }),
  ),
);

const EXPLORE_TV_ROWS: Row[] = TV_GENRES.map((g) =>
  ruleRow(
    `series-${slugify(g)}`,
    `${g} Series`,
    "explore",
    rule({ kind: "series", genres: [g], sort: "popularity" }),
  ),
);

const EXPLORE_MIXED_ROWS: Row[] = [
  ruleRow(
    "critically-acclaimed",
    "Critically Acclaimed",
    "explore",
    rule({ minRating: 8, minVoteCount: 1000, sort: "rating" }),
  ),
  // maxPopularity is on TMDB's popularity scale; tune after the first ingest.
  ruleRow(
    "hidden-gems",
    "Hidden Gems",
    "explore",
    rule({ minRating: 7.5, minVoteCount: 200, maxPopularity: 30, sort: "rating" }),
  ),
  ruleRow(
    "short-and-sweet",
    "Short & Sweet (under 90 min)",
    "explore",
    rule({
      kind: "movie",
      lengthBucket: ["short"],
      minRating: 6.5,
      minVoteCount: 100,
      sort: "rating",
    }),
  ),
  ruleRow(
    "binge-worthy-series",
    "Binge-Worthy Series",
    "explore",
    rule({
      kind: "series",
      lengthBucket: ["few", "long-running"],
      minRating: 7.5,
      minVoteCount: 500,
      sort: "rating",
    }),
  ),
  ruleRow(
    "classics",
    "Classics (pre-1970)",
    "explore",
    rule({ maxYear: 1969, minVoteCount: 100, sort: "rating" }),
  ),
  ruleRow(
    "new-this-year",
    "New This Year",
    "explore",
    rule({ minYear: "current", sort: "popularity" }),
  ),
  ruleRow(
    "k-dramas",
    "K-Dramas",
    "explore",
    rule({ kind: "series", originalLanguage: "ko", sort: "popularity" }),
  ),
  ruleRow(
    "anime",
    "Anime",
    "explore",
    rule({ originalLanguage: "ja", genres: ["Animation"], sort: "popularity" }),
  ),
];

// ---------------------------------------------------------------------------
// Profiles
// ---------------------------------------------------------------------------

export const PROFILES: Record<ProfileId, Profile> = {
  maurice: {
    id: "maurice",
    displayName: "Maurice",
    avatar: "🎬",
    accent: "#e50914",
    rows: MAURICE_ROWS,
  },
  rgee: {
    id: "rgee",
    displayName: "RGee",
    avatar: "🍿",
    accent: "#d946ef",
    rows: RGEE_ROWS,
  },
  explore: {
    id: "explore",
    displayName: "Explore",
    avatar: "🧭",
    accent: "#14b8a6",
    rows: [...EXPLORE_MIXED_ROWS, ...EXPLORE_MOVIE_ROWS, ...EXPLORE_TV_ROWS],
  },
};

export const PROFILE_IDS = Object.keys(PROFILES) as ProfileId[];

/**
 * Rows appended after a profile's own rows, in this order. A row whose id already
 * appears in the profile's rows (e.g. "documentaries") is shown once.
 * Personal/suggestion rows are hidden when empty; top-picks falls back to Trending.
 */
export const SHARED_ROWS: Row[] = [
  {
    id: "continue-watching",
    label: "Continue Watching",
    profile: "shared",
    source: { type: "personal", list: "continue-watching" },
  },
  {
    id: "top-picks",
    label: "Top Picks for You",
    profile: "shared",
    source: { type: "suggestion", kind: "top-picks" },
  },
  {
    id: "because-you-watched",
    label: "Because You Watched",
    profile: "shared",
    source: { type: "suggestion", kind: "because-you-watched" },
  },
  {
    id: "my-list",
    label: "My List",
    profile: "shared",
    source: { type: "personal", list: "my-list" },
  },
  ruleRow("trending", "Trending This Week", "shared", rule({ trending: true, sort: "trending" })),
  ruleRow(
    "free-to-watch",
    "Free to Watch Now",
    "shared",
    rule({ playable: true, sort: "popularity" }),
  ),
  { id: "live-tv", label: "Live TV", profile: "shared", source: { type: "live" } },
  // Replays, highlights and sports documentaries. Most live matches are NOT free (see Phase 5/9).
  ruleRow(
    "sports",
    "Sports: Replays & Highlights",
    "shared",
    rule({ topics: ["sports"], playable: true, sort: "newest" }),
  ),
  ruleRow(
    "sports-documentaries",
    "Sports Documentaries",
    "shared",
    rule({ topics: ["sports"], genres: ["Documentary"], sort: "popularity" }),
  ),
  ruleRow(
    "documentaries",
    "Documentaries",
    "shared",
    rule({ genres: ["Documentary"], sort: "popularity" }),
  ),
];
