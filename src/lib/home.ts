// Server-only helpers for home and section pages.
import fs from "node:fs";
import path from "node:path";
import type { HeroTitle } from "@/components/hero/Hero";
import { getRowIds, getRows, getTitlesByIds, type RowInfo } from "./catalog";
import { lengthLabel, toCard } from "./card";
import type { ProvidersByTitle, Title } from "./types";

/** Rows the server can render now (rule rows). Personal/suggestion/live rows come later. */
export function renderableRows(scope: string): RowInfo[] {
  return getRows(scope).filter((r) => r.type === "rule");
}

/** Days since 1970 (UTC). performance.* because Date is disallowed while prerendering. */
function dayIndex(): number {
  return Math.floor((performance.timeOrigin + performance.now()) / 86_400_000);
}

/**
 * Picks the featured title from the first rows: needs a backdrop and a real synopsis;
 * titles with a trailer are preferred. Rotates daily so the home doesn't feel static.
 */
export function pickHero(
  scope: string,
  rows: RowInfo[],
  providers: ProvidersByTitle = {},
): HeroTitle | null {
  const ids = [...new Set(rows.slice(0, 3).flatMap((r) => getRowIds(scope, r.id, 12)))];
  const candidates = getTitlesByIds(ids).filter(
    (t) => t.backdropUrl && t.overview.length >= 60 && t.title.length <= 60,
  );
  if (candidates.length === 0) return null;
  const withTrailer = candidates.filter((t) => t.trailerYouTubeId);
  const pool = (withTrailer.length >= 3 ? withTrailer : candidates).slice(0, 10);
  return toHero(pool[dayIndex() % pool.length], providers);
}

export function toHero(t: Title, providers: ProvidersByTitle = {}): HeroTitle {
  const card = toCard(t, providers[t.id] ?? []);
  return {
    slug: t.slug,
    title: t.title,
    overview: t.overview,
    backdropUrl: t.backdropUrl as string,
    year: t.year,
    rating: t.rating,
    quality: t.qualityLabel,
    length: lengthLabel(card),
    playable: card.playable,
    providerName: card.providerName,
    trailerYouTubeId: t.trailerYouTubeId ?? null,
  };
}

let providersCache: ProvidersByTitle | null = null;
/** Kenya watch providers by title id (data/providers.json, written by the ingest). */
export function loadProviders(): ProvidersByTitle {
  providersCache ??= JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "data", "providers.json"), "utf8"),
  ) as ProvidersByTitle;
  return providersCache;
}

/** URL-safe scope: "page:movies" <-> "page-movies". */
export const scopeToParam = (scope: string): string => scope.replace(/^page:/, "page-");
export const paramToScope = (param: string): string => param.replace(/^page-/, "page:");
