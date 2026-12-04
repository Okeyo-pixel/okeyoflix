import type { BrowseQuery } from "./catalog";
import type { LengthBucket, TitleKind } from "./types";

/** URL filters shared by Series / Movies / Documentaries / genre pages. */
export interface Filters {
  genre?: string;
  /** Movies or series only (Free page; URL param "type"). */
  kind?: TitleKind;
  decade?: string;
  length?: LengthBucket;
  hd?: boolean;
  free?: boolean;
  page: number;
}

export type SearchParams = Record<string, string | string[] | undefined>;

const LENGTHS: LengthBucket[] = ["short", "standard", "long", "limited", "few", "long-running"];

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export function parseFilters(sp: SearchParams): Filters {
  const decade = one(sp.decade);
  const length = one(sp.length) as LengthBucket | undefined;
  return {
    genre: one(sp.genre) || undefined,
    kind:
      one(sp.type) === "movie" || one(sp.type) === "series"
        ? (one(sp.type) as TitleKind)
        : undefined,
    decade: decade && /^\d{4}s$/.test(decade) ? decade : undefined,
    length: length && LENGTHS.includes(length) ? length : undefined,
    hd: one(sp.hd) === "1",
    free: one(sp.free) === "1",
    page: Math.max(1, Number(one(sp.page)) || 1),
  };
}

export function hasFilters(f: Filters): boolean {
  return Boolean(f.genre || f.kind || f.decade || f.length || f.hd || f.free);
}

export function toQuery(f: Filters, base: Partial<BrowseQuery>): BrowseQuery {
  return {
    ...base,
    kind: f.kind ?? base.kind,
    genre: f.genre,
    decade: f.decade,
    lengthBucket: f.length,
    quality: f.hd ? "HD" : undefined,
    playable: f.free ? true : base.playable,
    page: f.page,
    pageSize: 48,
  };
}

/** Builds a URL with some filters changed (page resets unless given). */
export function filterHref(path: string, f: Filters, change: Partial<Filters>): string {
  const next: Filters = { ...f, page: 1, ...change };
  const p = new URLSearchParams();
  if (next.genre) p.set("genre", next.genre);
  if (next.kind) p.set("type", next.kind);
  if (next.decade) p.set("decade", next.decade);
  if (next.length) p.set("length", next.length);
  if (next.hd) p.set("hd", "1");
  if (next.free) p.set("free", "1");
  if (next.page > 1) p.set("page", String(next.page));
  const qs = p.toString();
  return qs ? `${path}?${qs}` : path;
}

export const DECADES = [
  "2020s",
  "2010s",
  "2000s",
  "1990s",
  "1980s",
  "1970s",
  "1960s",
  "1950s",
  "1940s",
  "1930s",
  "1920s",
];

export function lengthOptions(kind: TitleKind | null): { value: LengthBucket; label: string }[] {
  const movie = [
    { value: "short" as const, label: "Under 90 min" },
    { value: "standard" as const, label: "90–120 min" },
    { value: "long" as const, label: "Over 2 hours" },
  ];
  const series = [
    { value: "limited" as const, label: "Limited series" },
    { value: "few" as const, label: "2–3 seasons" },
    { value: "long-running" as const, label: "4+ seasons" },
  ];
  return kind === "series" ? series : kind === "movie" ? movie : [...movie, ...series];
}
