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
export function moreLikeThis(
  candidateIds: string[],
  profile: ProfileId | null,
  hidden: string[],
  limit = 18,
): CardTitle[] {
  const skip = new Set(hidden);
  const ids = candidateIds.filter((id) => !skip.has(id));
  const spec = profile ? PROFILES[profile] : null;
  if (!spec?.taste || !spec.audience) return getCardsByIds(ids.slice(0, limit));

  const ctx: RuleContext = {
    currentYear: 0,
    seedSimilar: {},
    kenyaIds: kenya(),
    taste: spec.taste,
    audience: spec.audience,
  };
  const titles = getTitlesByIds(ids).filter((t) => fitsAudience(t, spec.audience!, ctx));
  const n = titles.length;
  const score = new Map(
    titles.map((t, i) => [t.id, 1.5 * (1 - i / Math.max(1, n)) + tasteMatch(t, spec.taste!, ctx)]),
  );
  const ranked = [...titles].sort((a, b) => (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0));
  return getCardsByIds(ranked.slice(0, limit).map((t) => t.id));
}
