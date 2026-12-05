// Server-only: fresh rows and hero on every request (NEXT_STEPS 5.3).
import { io } from "next/cache";
import { cookies, headers } from "next/headers";
import {
  FREE_ONLY_COOKIE,
  HERO_PIN_COOKIE,
  HIDDEN_COOKIE,
  isProfileId,
  PROFILE_COOKIE,
  RECENT_HEROES_COOKIE,
} from "@/config/profile-meta";
import type { HeroTitle } from "@/components/hero/Hero";
import {
  getHeroPool,
  type HeroPoolItem,
  getRowIds,
  getRowPool,
  getTitlesByIds,
  type PoolItem,
  type RowInfo,
} from "./catalog";
import { loadProviders, toHero } from "./home";
import type { ProfileId } from "./types";

export interface Prefs {
  profile: ProfileId | null;
  freeOnly: boolean;
  recentHeroes: string[];
  /** "Not for me" ids: never shown again to this profile (NEXT_STEPS §7.4). */
  hidden: string[];
  /**
   * The hero already on screen ("<scope>~<id>"), only for re-renders of a loaded page
   * (RSC requests: router.refresh, client navigation). A full page load picks afresh.
   */
  pinnedHero: string | null;
}

/** Request prefs from cookies (mirrored from localStorage by the client). */
export async function readPrefs(): Promise<Prefs> {
  const jar = await cookies();
  // A real page load (document request) picks a new hero; router.refresh and client navigation
  // (fetch requests) keep the pinned one. Next strips its own "rsc" header, so use the
  // browser's Sec-Fetch-Dest ("document" only for page loads).
  const rsc = (await headers()).get("sec-fetch-dest") !== "document";
  // Everything after this is per request (random sampling, synchronous SQLite reads):
  // io() keeps it out of the prerendered shell (Next 16 instant-navigation validation).
  await io();
  const profile = jar.get(PROFILE_COOKIE)?.value;
  return {
    profile: isProfileId(profile) ? profile : null,
    freeOnly: jar.get(FREE_ONLY_COOKIE)?.value === "1",
    recentHeroes: (jar.get(RECENT_HEROES_COOKIE)?.value ?? "").split(".").filter(Boolean),
    hidden: (jar.get(HIDDEN_COOKIE)?.value ?? "").split("|").filter(Boolean),
    pinnedHero: rsc ? (jar.get(HERO_PIN_COOKIE)?.value ?? null) : null,
  };
}

/** Cards per row on a page. */
export const ROW_SIZE = 40;
/** Rows with fewer cards than this (after free-only filtering and de-duplication) are hidden. */
const MIN_ROW = 6;
/** The first rows of a page keep their place (e.g. a profile's free rows); the rest shuffle. */
const FIXED_ROWS = 2;

/**
 * Weighted sample without replacement (Efraimidis–Spirakis: key = u^(1/w), take the top n).
 * Higher-weight titles (earlier in the rule's order, better rated, HD) appear more often, and
 * the result keeps the pool's order so stronger titles still tend to sit first.
 */
function sample(pool: PoolItem[], n: number, used: Set<string>): string[] {
  return samplePool(pool, n, used).map((p) => p.id);
}

export function samplePool(pool: PoolItem[], n: number, used: Set<string>): PoolItem[] {
  const picked = pool
    .map((p, i) => ({ p, i, key: Math.random() ** (1 / Math.max(p.w, 1e-6)) }))
    .filter(({ p }) => !used.has(p.id))
    .sort((a, b) => b.key - a.key)
    .slice(0, n)
    .sort((a, b) => a.i - b.i);
  return picked.map(({ p }) => p);
}

export interface FeedRow {
  info: RowInfo;
  ids: string[];
  /** Top 10 style row (outlined numbers). */
  top10?: boolean;
}

/**
 * Builds a page's rows for this request: row order is shuffled slightly (first rows fixed),
 * each row samples ~40 titles from its ~200-title pool, and no title appears twice on the
 * page. "Top 10" stays stable (TMDB trending order).
 */
export function buildFeed(
  scope: string,
  rows: RowInfo[],
  opts: {
    freeOnly: boolean;
    hidden?: string[];
    top10?: { label: string; fromRowId: string; position: number };
  },
): FeedRow[] {
  // Hidden ("Not for me") titles count as already used, so no row picks them.
  const used = new Set<string>(opts.hidden);
  const out: FeedRow[] = [];

  let top10: FeedRow | null = null;
  if (opts.top10) {
    const ids = (
      opts.freeOnly
        ? getRowPool(scope, opts.top10.fromRowId, true).map((p) => p.id)
        : getRowIds(scope, opts.top10.fromRowId, 20)
    )
      .filter((id) => !used.has(id))
      .slice(0, 10);
    if (ids.length === 10) {
      ids.forEach((id) => used.add(id));
      top10 = {
        info: { id: "top-10", label: opts.top10.label, type: "rule", total: 10 },
        ids,
        top10: true,
      };
    }
  }

  // Gentle shuffle: each later row moves by at most a couple of places.
  const ordered = [
    ...rows.slice(0, FIXED_ROWS),
    ...rows
      .slice(FIXED_ROWS)
      .map((r, i) => ({ r, k: i + Math.random() * 3 }))
      .sort((a, b) => a.k - b.k)
      .map(({ r }) => r),
  ];
  for (const info of ordered) {
    const picked = samplePool(getRowPool(scope, info.id, opts.freeOnly), ROW_SIZE, used);
    // A sensitive title is never a row's first (most visible) card.
    const firstSafe = picked.findIndex((p) => !p.sensitive);
    if (firstSafe > 0) picked.unshift(...picked.splice(firstSafe, 1));
    const ids = picked.map((p) => p.id);
    if (ids.length < MIN_ROW) continue;
    ids.forEach((id) => used.add(id));
    out.push({ info, ids });
  }
  if (top10) out.splice(Math.min(opts.top10?.position ?? 2, out.length), 0, top10);
  return out;
}

/** Share of loads that may feature a catalog-only (paid) hero (NEXT_STEPS 5.5: ≤ 1 in 4). */
const PAID_HERO_SHARE = 0.25;

/**
 * Random hero from the scope's pool: free titles ~3 in 4 loads (always, with free-only),
 * weighted toward HD and trailers, skipping the profile's last few picks.
 */
export function pickHero(
  scope: string,
  opts: {
    freeOnly: boolean;
    recent: string[];
    hidden?: string[];
    /** false for recommender profiles (Maurice, RGee): any service, best match wins. */
    freeFirst?: boolean;
    /** Prefs.pinnedHero: keep the hero already on screen (no re-roll on refresh). */
    pinned?: string | null;
  },
): HeroTitle | null {
  // Same page re-rendered: keep its hero if it is still allowed (not hidden, free-only ok).
  const prefix = `${scope}~`;
  if (opts.pinned?.startsWith(prefix)) {
    const id = opts.pinned.slice(prefix.length);
    const item = getHeroPool(scope).find((h) => h.id === id);
    if (item && !opts.hidden?.includes(id) && (!opts.freeOnly || item.playable)) {
      const [title] = getTitlesByIds([id]);
      if (title) return toHero(title, loadProviders());
    }
  }
  const skip = new Set([...opts.recent, ...(opts.hidden ?? [])]);
  const pool = getHeroPool(scope).filter((h) => !skip.has(h.id));
  const free = pool.filter((h) => h.playable);
  const paid = pool.filter((h) => !h.playable);
  let from: HeroPoolItem[];
  if (opts.freeOnly) from = free;
  else if (opts.freeFirst === false) from = pool;
  else from = free.length === 0 || Math.random() < PAID_HERO_SHARE ? paid : free;
  if (from.length === 0) return null;
  const [id] = sample(from, 1, new Set());
  const [title] = getTitlesByIds([id]);
  return title ? toHero(title, loadProviders()) : null;
}
