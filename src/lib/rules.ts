import type { RowRule, Title } from "./types.ts";

export interface RuleContext {
  /** Current year, for `minYear: "current"`. */
  currentYear: number;
  /**
   * Seed name -> title ids that count as "similar": the seed itself plus the titles
   * TMDB recommends for it. Built at ingestion (seeds are resolved by search).
   */
  seedSimilar: Record<string, string[]>;
  /** Title ids with at least one Kenya (KE) watch provider. */
  kenyaIds?: Set<string>;
}

/** True if a title can be played in-site. */
export function isPlayable(t: Title): boolean {
  return t.primarySource.type !== "external";
}

const MATURE_KEYWORDS = new Set([
  "nudity",
  "eroticism",
  "sexploitation",
  "softcore",
  "pornography",
  "erotic movie",
  "female nudity",
  "male nudity",
]);
// Unmatched Archive uploads have no keywords: check their title and description instead.
const MATURE_TEXT =
  /\b(sexploitation|softcore|erotica?|xxx|porn\w*|nudie|nudist|nude|naked|stag films?|striptease|burlesque|grindhouse)\b/i;

/**
 * Explicit or exploitation content: kept in the catalog (search, title pages) but out of
 * rows, heroes and browse grids, so it never fronts a page.
 */
export function isMature(t: Title): boolean {
  if (t.keywords.some((k) => MATURE_KEYWORDS.has(k.toLowerCase()))) return true;
  // Text check only for uploads TMDB couldn't match (so "The Naked Gun" etc. are safe).
  return t.tmdbId === null && MATURE_TEXT.test(`${t.title} ${t.overview}`);
}

function matchesOne(t: Title, r: RowRule, ctx: RuleContext): boolean {
  if (r.kind && t.kind !== r.kind) return false;
  if (r.genres && r.genres.length > 0) {
    const has = (g: string): boolean => t.genres.includes(g);
    if (!(r.genreMode === "any" ? r.genres.some(has) : r.genres.every(has))) return false;
  }
  if (r.excludeGenres?.some((g) => t.genres.includes(g))) return false;
  if (r.localOnly) {
    const local =
      t.originalLanguage === "en" ||
      ctx.kenyaIds?.has(t.id) ||
      (isPlayable(t) && t.originalLanguage === null);
    if (!local) return false;
  }
  if (r.keywords && r.keywords.length > 0) {
    const kw = new Set(t.keywords.map((k) => k.toLowerCase()));
    if (!r.keywords.some((k) => kw.has(k.toLowerCase()))) return false;
  }
  if (r.topics && !r.topics.some((x) => t.topics.includes(x))) return false;
  if (r.collections && !r.collections.some((x) => t.collections.includes(x))) return false;
  if (r.decade && (t.decade === null || !r.decade.includes(t.decade))) return false;
  if (r.lengthBucket && (t.lengthBucket === null || !r.lengthBucket.includes(t.lengthBucket)))
    return false;
  if (r.originalLanguage && t.originalLanguage !== r.originalLanguage) return false;
  if (r.qualityLabel && (t.qualityLabel === null || !r.qualityLabel.includes(t.qualityLabel)))
    return false;
  if (r.playable !== undefined && isPlayable(t) !== r.playable) return false;
  if (r.minYear !== undefined) {
    const min = r.minYear === "current" ? ctx.currentYear : r.minYear;
    if (t.year === null || t.year < min) return false;
  }
  if (r.maxYear !== undefined && (t.year === null || t.year > r.maxYear)) return false;
  if (r.minRating !== undefined && (t.rating === null || t.rating < r.minRating)) return false;
  if (r.minVoteCount !== undefined && t.voteCount < r.minVoteCount) return false;
  if (r.maxPopularity !== undefined && t.popularity > r.maxPopularity) return false;
  if (r.trending && t.trendingRank === null) return false;
  if (r.similarToSeeds && r.similarToSeeds.length > 0) {
    if (!r.similarToSeeds.some((s) => ctx.seedSimilar[s]?.includes(t.id))) return false;
  }
  return true;
}

/** Does the title satisfy the rule's filters (ignores sort and limit)? */
export function matchesRule(t: Title, r: RowRule, ctx: RuleContext): boolean {
  if (!matchesOne(t, r, ctx)) return false;
  if (r.any && r.any.length > 0) return r.any.some((sub) => matchesRule(t, sub, ctx));
  return true;
}

function compare(a: Title, b: Title, sort: RowRule["sort"]): number {
  switch (sort) {
    case "popularity":
      return b.popularity - a.popularity;
    case "rating":
      return (b.rating ?? -1) - (a.rating ?? -1) || b.voteCount - a.voteCount;
    case "newest":
      return (b.releaseDate ?? `${b.year ?? 0}`).localeCompare(a.releaseDate ?? `${a.year ?? 0}`);
    case "oldest":
      return (a.releaseDate ?? `${a.year ?? 9999}`).localeCompare(
        b.releaseDate ?? `${b.year ?? 9999}`,
      );
    case "title":
      return a.title.localeCompare(b.title);
    case "trending":
      return (a.trendingRank ?? 1e9) - (b.trendingRank ?? 1e9);
  }
}

/** All titles matching the rule, sorted. Pass `limit` to override the rule's own limit. */
export function resolveRule(
  titles: Title[],
  rule: RowRule,
  ctx: RuleContext,
  limit: number = rule.limit,
): Title[] {
  return titles
    .filter((t) => matchesRule(t, rule, ctx))
    .sort((a, b) => compare(a, b, rule.sort))
    .slice(0, limit);
}
