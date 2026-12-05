import type { CastMember, WatchProvider, WatchProviderKind } from "../../src/lib/types.ts";
import { counters, fetchJson } from "./util.ts";

const BASE = "https://api.themoviedb.org/3";
export const IMG_POSTER = "https://image.tmdb.org/t/p/w500";
export const IMG_BACKDROP = "https://image.tmdb.org/t/p/w1280";
const IMG_LOGO = "https://image.tmdb.org/t/p/w92";
const IMG_PROFILE = "https://image.tmdb.org/t/p/w185";
const CAST_LIMIT = 10;

function headers(): Record<string, string> {
  const token = process.env.TMDB_API_READ_TOKEN;
  if (!token) throw new Error("TMDB_API_READ_TOKEN is not set");
  return { Authorization: `Bearer ${token}`, accept: "application/json" };
}

export async function tmdbGet<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const u = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  counters.tmdbRequests++;
  return fetchJson<T>(u, { headers: headers() });
}

export type TmdbKind = "movie" | "tv";

/**
 * Version of the stored record. 2 (5 Dec): origin countries, and the trailer is ONLY an
 * official YouTube "Trailer" of this exact TMDB id (no teasers). refetch-tmdb.ts upgrades
 * older records.
 */
export const RAW_VERSION = 2;

/** Compact record stored per TMDB title (movie or tv). */
export interface RawTmdb {
  rawVersion?: number;
  kind: TmdbKind;
  id: number;
  title: string;
  overview: string;
  releaseDate: string | null;
  runtime: number | null;
  seasons: number | null;
  language: string | null;
  /** ISO 3166-1 origin countries (TMDB origin_country, else production countries). */
  originCountries?: string[];
  rating: number | null;
  voteCount: number;
  popularity: number;
  poster: string | null;
  backdrop: string | null;
  genres: string[];
  keywords: string[];
  recs: number[];
  providers: WatchProvider[];
  trendingRank: number | null;
  cast: CastMember[];
  trailerKey: string | null;
}

interface RawDetails {
  id: number;
  title?: string;
  name?: string;
  overview: string;
  release_date?: string;
  first_air_date?: string;
  runtime?: number | null;
  episode_run_time?: number[];
  number_of_seasons?: number;
  original_language: string;
  origin_country?: string[];
  production_countries?: { iso_3166_1: string }[];
  vote_average: number;
  vote_count: number;
  popularity: number;
  poster_path: string | null;
  backdrop_path: string | null;
  genres: { name: string }[];
  keywords?: { keywords?: { name: string }[]; results?: { name: string }[] };
  recommendations?: { results: { id: number }[] };
  credits?: {
    cast?: { name: string; character?: string; profile_path: string | null; order: number }[];
  };
  aggregate_credits?: {
    cast?: {
      name: string;
      roles?: { character: string }[];
      profile_path: string | null;
      order: number;
    }[];
  };
  videos?: {
    results?: { key: string; site: string; type: string; official: boolean; iso_639_1: string }[];
  };
  "watch/providers"?: {
    results?: Record<
      string,
      {
        link: string;
        flatrate?: { provider_name: string; logo_path: string | null }[];
        rent?: { provider_name: string; logo_path: string | null }[];
        buy?: { provider_name: string; logo_path: string | null }[];
        free?: { provider_name: string; logo_path: string | null }[];
        ads?: { provider_name: string; logo_path: string | null }[];
      }
    >;
  };
}

const PROVIDER_KINDS: WatchProviderKind[] = ["flatrate", "free", "ads", "rent", "buy"];

export async function fetchRaw(kind: TmdbKind, id: number, region: string): Promise<RawTmdb> {
  const d = await tmdbGet<RawDetails>(`/${kind}/${id}`, {
    // TV uses aggregate_credits (whole run), movies use credits.
    append_to_response: `keywords,recommendations,watch/providers,videos,${kind === "tv" ? "aggregate_credits" : "credits"}`,
  });
  const rp = d["watch/providers"]?.results?.[region];
  const providers: WatchProvider[] = [];
  if (rp) {
    for (const k of PROVIDER_KINDS) {
      for (const p of rp[k] ?? []) {
        providers.push({
          name: p.provider_name,
          logoUrl: p.logo_path ? IMG_LOGO + p.logo_path : null,
          link: rp.link,
          kind: k,
        });
      }
    }
  }
  const date = (kind === "movie" ? d.release_date : d.first_air_date) || null;
  return {
    rawVersion: RAW_VERSION,
    kind,
    id: d.id,
    title: (kind === "movie" ? d.title : d.name) ?? "",
    overview: d.overview ?? "",
    releaseDate: date,
    runtime: kind === "movie" ? d.runtime || null : (d.episode_run_time?.[0] ?? null),
    seasons: kind === "tv" ? (d.number_of_seasons ?? null) : null,
    language: d.original_language ?? null,
    originCountries: d.origin_country?.length
      ? d.origin_country
      : (d.production_countries ?? []).map((c) => c.iso_3166_1),
    rating: d.vote_count > 0 ? Math.round(d.vote_average * 10) / 10 : null,
    voteCount: d.vote_count,
    popularity: d.popularity,
    poster: d.poster_path,
    backdrop: d.backdrop_path,
    genres: d.genres.map((g) => g.name),
    keywords: (d.keywords?.keywords ?? d.keywords?.results ?? []).map((k) => k.name),
    recs: (d.recommendations?.results ?? []).map((r) => r.id),
    providers,
    trendingRank: null,
    cast: castOf(d),
    trailerKey: trailerOf(d),
  };
}

function castOf(d: RawDetails): CastMember[] {
  const tv = d.aggregate_credits?.cast;
  if (tv) {
    return [...tv]
      .sort((a, b) => a.order - b.order)
      .slice(0, CAST_LIMIT)
      .map((c) => ({
        name: c.name,
        character: c.roles?.[0]?.character || null,
        photoUrl: c.profile_path ? IMG_PROFILE + c.profile_path : null,
      }));
  }
  return [...(d.credits?.cast ?? [])]
    .sort((a, b) => a.order - b.order)
    .slice(0, CAST_LIMIT)
    .map((c) => ({
      name: c.name,
      character: c.character || null,
      photoUrl: c.profile_path ? IMG_PROFILE + c.profile_path : null,
    }));
}

/**
 * This title's own official YouTube trailer (TMDB /videos of this exact id: type "Trailer",
 * official), English first. None: null, so the hero shows the backdrop only (BUILD_PLAN
 * Phase 4: never a teaser, never another title's trailer).
 */
function trailerOf(d: RawDetails): string | null {
  const vids = (d.videos?.results ?? []).filter(
    (v) => v.site === "YouTube" && v.type === "Trailer" && v.official,
  );
  const best = [...vids].sort(
    (a, b) => Number(b.iso_639_1 === "en") - Number(a.iso_639_1 === "en"),
  )[0];
  return best?.key ?? null;
}

export interface SearchHit {
  id: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  popularity: number;
  media_type?: string;
}

export async function search(
  kind: TmdbKind,
  query: string,
  year: number | null,
): Promise<SearchHit[]> {
  const params: Record<string, string> = { query, include_adult: "false" };
  if (year !== null) params[kind === "movie" ? "year" : "first_air_date_year"] = String(year);
  const r = await tmdbGet<{ results: SearchHit[] }>(`/search/${kind}`, params);
  return r.results.slice(0, 5);
}

export async function genreMap(kind: TmdbKind): Promise<Record<string, number>> {
  const r = await tmdbGet<{ genres: { id: number; name: string }[] }>(`/genre/${kind}/list`);
  return Object.fromEntries(r.genres.map((g) => [g.name, g.id]));
}

export async function keywordId(name: string): Promise<number | null> {
  const r = await tmdbGet<{ results: { id: number; name: string }[] }>("/search/keyword", {
    query: name,
  });
  const exact = r.results.find((k) => k.name.toLowerCase() === name.toLowerCase());
  return (exact ?? r.results[0])?.id ?? null;
}

export async function discoverIds(
  kind: TmdbKind,
  params: Record<string, string>,
  pages: number,
): Promise<number[]> {
  const ids: number[] = [];
  for (let page = 1; page <= pages; page++) {
    const r = await tmdbGet<{ results: { id: number }[]; total_pages: number }>(
      `/discover/${kind}`,
      {
        include_adult: "false",
        page: String(page),
        ...params,
      },
    );
    ids.push(...r.results.map((x) => x.id));
    if (page >= r.total_pages) break;
  }
  return ids;
}
