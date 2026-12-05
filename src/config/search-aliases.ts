// Smarter search vocabulary (BUILD_PLAN Phase 7): hand-curated and easy to extend. Used by
// the export (entity aliases, league membership) and by the query parser (src/lib/search-query.ts).
// Every key is matched on whole words, lower case, accents removed.

/** A phrase that stands for search filters (and/or a rewritten text query). */
export interface AliasRule {
  /** Phrases that trigger the rule ("k-drama", "kdrama", "korean drama"). */
  match: string[];
  /** Text to search for instead (e.g. "epl" → "premier league"). */
  to?: string;
  genres?: string[];
  kind?: "movie" | "series";
  /** Origin country (ISO 3166-1), e.g. "NG" for Nollywood. */
  country?: string;
  documentary?: boolean;
}

export const ALIASES: AliasRule[] = [
  // Sports competitions
  { match: ["epl", "english premier league", "the prem"], to: "premier league" },
  { match: ["ucl", "uefa champions league"], to: "champions league" },
  { match: ["uel"], to: "europa league" },
  {
    match: ["kpl", "kenyan premier league", "fkf premier league", "fkf pl"],
    to: "kenyan premier league",
  },
  { match: ["afcon", "africa cup of nations"], to: "africa cup of nations" },
  { match: ["bal", "basketball africa league"], to: "basketball africa league" },
  { match: ["laliga", "la liga"], to: "laliga" },
  { match: ["seria a"], to: "serie a" },
  { match: ["mma"], to: "mixed martial arts" },
  { match: ["6 nations", "six nations"], to: "six nations" },
  { match: ["sevens", "7s", "svns", "hsbc svns"], to: "world rugby sevens" },
  { match: ["harambee stars", "kenya national team"], to: "harambee stars" },
  // Genres and styles
  { match: ["sci-fi", "scifi", "sci fi", "science fiction"], genres: ["Science Fiction"] },
  {
    match: ["rom-com", "romcom", "rom com", "romantic comedy", "romantic comedies"],
    genres: ["Romance", "Comedy"],
  },
  { match: ["docu", "docs", "docuseries", "documentary", "documentaries"], documentary: true },
  {
    match: ["k-drama", "kdrama", "k drama", "korean drama", "korean dramas", "k-dramas"],
    country: "KR",
    genres: ["Drama"],
    kind: "series",
  },
  { match: ["nollywood", "nigerian films", "nigerian movies"], country: "NG" },
  { match: ["bollywood", "indian films", "indian movies"], country: "IN" },
  { match: ["anime"], genres: ["Animation"], country: "JP" },
  { match: ["cartoons", "cartoon"], genres: ["Animation"] },
  { match: ["true crime"], genres: ["Crime"], documentary: true },
  { match: ["superhero", "superheroes", "marvel movies"], to: "superhero" },
];

/** Genre words (plural and singular) → TMDB genre names. */
export const GENRE_WORDS: Record<string, string> = {
  action: "Action",
  adventure: "Adventure",
  adventures: "Adventure",
  animation: "Animation",
  animated: "Animation",
  comedy: "Comedy",
  comedies: "Comedy",
  crime: "Crime",
  drama: "Drama",
  dramas: "Drama",
  family: "Family",
  fantasy: "Fantasy",
  history: "History",
  historical: "History",
  horror: "Horror",
  horrors: "Horror",
  music: "Music",
  musical: "Music",
  musicals: "Music",
  mystery: "Mystery",
  mysteries: "Mystery",
  romance: "Romance",
  romances: "Romance",
  romantic: "Romance",
  thriller: "Thriller",
  thrillers: "Thriller",
  war: "War",
  western: "Western",
  westerns: "Western",
  reality: "Reality",
  kids: "Kids",
  biopic: "History",
  biopics: "History",
};

export const KIND_WORDS: Record<string, "movie" | "series"> = {
  movie: "movie",
  movies: "movie",
  film: "movie",
  films: "movie",
  series: "series",
  show: "series",
  shows: "series",
  tv: "series",
  "tv shows": "series",
  "tv series": "series",
};

/**
 * Streaming services in Kenya (TMDB/JustWatch provider names) and the words people type.
 * Built-in sources (free videos on this site) use ids starting with "site:".
 */
export const SERVICES: {
  slug: string;
  name: string;
  match: string[];
  provider?: string[];
  site?: "free" | "youtube" | "archive" | "nasa" | "wikimedia";
}[] = [
  {
    slug: "netflix",
    name: "Netflix",
    match: ["netflix"],
    provider: ["Netflix", "Netflix basic with Ads", "Netflix Standard with Ads"],
  },
  {
    slug: "prime-video",
    name: "Prime Video",
    match: ["prime video", "amazon prime", "amazon prime video", "prime"],
    provider: ["Amazon Prime Video", "Amazon Prime Video with Ads", "Amazon Video"],
  },
  { slug: "showmax", name: "Showmax", match: ["showmax"], provider: ["Showmax"] },
  {
    slug: "disney-plus",
    name: "Disney+",
    match: ["disney+", "disney plus", "disneyplus"],
    provider: ["Disney Plus", "Disney+"],
  },
  {
    slug: "apple-tv",
    name: "Apple TV+",
    match: ["apple tv", "apple tv+", "apple tv plus", "appletv"],
    provider: ["Apple TV Plus", "Apple TV+", "Apple TV"],
  },
  { slug: "mubi", name: "MUBI", match: ["mubi"], provider: ["MUBI"] },
  { slug: "free", name: "Free to watch", match: ["free", "free to watch"], site: "free" },
  { slug: "youtube", name: "YouTube", match: ["youtube"], site: "youtube" },
  {
    slug: "internet-archive",
    name: "Internet Archive",
    match: ["archive", "internet archive", "archive.org"],
    site: "archive",
  },
  { slug: "nasa", name: "NASA", match: ["nasa"], site: "nasa" },
  {
    slug: "wikimedia",
    name: "Wikimedia Commons",
    match: ["wikimedia", "wikimedia commons"],
    site: "wikimedia",
  },
];

/**
 * Leagues for "Channels & Leagues": the catalog's league tag plus text mentions of the
 * league's names and teams in titles and descriptions (sport must match).
 */
export const LEAGUES: {
  name: string;
  tag?: string;
  sport: string;
  match: string[];
  exclude?: string[];
  teams?: string[];
}[] = [
  {
    name: "Premier League",
    tag: "Premier League",
    sport: "football",
    match: ["premier league", "epl"],
    // "FKF Premier League" is Kenya's.
    exclude: ["fkf premier league", "kenyan premier league", "kpl", "nsl"],
    teams: [
      "arsenal",
      "aston villa",
      "bournemouth",
      "brentford",
      "brighton",
      "chelsea",
      "crystal palace",
      "everton",
      "fulham",
      "ipswich",
      "leicester",
      "liverpool",
      "man city",
      "manchester city",
      "man united",
      "man utd",
      "manchester united",
      "newcastle",
      "nottingham forest",
      "southampton",
      "tottenham",
      "spurs",
      "west ham",
      "wolves",
      "wolverhampton",
      "leeds united",
      "burnley",
      "sunderland",
    ],
  },
  {
    name: "Kenyan Premier League",
    sport: "football",
    match: ["kenyan premier league", "fkf premier league", "kpl", "fkf pl"],
    teams: [
      "gor mahia",
      "afc leopards",
      "tusker fc",
      "kakamega homeboyz",
      "kariobangi sharks",
      "bandari fc",
      "kcb fc",
      "police fc",
      "shabana",
      "ulinzi stars",
      "sofapaka",
      "nairobi city stars",
      "mathare united",
      "posta rangers",
      "bidco united",
      "murang'a seal",
    ],
  },
  { name: "Champions League", sport: "football", match: ["champions league", "ucl"] },
  {
    name: "Africa Cup of Nations",
    sport: "football",
    match: ["africa cup of nations", "afcon", "totalenergies afcon"],
  },
  { name: "LaLiga", tag: "LaLiga", sport: "football", match: ["laliga", "la liga"] },
  { name: "Serie A", tag: "Serie A", sport: "football", match: ["serie a"] },
  { name: "Bundesliga", tag: "Bundesliga", sport: "football", match: ["bundesliga"] },
  { name: "Ligue 1", tag: "Ligue 1", sport: "football", match: ["ligue 1"] },
  { name: "MLS", tag: "MLS", sport: "football", match: ["mls", "major league soccer"] },
  {
    name: "Harambee Stars",
    tag: "FKF / Harambee Stars",
    sport: "football",
    match: ["harambee stars", "harambee starlets", "fkf"],
  },
  { name: "NBA", tag: "NBA", sport: "basketball", match: ["nba"] },
  {
    name: "Basketball Africa League",
    tag: "BAL",
    sport: "basketball",
    match: ["basketball africa league", "the bal", "bal"],
  },
  { name: "EuroLeague", tag: "EuroLeague", sport: "basketball", match: ["euroleague"] },
  { name: "FIBA", tag: "FIBA", sport: "basketball", match: ["fiba"] },
  { name: "UFC", tag: "UFC", sport: "combat", match: ["ufc"] },
  { name: "PFL", tag: "PFL", sport: "combat", match: ["pfl"] },
  { name: "ONE Championship", tag: "ONE", sport: "combat", match: ["one championship"] },
  { name: "Bellator", tag: "Bellator", sport: "combat", match: ["bellator"] },
  { name: "BKFC", tag: "BKFC", sport: "combat", match: ["bkfc", "bare knuckle"] },
  { name: "Six Nations", tag: "Six Nations", sport: "rugby", match: ["six nations", "6 nations"] },
  {
    name: "World Rugby Sevens",
    tag: "World Rugby / HSBC SVNS",
    sport: "rugby",
    match: ["svns", "sevens", "world rugby sevens"],
  },
  {
    name: "Premiership Rugby",
    tag: "Premiership Rugby",
    sport: "rugby",
    match: ["premiership rugby", "gallagher premiership"],
  },
  {
    name: "United Rugby Championship",
    tag: "URC",
    sport: "rugby",
    match: ["urc", "united rugby championship"],
  },
  {
    name: "Super Rugby Pacific",
    tag: "Super Rugby Pacific",
    sport: "rugby",
    match: ["super rugby"],
  },
];

/** Lower case, accents removed, punctuation → spaces (keeps "+" for "disney+"). */
export function normalizeQuery(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}+'&-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}
