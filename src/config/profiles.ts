import favouritesFile from "../../data/channels.json" with { type: "json" };
import { INGEST_CONFIG } from "./ingest.ts";
import { PROFILE_META } from "./profile-meta.ts";
import type {
  Audience,
  Profile,
  ProfileId,
  Row,
  RowFilter,
  RowRule,
  Taste,
  Theme,
} from "../lib/types.ts";

const LIMIT = INGEST_CONFIG.targetPerRow;

/** Builds a rule with the default limit and popularity sort. */
function rule(r: Partial<RowRule> & Pick<RowRule, "sort">): RowRule {
  return { limit: LIMIT, ...r };
}

function ruleRow(id: string, label: string, profile: Row["profile"], r: RowRule): Row {
  return { id, label, profile, source: { type: "rule", rule: r } };
}

/** Teen / coming-of-age TMDB keywords (a title needs at least one). */
const TEEN_KEYWORDS = [
  "teenager",
  "high school",
  "coming of age",
  "teen drama",
  "teen romance",
  "teen comedy",
  "teen movie",
  "high school student",
  "high school romance",
  "teenage girl",
  "teenage boy",
  "teenage romance",
  "teenage love",
  "adolescence",
];

const NOT_FANTASY = ["Fantasy", "Science Fiction", "Sci-Fi & Fantasy"];

// ---------------------------------------------------------------------------
// Recommender profiles: Maurice and RGee (NEXT_STEPS §7)
// Their homes suggest the most captivating titles in their tastes on ANY service, ranked by
// captivationScore (src/lib/rules.ts). No generic rows, no free-first rule.
// ---------------------------------------------------------------------------

/**
 * Who the recommender rows are for (§8.2): English, plus other languages only when the title
 * streams in Kenya or plays free here. Anime, K-drama and kids' animation stay in Explore.
 */
const AUDIENCE: Audience = {
  languages: ["en"],
  allowKenyaAvailable: true,
  excludeKinds: ["anime", "k-drama", "kids-animation"],
};

/** Quality bar for taste rows (tunable): rating and minimum votes per kind. */
export const QUALITY = { minRating: 7.0, movieVotes: 300, seriesVotes: 200 };
/** Hidden gems may have fewer votes, but not a lower rating. */
const GEM_QUALITY = { minRating: 7.0, movieVotes: 40, seriesVotes: 25, maxVotes: 1500 };
const ACCLAIMED = { minRating: 8.0, movieVotes: 1000, seriesVotes: 500, strict: true };
const NEW_QUALITY = { minRating: 7.0, movieVotes: 40, seriesVotes: 25 };

/**
 * Case-of-the-week procedurals never in RGee's feed (§6.3; whole feed since 5 Dec). Maurice
 * (5 Dec): the ban targets case-of-the-week shows (ER, CSI, Law & Order), NOT soapy hospital /
 * relationship dramas (Grey's Anatomy, Private Practice, Call the Midwife, Suits...). TMDB
 * gives Grey's and Chicago Med the same keywords (hospital, doctor, medical drama), so the
 * medical ones are named here; keywords below only catch explicit procedural markers.
 */
const PROCEDURAL_TITLES = [
  // Medical, case of the week
  "ER",
  "Holby City",
  "Casualty",
  "Chicago Med",
  "The Good Doctor",
  "Doctors",
  "New Amsterdam",
  "The Pitt",
  "Code Black",
  "The Resident",
  "House",
  "The Trauma Code: Heroes on Call",
  // Police, crime, first responders
  "Chicago Fire",
  "Chicago P.D.",
  "9-1-1",
  "Emergency!",
  "CSI: Crime Scene Investigation",
  "CSI: Miami",
  "CSI: NY",
  "CSI: Vegas",
  "Law & Order",
  "Law & Order: Special Victims Unit",
  "Law & Order: Criminal Intent",
  "Law & Order: Organized Crime",
  "NCIS",
  "NCIS: Los Angeles",
  "NCIS: New Orleans",
  "Criminal Minds",
  "Bones",
  "Castle",
  "The Mentalist",
  "Hawaii Five-0",
  "Hawaii Five-O",
  "Cops",
];

/** Explicit procedural markers only (no "hospital", "doctor", "lawyer"...: see above). */
const PROCEDURAL_KEYWORDS = [
  "procedural",
  "police procedural",
  "medical procedural",
  "procedural drama",
  "crime investigation",
  "criminal investigation",
  "murder investigation",
  "crime scene investigation",
  "forensic",
  "forensic science",
  "fbi",
];

interface RecommenderSpec {
  id: "maurice" | "rgee";
  name: string;
  taste: Taste;
  /** The profile's own taste rows (rules without quality bar / sort: added here). */
  tasteRows: { id: string; label: string; rule: Partial<RowRule> }[];
  /** Seeds that get a "Because you liked <seed>" row. */
  becauseSeeds: string[];
  /** Per-profile override of the default AUDIENCE (e.g. to opt in to K-drama). */
  audience?: Audience;
  /** Extra sub-genre rows for the endless feed (§8.1). */
  themes: Theme[];
}

function recommenderRows(spec: RecommenderSpec): Row[] {
  const p = spec.id;
  const genres = Object.keys(spec.taste.genres);
  const taste = (r: Partial<RowRule>, quality = QUALITY): RowRule =>
    rule({ ...r, qualityBar: quality, localOnly: true, sort: "captivation" });
  // "Your genres" rows: any taste genre, but the title must match the taste strongly enough.
  const anyGenre = { genres, genreMode: "any" as const, minTasteMatch: 0.8 };
  return [
    ruleRow(
      "top-picks",
      `Top Picks for ${spec.name}`,
      p,
      taste({
        any: spec.tasteRows.map((r) => ({ ...r.rule, sort: "popularity" as const, limit: LIMIT })),
      }),
    ),
    ...spec.tasteRows.map((r) => ruleRow(r.id, r.label, p, taste(r.rule))),
    ...spec.becauseSeeds.map((seed) =>
      ruleRow(
        `because-${seed.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        `Because you liked ${seed}`,
        p,
        taste({ similarToSeeds: [seed] }, { minRating: 6.8, movieVotes: 100, seriesVotes: 60 }),
      ),
    ),
    ruleRow(
      "acclaimed-yours",
      "Critically Acclaimed in Your Genres",
      p,
      taste(anyGenre, ACCLAIMED),
    ),
    ruleRow("gems-yours", "Hidden Gems in Your Genres", p, taste(anyGenre, GEM_QUALITY)),
    ruleRow(
      "new-trending-yours",
      "New & Trending in Your Genres",
      p,
      taste(
        {
          ...anyGenre,
          any: [
            { trending: true, sort: "popularity", limit: LIMIT },
            { minYear: "current", sort: "popularity", limit: LIMIT },
          ],
        },
        NEW_QUALITY,
      ),
    ),
    ruleRow(
      "binge-worthy-yours",
      "Binge-Worthy Series",
      p,
      taste(
        { ...anyGenre, kind: "series", lengthBucket: ["few", "long-running"] },
        { minRating: 7.5, movieVotes: 0, seriesVotes: 300 },
      ),
    ),
  ];
}

const MAURICE: RecommenderSpec = {
  id: "maurice",
  name: "Maurice",
  taste: {
    avoidGenres: ["Kids", "Family", "Reality", "Soap", "Talk"],
    genres: {
      Thriller: 0.6,
      Mystery: 0.6,
      Crime: 0.4,
      "Sci-Fi & Fantasy": 0.5,
      "Science Fiction": 0.4,
      Fantasy: 0.4,
      "War & Politics": 0.4,
      History: 0.3,
      Drama: 0.25,
      Documentary: 0.3,
    },
    keywords: {
      "psychological thriller": 0.7,
      "serial killer": 0.4,
      "twist ending": 0.4,
      conspiracy: 0.4,
      "time travel": 0.6,
      "time loop": 0.6,
      "parallel world": 0.5,
      dystopia: 0.3,
      medieval: 0.4,
      "political intrigue": 0.6,
      kingdom: 0.3,
      "mind bending": 0.5,
    },
    seeds: [
      "Gone Girl",
      "Shutter Island",
      "Prisoners",
      "Mindhunter",
      "You",
      "Game of Thrones",
      "House of the Dragon",
      "The Witcher",
      "Vikings",
      "The Last Kingdom",
      "Dark",
      "1899",
      "Severance",
      "Stranger Things",
      "Westworld",
    ],
  },
  tasteRows: [
    {
      id: "psychological-thrillers",
      label: "Psychological Thrillers",
      rule: {
        any: [
          { kind: "movie", genres: ["Thriller", "Mystery"], sort: "popularity", limit: LIMIT },
          { kind: "series", genres: ["Mystery", "Crime"], sort: "popularity", limit: LIMIT },
          { keywords: ["psychological thriller"], sort: "popularity", limit: LIMIT },
          {
            similarToSeeds: ["Gone Girl", "Shutter Island", "Prisoners", "Mindhunter", "You"],
            sort: "popularity",
            limit: LIMIT,
          },
        ],
      },
    },
    {
      id: "epic-fantasy",
      label: "Epic Fantasy & Political Drama",
      rule: {
        any: [
          {
            kind: "series",
            genres: ["Sci-Fi & Fantasy", "Drama"],
            sort: "popularity",
            limit: LIMIT,
          },
          { kind: "series", genres: ["War & Politics"], sort: "popularity", limit: LIMIT },
          {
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
      },
    },
    {
      id: "mind-bending-mysteries",
      label: "Mind-Bending Mysteries",
      rule: {
        any: [
          {
            kind: "series",
            genres: ["Mystery", "Sci-Fi & Fantasy"],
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
      },
    },
    { id: "documentaries", label: "Documentaries", rule: { genres: ["Documentary"] } },
  ],
  becauseSeeds: ["Game of Thrones", "Dark", "Gone Girl"],
  themes: [
    { label: "Twisty Time-Travel Stories", keywords: ["time travel", "time loop", "time paradox"] },
    {
      label: "Royal Courts & Power Struggles",
      keywords: [
        "political intrigue",
        "kingdom",
        "royalty",
        "monarchy",
        "royal court",
        "throne",
        "power struggle",
      ],
    },
    { label: "Serial Killer Thrillers", keywords: ["serial killer", "psychopath", "murderer"] },
    {
      label: "Conspiracy Thrillers",
      keywords: ["conspiracy", "cover-up", "government conspiracy", "whistleblower"],
    },
    { label: "Twist Endings", keywords: ["twist ending", "plot twist", "unreliable narrator"] },
    {
      label: "Dystopian Futures",
      keywords: ["dystopia", "post-apocalyptic future", "totalitarianism"],
    },
    {
      label: "Parallel Worlds & Alternate Realities",
      keywords: ["parallel world", "alternate reality", "multiverse", "alternate history"],
    },
    { label: "Heists & Cons", keywords: ["heist", "con artist", "bank robbery", "robbery"] },
    { label: "Spy Games", keywords: ["spy", "espionage", "secret agent", "cia", "mi6"] },
    {
      label: "Vikings, Knights & Medieval Wars",
      keywords: ["medieval", "vikings", "knight", "middle ages", "england"],
      genres: ["War & Politics", "History", "Drama", "Action & Adventure", "War"],
    },
    {
      label: "Detective Mysteries",
      keywords: ["detective", "investigation", "whodunit", "murder mystery"],
      genres: ["Mystery", "Crime"],
    },
    { label: "Survival Stories", keywords: ["survival", "stranded", "wilderness"] },
    {
      label: "Mind Games",
      keywords: ["manipulation", "mind control", "obsession", "psychological"],
    },
    {
      label: "True Crime Documentaries",
      keywords: ["true crime", "serial killer", "murder"],
      genres: ["Documentary"],
    },
    {
      label: "Space & Sci-Fi Epics",
      keywords: ["space", "outer space", "space travel", "alien", "artificial intelligence"],
    },
    {
      label: "Dark Family Secrets",
      keywords: ["family secrets", "small town", "disappearance", "missing person"],
    },
  ],
};

// ---------------------------------------------------------------- RGee (BUILD_PLAN Profile 2)

/** Sub-rule of an `any` union (default sort/limit; only the filters matter). */
const sub = (r: Partial<RowRule>): RowRule => ({ sort: "popularity", limit: LIMIT, ...r });

/** RGee's African stories: titles from Kenya, Nigeria and South Africa (BUILD_PLAN Profile 2). */
const AFRICAN_COUNTRIES = ["KE", "NG", "ZA"];
/** Setting keywords, only where a theme needs a story hook ("Nollywood Romance"). */
const NOLLYWOOD_KEYWORDS = ["nollywood", "nigeria", "nigerian", "lagos", "lagos, nigeria"];
const AFRICAN_LANGUAGES = ["sw", "yo", "ig", "ha", "zu", "xh", "af", "am"];
/**
 * "African": TMDB origin country KE / NG / ZA, an African original language, or the Africa
 * YouTube channels' topic. (Setting keywords alone picked up Hollywood films set in Africa.)
 */
const AFRICAN: RowFilter = {
  any: [
    sub({ originCountries: AFRICAN_COUNTRIES }),
    ...AFRICAN_LANGUAGES.map((l) => sub({ originalLanguage: l })),
    sub({ topics: ["africa"] }),
  ],
};

const CAMPUS_KEYWORDS = [
  "college",
  "university",
  "campus",
  "college student",
  "university student",
  "college life",
  "sorority",
  "fraternity",
  "dormitory",
  "freshman",
  "young adult",
  "roommate",
];

/** Relationship, lifestyle and celebrity reality (not wrestling, cooking or game shows). */
const REALITY_KEYWORDS = [
  "dating",
  "dating show",
  "reality dating",
  "relationship",
  "love",
  "marriage",
  "wedding",
  "celebrity",
  "celebrities",
  "lifestyle",
  "housewife",
  "housewives",
  "socialite",
  "wealth",
  "rich",
  "fashion",
  "influencer",
  "family",
];
const NOT_REALITY_KEYWORDS = [
  "wrestling",
  "professional wrestling",
  "cooking",
  "cooking competition",
  "food",
  "game show",
  "quiz show",
  "paranormal",
  "treasure hunting",
  "car",
  "fishing",
];

const ROMCOM_KEYWORDS = ["romantic comedy", "romcom", "feel-good", "feel good", "slow burn"];

const RGEE: RecommenderSpec = {
  id: "rgee",
  name: "RGee",
  // No case-of-the-week procedurals anywhere in her feed (Maurice, 2026-12-05); soapy
  // hospital / relationship dramas are fine. Grey's Anatomy (a seed) is always kept.
  audience: {
    ...AUDIENCE,
    excludeKeywords: PROCEDURAL_KEYWORDS,
    excludeTitles: PROCEDURAL_TITLES,
    keepTitles: ["Grey's Anatomy"],
    // English and Swahili. Korean only in the K-Dramas and Romance rows (allowKinds there).
    // Other languages still pass when the title streams in Kenya (e.g. the seed Elite).
    languages: ["en", "sw"],
  },
  taste: {
    avoidGenres: ["Horror", "Crime", "War", "War & Politics", "Western", "Documentary"],
    genres: { Soap: 0.7, Romance: 0.6, Drama: 0.45, Reality: 0.4, Comedy: 0.3, Family: 0.25 },
    keywords: {
      "soap opera": 0.6,
      melodrama: 0.4,
      "family drama": 0.5,
      "love triangle": 0.5,
      romance: 0.4,
      "teen drama": 0.6,
      "teen romance": 0.6,
      teenager: 0.5,
      "high school": 0.5,
      "coming of age": 0.5,
      college: 0.5,
      university: 0.5,
      campus: 0.5,
      "romantic comedy": 0.5,
      dating: 0.3,
      friendship: 0.2,
    },
    seeds: [
      "Grey's Anatomy",
      "Gossip Girl",
      "Bridgerton",
      "Riverdale",
      "Virgin River",
      "To All the Boys I've Loved Before",
      "The Kissing Booth",
      "Mean Girls",
      "Never Have I Ever",
      "Outer Banks",
      "Grown-ish",
      "Ginny & Georgia",
      "Elite",
      "Blood & Water",
      "Shanty Town",
      "Young, Famous & African",
      "The Wedding Party",
      "Real Housewives of Nairobi",
      "Love Is Blind",
    ],
    // Boost African titles and titles on Kenyan services (Showmax, Netflix KE, Prime KE).
    boosts: [{ filter: AFRICAN, amount: 0.5 }],
    kenyaBoost: 0.3,
    // African and reality titles have fewer TMDB votes: 6.3+ with 50+ votes is enough.
    lowerBar: {
      filter: { any: [sub(AFRICAN), sub({ genres: ["Reality"] })] },
      minRating: 6.3,
      movieVotes: 50,
      seriesVotes: 50,
    },
  },
  tasteRows: [
    {
      id: "soapy-dramas",
      label: "Soapy Dramas",
      rule: {
        // Soaps, romance and family drama only: no fantasy/sci-fi, crime, action, cartoons,
        // and never medical / police / crime procedurals (§6.3), whatever TMDB recommends.
        excludeGenres: [
          ...NOT_FANTASY,
          "Crime",
          "Action & Adventure",
          "War & Politics",
          "Animation",
          "Kids",
        ],
        excludeKeywords: PROCEDURAL_KEYWORDS,
        // Manual overrides (names or ids) for anything the rules miss.
        excludeTitles: PROCEDURAL_TITLES,
        any: [
          { kind: "series", genres: ["Soap"], sort: "popularity", limit: LIMIT },
          {
            kind: "series",
            keywords: [
              "soap opera",
              "melodrama",
              "melodramatic",
              "family drama",
              "love triangle",
              "secret",
              "adultery",
              "romance",
            ],
            sort: "popularity",
            limit: LIMIT,
          },
          { kind: "movie", genres: ["Drama", "Romance"], sort: "popularity", limit: LIMIT },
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
      },
    },
    {
      id: "teen-movies-series",
      label: "Teen Movies & Series",
      rule: {
        // Every title must carry a teen keyword (keeps out ER, Lost, Hawaii Five-0...).
        keywords: TEEN_KEYWORDS,
        excludeGenres: ["Crime", "Horror", "Animation", "Kids"],
        any: [
          {
            genres: ["Romance", "Comedy", "Drama", "Family"],
            genreMode: "any",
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
      },
    },
    {
      id: "campus-life",
      label: "Campus Life & Young Adults",
      rule: {
        excludeGenres: [...NOT_FANTASY, "Horror", "Animation", "Kids", "Documentary"],
        any: [
          sub({
            keywords: CAMPUS_KEYWORDS,
            genres: ["Drama", "Comedy", "Romance"],
            genreMode: "any",
          }),
          sub({
            similarToSeeds: [
              "Grown-ish",
              "Ginny & Georgia",
              "Elite",
              "Never Have I Ever",
              "Gossip Girl",
            ],
          }),
        ],
      },
    },
    {
      id: "african-stories",
      label: "African Stories",
      rule: {
        ...AFRICAN,
        genres: ["Drama", "Romance", "Comedy", "Reality", "Soap", "Family"],
        genreMode: "any",
        // Stories from Africa, not Hollywood war / adventure films set there.
        excludeGenres: [
          "Documentary",
          "News",
          "Talk",
          "Animation",
          "Kids",
          "War",
          "War & Politics",
          "History",
          "Action",
          "Action & Adventure",
          "Adventure",
          "Thriller",
          "Crime",
          "Western",
        ],
      },
    },
    {
      id: "romance-romcoms",
      label: "Romance & Rom-Coms",
      rule: {
        // Korean romance is mixed in here (and in K-Dramas), nowhere else.
        allowKinds: ["k-drama"],
        excludeGenres: [...NOT_FANTASY, "Horror", "Crime", "War", "Animation", "Kids"],
        any: [
          sub({ kind: "movie", genres: ["Romance", "Comedy"] }),
          sub({ genres: ["Romance"], keywords: ROMCOM_KEYWORDS }),
          // TMDB has no Romance genre for TV: romance keywords instead.
          sub({
            kind: "series",
            genres: ["Comedy", "Drama"],
            genreMode: "any",
            keywords: ["romantic comedy", "romance"],
          }),
        ],
      },
    },
    {
      id: "reality-tv",
      label: "Reality TV",
      rule: {
        kind: "series",
        genres: ["Reality"],
        excludeKeywords: NOT_REALITY_KEYWORDS,
        any: [
          sub({ keywords: REALITY_KEYWORDS }),
          sub({
            similarToSeeds: [
              "Young, Famous & African",
              "Real Housewives of Nairobi",
              "Love Is Blind",
            ],
          }),
        ],
      },
    },
    {
      id: "k-dramas",
      label: "K-Dramas",
      rule: {
        allowKinds: ["k-drama"],
        kind: "series",
        originalLanguage: "ko",
        excludeGenres: [
          ...NOT_FANTASY,
          "Crime",
          "Action & Adventure",
          "War & Politics",
          "Animation",
          "Kids",
        ],
        // Romance and campus dramas only.
        keywords: [
          "romance",
          "romantic comedy",
          "love",
          "first love",
          "love triangle",
          "high school",
          "college",
          "university",
          "campus",
        ],
      },
    },
  ],
  becauseSeeds: ["Bridgerton", "Gossip Girl", "To All the Boys I've Loved Before"],
  // The endless feed draws mainly from the first five (BUILD_PLAN Profile 2).
  themes: [
    {
      label: "Campus Love Stories",
      keywords: CAMPUS_KEYWORDS,
      genres: ["Romance", "Drama", "Comedy"],
    },
    {
      label: "Nollywood Romance",
      keywords: NOLLYWOOD_KEYWORDS,
      originCountries: ["NG"],
      genres: ["Romance", "Drama", "Comedy"],
    },
    {
      label: "Binge-Worthy African Series",
      keywords: [],
      originCountries: AFRICAN_COUNTRIES,
      kind: "series",
    },
    { label: "Feel-Good Rom-Coms", keywords: ROMCOM_KEYWORDS, genres: ["Romance", "Comedy"] },
    {
      label: "Drama-Filled Reality",
      keywords: REALITY_KEYWORDS,
      genres: ["Reality"],
      kind: "series",
    },
    {
      label: "Slow-Burn Romance",
      keywords: [
        "slow burn",
        "unrequited love",
        "forbidden love",
        "love at first sight",
        "star crossed lovers",
      ],
    },
    {
      label: "High-School Drama",
      keywords: ["high school", "high school student", "teenager", "teen drama"],
    },
    {
      label: "Friends to Lovers",
      keywords: ["friends to lovers", "best friend", "friendship"],
      genres: ["Romance", "Comedy", "Drama"],
    },
    {
      label: "Royal Romance",
      keywords: ["royalty", "prince", "princess", "queen", "royal family", "regency"],
    },
    { label: "Love Triangles", keywords: ["love triangle", "jealousy", "infidelity", "adultery"] },
    {
      label: "Family Sagas",
      keywords: [
        "family drama",
        "family relationships",
        "siblings",
        "mother daughter relationship",
      ],
    },
    { label: "Summer Romance", keywords: ["summer", "beach", "summer vacation", "summer love"] },
    {
      label: "Period Romance",
      keywords: ["period drama", "19th century", "costume drama", "victorian england", "regency"],
    },
    {
      label: "Rich Kids & Scandals",
      keywords: ["wealth", "rich", "upper class", "scandal", "secret"],
    },
    {
      label: "Coming-of-Age Stories",
      keywords: ["coming of age", "growing up", "first love", "adolescence"],
    },
    { label: "Wedding Season", keywords: ["wedding", "marriage", "bride", "engagement"] },
    {
      label: "Small-Town Love",
      keywords: ["small town", "hometown", "return to hometown"],
      genres: ["Romance", "Drama"],
    },
    {
      label: "Mean Girls & Popularity",
      keywords: ["popularity", "bullying", "high school", "prom"],
    },
    {
      label: "Tearjerkers",
      keywords: ["terminal illness", "grief", "tragic love", "cancer"],
      genres: ["Romance", "Drama"],
    },
  ],
};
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
    "free-picks",
    "Free Picks",
    "explore",
    rule({
      playable: true,
      // Matched titles with decent ratings, plus anything free in HD.
      any: [
        { minRating: 6, minVoteCount: 20, sort: "popularity", limit: LIMIT },
        { qualityLabel: ["HD"], sort: "popularity", limit: LIMIT },
      ],
      sort: "popularity",
    }),
  ),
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

/**
 * "More from <channel>" rows for the favourite docs channels (data/channels.json), one per
 * profile the channel is offered to. (Sports channels get theirs on the Sports page.)
 */
function favouriteRows(profile: ProfileId): Row[] {
  return (
    favouritesFile.channels as {
      name: string;
      channelId?: string;
      section: string;
      profiles: string[];
    }[]
  )
    .filter((c) => c.section === "docs" && c.channelId && c.profiles.includes(profile))
    .map((c) =>
      ruleRow(
        `channel-${c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        `More from ${c.name}`,
        profile,
        rule({ channels: [c.channelId!], playable: true, sort: "newest" }),
      ),
    );
}

export const PROFILES: Record<ProfileId, Profile> = {
  maurice: {
    ...PROFILE_META.maurice,
    rows: [...recommenderRows(MAURICE), ...favouriteRows("maurice")],
    taste: MAURICE.taste,
    audience: MAURICE.audience ?? AUDIENCE,
    themes: MAURICE.themes,
  },
  rgee: {
    ...PROFILE_META.rgee,
    rows: recommenderRows(RGEE),
    taste: RGEE.taste,
    audience: RGEE.audience ?? AUDIENCE,
    themes: RGEE.themes,
  },
  explore: {
    ...PROFILE_META.explore,
    rows: [
      ...EXPLORE_MIXED_ROWS,
      ...EXPLORE_MOVIE_ROWS,
      ...EXPLORE_TV_ROWS,
      ...favouriteRows("explore"),
    ],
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
