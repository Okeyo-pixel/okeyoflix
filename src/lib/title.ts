// Server-only: title detail data (Phase 5). Every query is a primary-key or indexed facet read.
import fs from "node:fs";
import path from "node:path";
import { cacheLife, cacheTag } from "next/cache";
import { PROFILES } from "@/config/profiles";
import {
  browseCards,
  type BrowseQuery,
  getCardsByIds,
  getHeroPool,
  getTitleBySlug,
} from "./catalog";
import type { CardTitle } from "./card";
import { loadProviders } from "./home";
import type { Sport, Title, WatchProvider } from "./types";

export interface TitleDetailData {
  title: Title;
  /** Kenya watch providers (TMDB / JustWatch), empty when none or when playable. */
  providers: WatchProvider[];
  /**
   * "More like this" candidates (~60 ids): TMDB recommendations in the catalog, topped up from
   * the main genre. Filtered and ranked per profile at request time (moreLikeThis, suggest.ts).
   */
  similarIds: string[];
}

const CANDIDATES = 60;

async function similarIds(t: Title): Promise<string[]> {
  const seen = new Set([t.id]);
  const out: CardTitle[] = [];
  const add = (cards: CardTitle[]) => {
    for (const c of cards) {
      if (out.length >= CANDIDATES) return;
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      out.push(c);
    }
  };
  // TMDB's own recommendations first (primary-key lookups; ids outside the catalog drop out).
  add(await getCardsByIds(t.tmdbRecommendationIds.slice(0, 40)));
  // Then popular titles of the same kind, narrowest match first (each an indexed facet walk):
  // same genre and decade (a 1921 silent comedy gets 1920s comedies), then same genre and
  // free/paid, then same genre; uploads without genres get documentaries or free titles.
  const playable = t.primarySource.type !== "external";
  const genre = t.genres[0];
  const steps: BrowseQuery[] = genre
    ? [
        ...(t.decade ? [{ kind: t.kind, genre, decade: t.decade }] : []),
        { kind: t.kind, genre, playable },
        { kind: t.kind, genre },
      ]
    : [
        t.isDocumentary
          ? { documentary: true, ...(t.decade ? { decade: t.decade } : {}) }
          : { kind: t.kind, playable: true, ...(t.decade ? { decade: t.decade } : {}) },
        t.isDocumentary ? { documentary: true } : { kind: t.kind, playable: true },
      ];
  for (const q of steps) {
    if (out.length >= CANDIDATES) break;
    add((await browseCards({ ...q, pageSize: 60 })).items);
  }
  return out.map((c) => c.id);
}

/**
 * Everything the detail page / modal shows for one title. Cached (ISR-style): a re-export of
 * the catalog shows up within the hour.
 */
export async function getTitleDetail(slug: string): Promise<TitleDetailData | null> {
  "use cache";
  cacheLife("hours");
  cacheTag("catalog");
  const title = await getTitleBySlug(slug);
  if (!title) return null;
  const playable = title.primarySource.type !== "external";
  return {
    title,
    providers: playable ? [] : (loadProviders()[title.id] ?? []),
    similarIds: await similarIds(title),
  };
}

/** Prerendered at build: every profile's hero pool (the titles most likely to be opened). */
export async function popularSlugs(): Promise<string[]> {
  const ids = new Set<string>();
  for (const scope of Object.keys(PROFILES)) {
    for (const h of await getHeroPool(scope)) ids.add(h.id);
  }
  return (await getCardsByIds([...ids])).map((c) => c.slug);
}

// ------------------------------------------------------------------ sports (Phase 5)

export interface SportsBroadcaster {
  name: string;
  /** e.g. "DStv / GOtv", "Showmax", "Free-to-air", "Official app". */
  platform: string;
  freeToAir: boolean;
  note?: string;
}

export interface SportsLeagueInfo {
  league: string;
  sport: Sport;
  /** Words that identify the league in a title's name or overview (case-insensitive). */
  match: string[];
  broadcasters: SportsBroadcaster[];
  /** Only verified entries are ever shown (Maurice checks them first). */
  verified: boolean;
  verifiedBy: string | null;
}

let sportsCache: SportsLeagueInfo[] | null = null;
function sportsInfo(): SportsLeagueInfo[] {
  if (!sportsCache) {
    const file = path.join(process.cwd(), "data", "sports-where-to-watch.json");
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { leagues: SportsLeagueInfo[] };
    sportsCache = parsed.leagues;
  }
  return sportsCache;
}

/**
 * "Watch live in Kenya" for a sports title: verified leagues whose name appears in the title.
 * Unverified entries (data/sports-where-to-watch.json) are never shown.
 */
export function sportsWhereToWatch(t: Title): SportsLeagueInfo[] {
  if (!t.topics.includes("sports")) return [];
  const text = `${t.title} ${t.overview}`;
  // Whole words only ("BAL" must not match "ball").
  const has = (m: string) =>
    new RegExp(`\\b${m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text);
  return sportsInfo().filter((l) => l.verified && (l.league === t.league || l.match.some(has)));
}

/** Verified "Watch live in Kenya" entries for a sport (the /sports panel). */
export function liveInKenya(sport: string): SportsLeagueInfo[] {
  return sportsInfo().filter((l) => l.verified && l.sport === sport);
}
