import type { Audience, ExcludableKind, RowFilter, RowRule, Taste, Title } from "./types.ts";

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
  /** Recommender profile tastes, for the "captivation" sort. */
  taste?: Taste;
  /** Recommender profiles: allowed languages and excluded kinds, applied to every row. */
  audience?: Audience;
}

/** Anime: Japanese/Chinese animation, or TMDB's "anime" keyword. */
export function isAnime(t: Title): boolean {
  if (t.keywords.some((k) => k.toLowerCase() === "anime")) return true;
  return (
    t.genres.includes("Animation") && (t.originalLanguage === "ja" || t.originalLanguage === "zh")
  );
}

/** Animation for children: animated and Family / Kids. */
export function isKidsAnimation(t: Title): boolean {
  return (
    t.genres.includes("Animation") && (t.genres.includes("Family") || t.genres.includes("Kids"))
  );
}

const KIND_TESTS: Record<ExcludableKind, (t: Title) => boolean> = {
  anime: isAnime,
  "k-drama": (t) => t.originalLanguage === "ko",
  "kids-animation": isKidsAnimation,
};

/** True if a title fits a recommender profile's audience settings (§8.2). */
export function fitsAudience(
  t: Title,
  a: Audience,
  ctx: RuleContext,
  allowKinds: ExcludableKind[] = [],
): boolean {
  // Sports stay out of the recommender homes (Maurice, RGee) unless they opt in later (6c).
  if (t.sport) return false;
  if (a.excludeKinds.some((k) => !allowKinds.includes(k) && KIND_TESTS[k](t))) return false;
  const named = (list?: string[]): boolean =>
    !!list?.some((x) => x === t.id || x.toLowerCase() === t.title.toLowerCase());
  if (named(a.excludeTitles)) return false;
  if (a.excludeKeywords?.length && !named(a.keepTitles)) {
    const kw = new Set(t.keywords.map((k) => k.toLowerCase()));
    if (a.excludeKeywords.some((k) => kw.has(k))) return false;
  }
  if (t.originalLanguage === null) return isPlayable(t) || !!ctx.kenyaIds?.has(t.id);
  if (a.languages.includes(t.originalLanguage)) return true;
  return a.allowKenyaAvailable && (!!ctx.kenyaIds?.has(t.id) || isPlayable(t));
}

/** True if a title can be played in-site. */
export function isPlayable(t: Title): boolean {
  return t.primarySource.type !== "external";
}

const SENSITIVE_KEYWORDS = new Set([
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
const SENSITIVE_TEXT =
  /\b(sexploitation|softcore|erotica?|xxx|porn\w*|nudie|nudist|nude|naked|stag films?|striptease|burlesque|grindhouse)\b/i;

/**
 * Explicit or exploitation content (NEXT_STEPS §6.2): stays everywhere, but shown blurred
 * until revealed, never the hero, never a row's first card. Stored as Title.isSensitive.
 */
export function isSensitive(t: Title): boolean {
  if (t.keywords.some((k) => SENSITIVE_KEYWORDS.has(k.toLowerCase()))) return true;
  // Text check only for uploads TMDB couldn't match (so "The Naked Gun" etc. are safe).
  return t.tmdbId === null && SENSITIVE_TEXT.test(`${t.title} ${t.overview}`);
}

function matchesOne(t: Title, r: RowRule, ctx: RuleContext): boolean {
  if (r.kind && t.kind !== r.kind) return false;
  if (r.sports && !(t.sport && r.sports.includes(t.sport))) return false;
  // Sports videos only appear in rows that ask for sport (by sport or the "sports" topic).
  if (t.sport && !r.sports && !r.topics?.includes("sports")) return false;
  if (r.videoKinds && !(t.videoKind && r.videoKinds.includes(t.videoKind))) return false;
  if (
    r.channels &&
    !t.sources.some((s) => s.type === "youtube" && r.channels!.includes(s.channelId))
  )
    return false;
  if (r.leagues && !(t.league && r.leagues.includes(t.league))) return false;
  if (r.genres && r.genres.length > 0) {
    const has = (g: string): boolean => t.genres.includes(g);
    if (!(r.genreMode === "any" ? r.genres.some(has) : r.genres.every(has))) return false;
  }
  if (r.excludeGenres?.some((g) => t.genres.includes(g))) return false;
  if (r.excludeKeywords?.length) {
    const kw = new Set(t.keywords.map((k) => k.toLowerCase()));
    if (r.excludeKeywords.some((k) => kw.has(k.toLowerCase()))) return false;
  }
  if (r.excludeTitles?.some((x) => x === t.id || x.toLowerCase() === t.title.toLowerCase())) {
    return false;
  }
  if (r.qualityBar && !passesQuality(t, r.qualityBar, ctx)) return false;
  if (r.minTasteMatch && (!ctx.taste || tasteMatch(t, ctx.taste, ctx) < r.minTasteMatch)) {
    return false;
  }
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
  if (r.originCountries && !r.originCountries.some((c) => t.originCountries.includes(c))) {
    return false;
  }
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
  if (ctx.audience && !fitsAudience(t, ctx.audience, ctx, r.allowKinds)) return false;
  return matchesRuleInner(t, r, ctx);
}

/** A filter-only rule (no audience check), e.g. a profile's boost or lower-bar filter. */
export function matchesFilter(t: Title, f: RowFilter, ctx: RuleContext): boolean {
  return matchesRuleInner(t, f as RowRule, ctx);
}

type Bar = { minRating: number; movieVotes: number; seriesVotes: number };
function meetsBar(t: Title, q: Bar): boolean {
  const votes = t.kind === "series" ? q.seriesVotes : q.movieVotes;
  return t.rating !== null && t.rating >= q.minRating && t.voteCount >= votes;
}

/**
 * Recommender quality bar (§7.2). A profile's `lowerBar` (RGee: African and reality titles)
 * applies instead when the title matches its filter, unless the bar is `strict`.
 */
export function passesQuality(
  t: Title,
  q: Bar & { maxVotes?: number; strict?: boolean },
  ctx: RuleContext,
): boolean {
  if (q.maxVotes !== undefined && t.voteCount > q.maxVotes) return false;
  if (meetsBar(t, q)) return true;
  const low = ctx.taste?.lowerBar;
  return !q.strict && !!low && meetsBar(t, low) && matchesFilter(t, low.filter, ctx);
}

function matchesRuleInner(t: Title, r: RowRule, ctx: RuleContext): boolean {
  if (!matchesOne(t, r, ctx)) return false;
  if (r.any && r.any.length > 0) return r.any.some((sub) => matchesRuleInner(t, sub, ctx));
  return true;
}

// ------------------------------------------------------------------ recommender

/** Bayesian prior: titles with few votes are pulled toward an average rating. */
const PRIOR_VOTES = 400;
const PRIOR_RATING = 6.8;

/** How well a title matches a profile's tastes, 0–3 (genres, keywords, seed similarity). */
export function tasteMatch(t: Title, taste: Taste, ctx: RuleContext): number {
  const genre = Math.min(
    1,
    t.genres.reduce((s, g) => s + (taste.genres[g] ?? 0), 0),
  );
  const kws = t.keywords.map((k) => k.toLowerCase());
  const keyword = Math.min(
    1,
    kws.reduce((s, k) => s + (taste.keywords[k] ?? 0), 0),
  );
  const seed = taste.seeds.some((s) => ctx.seedSimilar[s]?.includes(t.id)) ? 1 : 0;
  return 1.2 * genre + 1.0 * keyword + 0.8 * seed;
}

/**
 * Captivation score (NEXT_STEPS §7.2): vote-confidence-weighted rating (Bayesian average),
 * plus taste match, plus a small boost for trending or recent titles, minus a little when
 * it isn't watchable in Kenya (not free here and no KE provider).
 */
export function captivationScore(t: Title, ctx: RuleContext): number {
  const v = t.voteCount;
  const bayes =
    (v / (v + PRIOR_VOTES)) * (t.rating ?? PRIOR_RATING) +
    (PRIOR_VOTES / (v + PRIOR_VOTES)) * PRIOR_RATING;
  const quality = bayes - 6;
  const match = ctx.taste ? tasteMatch(t, ctx.taste, ctx) : 0;
  const trending = t.trendingRank !== null ? 0.4 : 0;
  const recent = t.year !== null && t.year >= ctx.currentYear - 1 ? 0.3 : 0;
  const inKenya = !isPlayable(t) && !!ctx.kenyaIds?.has(t.id);
  const unavailable = !isPlayable(t) && !inKenya ? 0.4 : 0;
  // Profile boosts (RGee: African titles, titles on Kenyan services).
  let boost = inKenya ? (ctx.taste?.kenyaBoost ?? 0) : 0;
  for (const b of ctx.taste?.boosts ?? []) if (matchesFilter(t, b.filter, ctx)) boost += b.amount;
  return quality + match + trending + recent + boost - unavailable;
}

function compare(a: Title, b: Title, sort: RowRule["sort"], ctx: RuleContext): number {
  switch (sort) {
    case "captivation":
      return captivationScore(b, ctx) - captivationScore(a, ctx);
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
  const matched = titles.filter((t) => matchesRule(t, rule, ctx));
  if (rule.sort === "captivation") {
    // Score once per title (not per comparison).
    const score = new Map(matched.map((t) => [t.id, captivationScore(t, ctx)]));
    return matched.sort((a, b) => (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0)).slice(0, limit);
  }
  return matched.sort((a, b) => compare(a, b, rule.sort, ctx)).slice(0, limit);
}
