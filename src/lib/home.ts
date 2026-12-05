// Server-only helpers for home and section pages.
import fs from "node:fs";
import path from "node:path";
import type { HeroTitle } from "@/components/hero/Hero";
import { getRows, type RowInfo } from "./catalog";
import { lengthLabel, toCard } from "./card";
import type { ProvidersByTitle, Title } from "./types";

/** Rows the server can render now (rule rows). Personal/suggestion/live rows come later. */
export async function renderableRows(scope: string): Promise<RowInfo[]> {
  return (await getRows(scope)).filter((r) => r.type === "rule");
}

// The hero is picked per request from a pre-built pool: see pickHero in ./feed.ts.

export function toHero(t: Title, providers: ProvidersByTitle = {}): HeroTitle {
  const card = toCard(t, providers[t.id] ?? []);
  return {
    id: t.id,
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
    providers: card.providers,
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
export const scopeToParam = (scope: string): string => scope.replace(/^(page|sports):/, "$1-");
export const paramToScope = (param: string): string => param.replace(/^(page|sports)-/, "$1:");
