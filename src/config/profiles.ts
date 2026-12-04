import type { Profile, ProfileId, Row } from "@/lib/types";

/** Maurice will supply the real name; change it here only. */
export const PARTNER_DISPLAY_NAME = "Partner";

const TASTE_LIMIT = 40;

export const PROFILES: Record<ProfileId, Profile> = {
  maurice: {
    id: "maurice",
    displayName: "Maurice",
    avatar: "🎬",
    accent: "#e50914",
    tastes: [
      {
        id: "psychological-thrillers",
        label: "Psychological Thrillers",
        limit: TASTE_LIMIT,
        seeds: ["Gone Girl", "Shutter Island", "Prisoners", "Mindhunter", "You"],
        queries: [
          { mediaType: "movie", genres: [53, 9648], genreMode: "and", keywords: [] },
          {
            mediaType: "movie",
            genres: [53],
            genreMode: "or",
            keywords: ["psychological thriller"],
          },
          { mediaType: "tv", genres: [9648, 80], genreMode: "and", keywords: [] },
          { mediaType: "tv", genres: [9648, 18], genreMode: "and", keywords: [] },
          { mediaType: "tv", genres: [], genreMode: "or", keywords: ["psychological thriller"] },
        ],
      },
      {
        id: "epic-fantasy",
        label: "Epic Fantasy & Political Drama",
        limit: TASTE_LIMIT,
        seeds: [
          "Game of Thrones",
          "House of the Dragon",
          "The Witcher",
          "Vikings",
          "The Last Kingdom",
        ],
        queries: [
          { mediaType: "tv", genres: [10765, 18], genreMode: "and", keywords: [] },
          { mediaType: "tv", genres: [10768], genreMode: "or", keywords: [] },
          {
            mediaType: "tv",
            genres: [],
            genreMode: "or",
            keywords: ["medieval", "political intrigue", "kingdom"],
          },
        ],
      },
      {
        id: "mind-bending-mysteries",
        label: "Mind-Bending Mysteries",
        limit: TASTE_LIMIT,
        seeds: ["Dark", "1899", "Severance", "Stranger Things", "Westworld"],
        queries: [
          { mediaType: "tv", genres: [9648, 10765], genreMode: "and", keywords: [] },
          {
            mediaType: "tv",
            genres: [],
            genreMode: "or",
            keywords: ["time travel", "time loop", "parallel world"],
          },
        ],
      },
      {
        id: "documentaries",
        label: "Documentaries",
        limit: TASTE_LIMIT,
        seeds: [],
        queries: [
          { mediaType: "movie", genres: [99], genreMode: "or", keywords: [] },
          { mediaType: "tv", genres: [99], genreMode: "or", keywords: [] },
        ],
      },
    ],
  },
  partner: {
    id: "partner",
    displayName: PARTNER_DISPLAY_NAME,
    avatar: "🍿",
    accent: "#d946ef",
    tastes: [
      {
        id: "soapy-dramas",
        label: "Soapy Dramas",
        limit: TASTE_LIMIT,
        seeds: ["Grey's Anatomy", "Gossip Girl", "Bridgerton", "Riverdale", "Virgin River"],
        queries: [
          { mediaType: "tv", genres: [10766, 18], genreMode: "or", keywords: [] },
          {
            mediaType: "tv",
            genres: [],
            genreMode: "or",
            keywords: ["family drama", "love triangle", "secret"],
          },
          { mediaType: "movie", genres: [18, 10749], genreMode: "and", keywords: [] },
        ],
      },
      {
        id: "teen-movies-series",
        label: "Teen Movies & Series",
        limit: TASTE_LIMIT,
        seeds: [
          "To All the Boys I've Loved Before",
          "The Kissing Booth",
          "Mean Girls",
          "Never Have I Ever",
          "Outer Banks",
        ],
        queries: [
          {
            mediaType: "movie",
            genres: [10749, 35, 18],
            genreMode: "or",
            keywords: ["teenager", "high school", "coming of age"],
          },
          {
            mediaType: "tv",
            genres: [18, 35],
            genreMode: "or",
            keywords: ["teenager", "high school", "coming of age"],
          },
        ],
      },
    ],
  },
};

export const PROFILE_IDS = Object.keys(PROFILES) as ProfileId[];

/**
 * Rows shared by both profiles. Trending / free / documentaries are built at
 * ingestion (data/rows.json); "continue-watching" and "my-list" are computed
 * in the browser from localStorage (Phase 8).
 */
export const SHARED_ROWS: Pick<Row, "id" | "label" | "profile">[] = [
  { id: "trending", label: "Trending This Week", profile: "shared" },
  { id: "free-to-watch", label: "Free to Watch Now", profile: "shared" },
  { id: "documentaries-shared", label: "Documentaries", profile: "shared" },
  { id: "continue-watching", label: "Continue Watching", profile: "shared" },
  { id: "my-list", label: "My List", profile: "shared" },
];
