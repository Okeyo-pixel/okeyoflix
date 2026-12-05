// Server-only: per-profile suggestions (BUILD_PLAN Phase 5 "More like this"; Phase 8 extends
// this file with Because You Watched and Top Picks from viewing history).
import { PROFILES } from "@/config/profiles";
import type { CardTitle } from "./card";
import { getCardsByIds, getTitlesByIds } from "./catalog";
import { loadProviders } from "./home";
import { fitsAudience, type RuleContext, tasteMatch } from "./rules";
import type { ProfileId } from "./types";

let kenyaIds: Set<string> | null = null;
function kenya(): Set<string> {
  if (!kenyaIds) {
    const p = loadProviders();
    kenyaIds = new Set(Object.keys(p).filter((id) => p[id]?.length));
  }
  return kenyaIds;
}

/**
 * "More like this" for the active profile. `candidateIds` come from the cached title detail
 * (TMDB recommendations first, then similar genre/decade titles). Every profile drops its
 * "Not for me" titles; Maurice and RGee also drop what their audience excludes (languages,
 * anime / K-drama / kids' animation, RGee's case-of-the-week procedurals) and get the list
 * re-ranked by taste match, keeping TMDB's order as the main signal. Primary-key reads only.
 */
export async function moreLikeThis(
  candidateIds: string[],
  profile: ProfileId | null,
  hidden: string[],
  limit = 18,
): Promise<CardTitle[]> {
  const skip = new Set(hidden);
  const ids = candidateIds.filter((id) => !skip.has(id));
  const spec = profile ? PROFILES[profile] : null;
  if (!spec?.taste || !spec.audience) return await getCardsByIds(ids.slice(0, limit));

  const ctx: RuleContext = {
    currentYear: 0,
    seedSimilar: {},
    kenyaIds: kenya(),
    taste: spec.taste,
    audience: spec.audience,
  };
  const titles = (await getTitlesByIds(ids)).filter((t) => fitsAudience(t, spec.audience!, ctx));
  const n = titles.length;
  const score = new Map(
    titles.map((t, i) => [t.id, 1.5 * (1 - i / Math.max(1, n)) + tasteMatch(t, spec.taste!, ctx)]),
  );
  const ranked = [...titles].sort((a, b) => (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0));
  return await getCardsByIds(ranked.slice(0, limit).map((t) => t.id));
}

// ------------------------------------------------------------------ Phase 8: history-based

/** What a profile has done (sent by the browser from localStorage; ids only). */
export interface Signals {
  /** Most recent first: in-progress, finished and "I've watched this" titles. */
  watched: string[];
  myList: string[];
  liked: string[];
  disliked: string[];
  hidden: string[];
}

export interface Suggestions {
  topPicks: CardTitle[];
  /** "Because You Watched X" for the most recent watched title with recommendations. */
  because: { title: string; cards: CardTitle[] } | null;
}

const MAX_SIGNALS = 40;
const MAX_CANDIDATES = 600;

/**
 * Top Picks: candidates are TMDB recommendations of the profile's positive titles (watched,
 * My List, thumbs-up), scored by genre/keyword overlap with them, nudged by rating and
 * popularity, penalised by overlap with thumbs-down titles. Watched, listed, rated-down and
 * "Not for me" titles never appear; Maurice/RGee keep their audience rules (languages, kinds).
 * Empty when there is no history (the home keeps its taste rows). Primary-key reads only.
 */
export async function suggestFor(profile: ProfileId, s: Signals, limit = 24): Promise<Suggestions> {
  const spec = PROFILES[profile];
  const positive = [...new Set([...s.liked, ...s.watched, ...s.myList])].slice(0, MAX_SIGNALS);
  if (positive.length === 0) return { topPicks: [], because: null };
  const seeds = await getTitlesByIds(positive);
  const negative = await getTitlesByIds(s.disliked.slice(0, MAX_SIGNALS));
  const exclude = new Set([...positive, ...s.disliked, ...s.hidden]);
  const ctx: RuleContext | null = spec.audience
    ? {
        currentYear: 0,
        seedSimilar: {},
        kenyaIds: kenya(),
        taste: spec.taste,
        audience: spec.audience,
      }
    : null;
  const fits = (t: { id: string }) => !exclude.has(t.id);

  // Weighted feature profile: thumbs-up counts double.
  const liked = new Set(s.liked);
  const weight = new Map<string, number>();
  const add = (k: string, w: number) => weight.set(k, (weight.get(k) ?? 0) + w);
  for (const t of seeds) {
    const w = liked.has(t.id) ? 2 : 1;
    t.genres.forEach((g) => add(`g:${g}`, w));
    t.keywords.slice(0, 12).forEach((k) => add(`k:${k}`, w * 0.6));
  }
  const bad = new Map<string, number>();
  for (const t of negative) {
    t.genres.forEach((g) => bad.set(`g:${g}`, (bad.get(`g:${g}`) ?? 0) + 1));
    t.keywords.slice(0, 12).forEach((k) => bad.set(`k:${k}`, (bad.get(`k:${k}`) ?? 0) + 0.6));
  }
  const norm = Math.max(1, ...weight.values());

  const candIds = [...new Set(seeds.flatMap((t) => t.tmdbRecommendationIds))]
    .filter((id) => !exclude.has(id))
    .slice(0, MAX_CANDIDATES);
  const cands = (await getTitlesByIds(candIds)).filter(
    (t) => fits(t) && !t.sport && (!ctx || fitsAudience(t, spec.audience!, ctx)),
  );
  const score = (t: (typeof cands)[number]): number => {
    const feats = [
      ...t.genres.map((g) => `g:${g}`),
      ...t.keywords.slice(0, 12).map((k) => `k:${k}`),
    ];
    const like = feats.reduce((a, f) => a + (weight.get(f) ?? 0), 0) / norm;
    const dislike = feats.reduce((a, f) => a + (bad.get(f) ?? 0), 0);
    const quality = (t.rating ?? 5) / 10 + Math.log10(1 + t.popularity) / 6;
    const taste = ctx && spec.taste ? tasteMatch(t, spec.taste, ctx) : 0;
    return like + quality + 0.5 * taste - 0.8 * dislike;
  };
  const ranked = cands
    .map((t) => ({ t, v: score(t) }))
    .sort((a, b) => b.v - a.v)
    .slice(0, limit)
    .map((x) => x.t.id);

  // Because You Watched: the most recent watched title that has recommendations.
  let because: Suggestions["because"] = null;
  const watchedTitles = new Map(
    (await getTitlesByIds(s.watched.slice(0, 10))).map((t) => [t.id, t]),
  );
  for (const id of s.watched.slice(0, 10)) {
    const t = watchedTitles.get(id);
    if (!t || t.tmdbRecommendationIds.length === 0) continue;
    const cards = await moreLikeThis(
      t.tmdbRecommendationIds.filter((x) => !exclude.has(x)),
      profile,
      s.hidden,
    );
    if (cards.length >= 4) {
      because = { title: t.title, cards };
      break;
    }
  }
  return { topPicks: await getCardsByIds(ranked), because };
}
