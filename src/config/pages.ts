import type { RowRule, TitleKind } from "../lib/types.ts";

/**
 * Rows for the Series, Movies and Documentaries pages. Resolved at export time
 * (scripts/export-catalog.ts), like profile rows. Genre rows are added automatically for
 * every genre of the page's kind with enough titles.
 */
export type PageId = "free" | "series" | "movies" | "documentaries";

export interface PageRowSpec {
  id: string;
  label: string;
  rule: Omit<RowRule, "limit">;
}

export interface PageSpec {
  id: PageId;
  label: string;
  /** Kind for the auto genre rows and the browse grid; null = any kind. */
  kind: TitleKind | null;
  documentary?: boolean;
  /** true = the page (rows and grid) only shows titles that play in-site. */
  playable?: boolean;
  /** Rows shown before the automatic genre rows. */
  rows: PageRowSpec[];
  /** Add one row per genre (of `kind`) with at least this many titles. 0 = none. */
  genreRowsMin: number;
}

export const PAGES: Record<PageId, PageSpec> = {
  // NEXT_STEPS 5.2: everything playable in-site (YouTube / Archive / NASA / Wikimedia).
  free: {
    id: "free",
    label: "Free to Watch",
    kind: null,
    playable: true,
    rows: [
      {
        id: "free-picks",
        label: "Free Picks",
        rule: { playable: true, minVoteCount: 20, sort: "popularity" },
      },
      {
        id: "free-documentaries",
        label: "Free Documentaries",
        rule: { playable: true, genres: ["Documentary"], sort: "popularity" },
      },
      {
        id: "free-movies",
        label: "Free Movies",
        rule: { playable: true, kind: "movie", excludeGenres: ["Documentary"], sort: "popularity" },
      },
      {
        id: "free-series",
        label: "Free Series",
        rule: { playable: true, kind: "series", sort: "popularity" },
      },
      {
        id: "free-classics",
        label: "Free Classics (pre-1970)",
        rule: { playable: true, maxYear: 1969, excludeGenres: ["Documentary"], sort: "popularity" },
      },
      {
        id: "free-thrillers",
        label: "Free Thrillers & Mysteries",
        rule: {
          playable: true,
          genres: ["Thriller", "Mystery", "Crime"],
          genreMode: "any",
          sort: "popularity",
        },
      },
      {
        id: "free-romance",
        label: "Free Romance",
        rule: { playable: true, genres: ["Romance"], sort: "popularity" },
      },
      {
        id: "free-comedy",
        label: "Free Comedy",
        rule: { playable: true, genres: ["Comedy"], sort: "popularity" },
      },
      {
        id: "free-scifi",
        label: "Free Sci-Fi & Fantasy",
        rule: {
          playable: true,
          genres: ["Science Fiction", "Fantasy"],
          genreMode: "any",
          sort: "popularity",
        },
      },
      {
        id: "free-space",
        label: "Free Space & Science",
        rule: { playable: true, topics: ["space", "science"], sort: "popularity" },
      },
      {
        id: "free-nature",
        label: "Free Nature & Wildlife",
        rule: {
          playable: true,
          keywords: ["nature", "wildlife", "animal", "ocean", "nature documentary"],
          sort: "popularity",
        },
      },
      {
        id: "free-africa",
        label: "Free from Africa",
        rule: { playable: true, topics: ["africa"], sort: "popularity" },
      },
      {
        id: "free-history",
        label: "Free History & War",
        rule: {
          playable: true,
          any: [
            { genres: ["History"], sort: "popularity", limit: 0 },
            { genres: ["War"], sort: "popularity", limit: 0 },
            { collections: ["prelinger"], sort: "popularity", limit: 0 },
          ],
          sort: "popularity",
        },
      },
      {
        id: "free-westerns",
        label: "Free Westerns",
        rule: { playable: true, genres: ["Western"], sort: "popularity" },
      },
      {
        id: "free-horror",
        label: "Free Horror",
        rule: { playable: true, genres: ["Horror"], sort: "popularity" },
      },
    ],
    genreRowsMin: 0,
  },
  series: {
    id: "series",
    label: "Series",
    kind: "series",
    rows: [
      {
        id: "trending",
        label: "Trending Series",
        rule: { kind: "series", trending: true, sort: "trending" },
      },
      { id: "popular", label: "Popular Series", rule: { kind: "series", sort: "popularity" } },
      {
        id: "acclaimed",
        label: "Critically Acclaimed Series",
        rule: { kind: "series", minRating: 8, minVoteCount: 500, sort: "rating" },
      },
      {
        id: "free",
        label: "Free to Watch Now",
        rule: { kind: "series", playable: true, sort: "popularity" },
      },
      {
        id: "new",
        label: "New This Year",
        rule: { kind: "series", minYear: "current", sort: "popularity" },
      },
    ],
    genreRowsMin: 30,
  },
  movies: {
    id: "movies",
    label: "Movies",
    kind: "movie",
    rows: [
      {
        id: "trending",
        label: "Trending Movies",
        rule: { kind: "movie", trending: true, sort: "trending" },
      },
      {
        id: "free",
        label: "Free Movies to Watch Now",
        // Real films: matched to TMDB (has votes) or from the Archive's film collections.
        rule: {
          kind: "movie",
          playable: true,
          any: [
            { minVoteCount: 1, sort: "popularity", limit: 0 },
            {
              collections: ["feature_films", "silent_films", "SciFi_Horror", "Film_Noir"],
              sort: "popularity",
              limit: 0,
            },
          ],
          sort: "popularity",
        },
      },
      { id: "popular", label: "Popular Movies", rule: { kind: "movie", sort: "popularity" } },
      {
        id: "acclaimed",
        label: "Critically Acclaimed Movies",
        rule: { kind: "movie", minRating: 7.8, minVoteCount: 1000, sort: "rating" },
      },
      {
        id: "classics",
        label: "Classics",
        rule: { kind: "movie", maxYear: 1969, minVoteCount: 50, sort: "rating" },
      },
      {
        id: "new",
        label: "New This Year",
        rule: { kind: "movie", minYear: "current", sort: "popularity" },
      },
    ],
    genreRowsMin: 30,
  },
  documentaries: {
    id: "documentaries",
    label: "Documentaries",
    kind: null,
    documentary: true,
    rows: [
      {
        id: "popular",
        label: "Popular Documentaries",
        rule: { genres: ["Documentary"], sort: "popularity" },
      },
      {
        id: "free-hd",
        label: "Free Documentaries in HD",
        rule: { genres: ["Documentary"], playable: true, qualityLabel: ["HD"], sort: "popularity" },
      },
      {
        id: "science",
        label: "Science & Space",
        rule: { topics: ["science"], playable: true, sort: "popularity" },
      },
      {
        id: "nature",
        label: "Nature & Wildlife",
        rule: {
          genres: ["Documentary"],
          keywords: ["nature", "wildlife", "animals", "ocean"],
          sort: "popularity",
        },
      },
      {
        id: "africa",
        label: "Africa Stories",
        rule: { topics: ["africa"], genres: ["Documentary"], sort: "popularity" },
      },
      {
        id: "history",
        label: "History & Archive Film",
        rule: { topics: ["archive"], playable: true, sort: "popularity" },
      },
      {
        id: "series",
        label: "Documentary Series",
        rule: { kind: "series", genres: ["Documentary"], sort: "popularity" },
      },
      {
        id: "acclaimed",
        label: "Critically Acclaimed Documentaries",
        rule: { genres: ["Documentary"], minRating: 7.5, minVoteCount: 200, sort: "rating" },
      },
    ],
    genreRowsMin: 0,
  },
};
