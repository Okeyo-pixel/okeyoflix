import { counters, fetchJson } from "./util.ts";

const BASE = "https://api.themoviedb.org/3";
export const IMG_POSTER = "https://image.tmdb.org/t/p/w500";
export const IMG_BACKDROP = "https://image.tmdb.org/t/p/w1280";

function headers(): Record<string, string> {
  const token = process.env.TMDB_API_READ_TOKEN;
  if (!token) throw new Error("TMDB_API_READ_TOKEN is not set");
  return { Authorization: `Bearer ${token}`, accept: "application/json" };
}

async function get<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const u = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  counters.tmdbRequests++;
  return fetchJson<T>(u, { headers: headers() });
}

export interface TmdbSearchHit {
  id: number;
  title: string;
  original_title: string;
  release_date?: string;
  popularity: number;
}

export interface TmdbMovieDetails {
  id: number;
  title: string;
  overview: string;
  release_date: string;
  runtime: number | null;
  vote_average: number;
  vote_count: number;
  popularity: number;
  original_language: string;
  poster_path: string | null;
  backdrop_path: string | null;
  genres: { id: number; name: string }[];
  keywords: { keywords: { id: number; name: string }[] };
  recommendations: { results: { id: number }[] };
}

export async function searchMovie(query: string, year: number | null): Promise<TmdbSearchHit[]> {
  const params: Record<string, string> = { query, include_adult: "false" };
  if (year !== null) params.year = String(year);
  const r = await get<{ results: TmdbSearchHit[] }>("/search/movie", params);
  return r.results.slice(0, 5);
}

export function movieDetails(id: number): Promise<TmdbMovieDetails> {
  return get<TmdbMovieDetails>(`/movie/${id}`, { append_to_response: "keywords,recommendations" });
}
