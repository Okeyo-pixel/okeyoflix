// Server-only. Smarter search (BUILD_PLAN Phase 7): query understanding (search-query.ts) over
// the export's search index (scripts/lib/search-index.ts). FTS5 and indexed joins only.
//
// Ranking: exact title > exact entity name > prefix > word match > fuzzy, with boosts for
// popularity, availability in Kenya and free in-site playback.
import {
  ALIASES,
  GENRE_WORDS,
  KIND_WORDS,
  SERVICES,
  normalizeQuery,
} from "@/config/search-aliases";
import type { CardTitle } from "./card";
import { browseCards, catalogQuery as run, getCardsByIds, getTitlesByIds } from "./catalog";
import { parseQuery, type ParsedQuery } from "./search-query";
import { PROFILES } from "@/config/profiles";
import type { Decade, LengthBucket, ProfileId, TitleKind } from "./types";

export type EntityKind = "person" | "company" | "network" | "service" | "channel" | "league";

export interface EntityHit {
  id: number;
  kind: EntityKind;
  slug: string;
  name: string;
  /** "Actor", "Studio", "TV network", "Streaming in Kenya", "League"… */
  sub: string;
  image: string | null;
  /** Titles in the catalog. */
  n: number;
  note: string | null;
  href: string;
}

/** Filters chosen in the search UI (they override what the query implied). */
export interface SearchFilters {
  kind?: TitleKind;
  genre?: string;
  topic?: string;
  decade?: Decade;
  lengthBucket?: LengthBucket;
  language?: string;
  hd?: boolean;
  free?: boolean;
  provider?: string;
  /** Active profile: a slight taste boost in ranking (never hides results). */
  profile?: string;
}

export interface SmartResult {
  understood: string[];
  top: { type: "entity"; entity: EntityHit } | { type: "title"; card: CardTitle } | null;
  titles: CardTitle[];
  people: EntityHit[];
  companies: EntityHit[];
  services: EntityHit[];
  channels: EntityHit[];
  suggestion: string | null;
  ms: number;
}

const PAGE = 48;

export const entityHref = (kind: EntityKind, slug: string): string =>
  `/${kind === "network" ? "company" : kind === "league" ? "channel" : kind}/${slug}`;

/** URL segment → entity kinds it covers. */
export const SEGMENT_KINDS: Record<string, EntityKind[]> = {
  person: ["person"],
  company: ["company", "network"],
  service: ["service"],
  channel: ["channel", "league"],
};

type EntityRow = Omit<EntityHit, "href"> & { aliases: string; popularity: number };

const toHit = (r: EntityRow): EntityHit => ({
  id: r.id,
  kind: r.kind,
  slug: r.slug,
  name: r.name,
  sub: r.sub,
  image: r.image,
  n: r.n,
  note: r.note,
  href: entityHref(r.kind, r.slug),
});

const ftsWords = (s: string) =>
  normalizeQuery(s)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** FTS5 query: every word (prefix for the last one, as you type). */
function ftsQuery(ws: string[], prefixLast = true): string {
  return ws
    .map(
      (w, i) =>
        `"${w.replace(/"/g, "")}"${prefixLast && i === ws.length - 1 && w.length >= 2 ? "*" : ""}`,
    )
    .join(" ");
}

// ------------------------------------------------------------------ entities

async function entityCandidates(text: string, limit = 60): Promise<EntityRow[]> {
  const ws = ftsWords(text);
  if (ws.length === 0) return [];
  return run<EntityRow[]>(
    "entity search",
    `SELECT e.id, e.kind, e.slug, e.name, e.sub, e.image, e.n, e.note, e.aliases, e.popularity
       FROM entity_fts JOIN entities e ON e.id = entity_fts.rowid
      WHERE entity_fts MATCH ? ORDER BY bm25(entity_fts, 5.0, 3.0) LIMIT ?`,
    [ftsQuery(ws), limit],
    "all",
  );
}

/** Exact entity for a phrase: its name or one of its aliases, normalised. */
async function exactEntity(phrase: string, kinds?: EntityKind[]): Promise<EntityRow | null> {
  const norm = normalizeQuery(phrase);
  if (!norm) return null;
  const ws = ftsWords(norm);
  const rows = await run<EntityRow[]>(
    "entity exact",
    `SELECT e.id, e.kind, e.slug, e.name, e.sub, e.image, e.n, e.note, e.aliases, e.popularity
       FROM entity_fts JOIN entities e ON e.id = entity_fts.rowid
      WHERE entity_fts MATCH ? LIMIT 200`,
    [ftsQuery(ws, false)],
    "all",
  );
  const hits = rows.filter(
    (r) =>
      (!kinds || kinds.includes(r.kind)) &&
      (normalizeQuery(r.name) === norm || r.aliases.includes(`|${norm}|`)),
  );
  // Several people share a name: the one with most titles / popularity.
  hits.sort((a, b) => b.n + b.popularity - (a.n + a.popularity));
  return hits[0] ?? null;
}

export async function getEntity(segment: string, slug: string): Promise<EntityHit | null> {
  const kinds = SEGMENT_KINDS[segment];
  if (!kinds) return null;
  const r = await run<EntityRow | undefined>(
    "entity",
    `SELECT id, kind, slug, name, sub, image, n, note, aliases, popularity FROM entities
      WHERE kind IN (${kinds.map(() => "?").join(",")}) AND slug = ?`,
    [...kinds, slug],
    "get",
  );
  return r ? toHit(r) : null;
}

// ------------------------------------------------------------------ title filters

interface Where {
  sql: string[];
  args: unknown[];
}

function titleFilters(p: ParsedQuery, f: SearchFilters, alias = "t", meta = "m"): Where {
  const w: Where = { sql: [], args: [] };
  const add = (sql: string, v: unknown) => (w.sql.push(sql), w.args.push(v));
  const kind = f.kind ?? p.kind;
  if (kind) add(`${alias}.kind = ?`, kind);
  for (const g of new Set([...p.genres, ...(f.genre ? [f.genre] : [])]))
    add(`${alias}.genres LIKE ?`, `%|${g}|%`);
  if (f.topic) add(`${meta}.topics LIKE ?`, `%|${f.topic}|%`);
  if (p.documentary) add(`${alias}.is_doc = ?`, 1);
  const decade = f.decade ?? p.decade;
  if (decade) add(`${alias}.decade = ?`, decade);
  const len = f.lengthBucket ?? p.lengthBucket;
  if (len) add(`${alias}.length_bucket = ?`, len);
  if (f.language) add(`${meta}.language = ?`, f.language);
  if (p.country) add(`${meta}.countries LIKE ?`, `%|${p.country}|%`);
  if (f.hd || p.hd) add(`${alias}.quality = ?`, "HD");
  if (f.free || p.free) add(`${alias}.playable = ?`, 1);
  if (f.provider) add(`${meta}.providers LIKE ?`, `%|${f.provider}|%`);
  return w;
}

/** An entity's titles in display order, filtered (indexed: walks that entity's rows only). */
export async function entityTitleIds(
  entityId: number,
  p: ParsedQuery,
  f: SearchFilters,
  opts: { words?: string; after?: number; limit?: number; serviceId?: number } = {},
): Promise<{ ids: string[]; pos: number[] }> {
  const w = titleFilters(p, f);
  const sql = [`et.entity_id = ?`, ...w.sql];
  const args: unknown[] = [entityId, ...w.args];
  if (opts.after !== undefined) {
    sql.push("et.pos > ?");
    args.push(opts.after);
  }
  if (opts.serviceId !== undefined) {
    sql.push("et.title_rowid IN (SELECT title_rowid FROM entity_titles WHERE entity_id = ?)");
    args.push(opts.serviceId);
  }
  const ws = opts.words ? ftsWords(opts.words) : [];
  if (ws.length) {
    sql.push("et.title_rowid IN (SELECT rowid FROM title_fts WHERE title_fts MATCH ?)");
    args.push(ftsQuery(ws));
  }
  const rows = await run<{ id: string; pos: number }[]>(
    "entity titles",
    `SELECT t.id, et.pos FROM entity_titles et
       JOIN titles t ON t.rowid = et.title_rowid
       JOIN search_meta m ON m.rowid = et.title_rowid
      WHERE ${sql.join(" AND ")} ORDER BY et.pos LIMIT ?`,
    [...args, opts.limit ?? PAGE],
    "all",
  );
  return { ids: rows.map((r) => r.id), pos: rows.map((r) => r.pos) };
}

/** Total titles of an entity under filters (counted over that entity's rows only). */
export async function entityCount(
  entityId: number,
  p: ParsedQuery,
  f: SearchFilters,
): Promise<number> {
  const w = titleFilters(p, f);
  const r = await run<{ n: number }>(
    "entity count",
    `SELECT COUNT(*) AS n FROM entity_titles et
       JOIN titles t ON t.rowid = et.title_rowid
       JOIN search_meta m ON m.rowid = et.title_rowid
      WHERE ${["et.entity_id = ?", ...w.sql].join(" AND ")}`,
    [entityId, ...w.args],
    "get",
  );
  return r.n;
}

// ------------------------------------------------------------------ search

export async function smartSearch(
  q: string,
  f: SearchFilters = {},
  limit = PAGE,
  /** Internal: already a corrected query (no second correction). */
  corrected = false,
): Promise<SmartResult> {
  const start = performance.now();
  const p = parseQuery(q);
  const empty: SmartResult = {
    understood: p.understood,
    top: null,
    titles: [],
    people: [],
    companies: [],
    services: [],
    channels: [],
    suggestion: null,
    ms: 0,
  };
  if (!p.raw) return empty;
  const done = (r: Omit<SmartResult, "ms" | "understood">): SmartResult => ({
    ...r,
    understood: p.understood,
    ms: Math.round(performance.now() - start),
  });

  // "movies like dark": the title's TMDB recommendations, filtered.
  if (p.like) return done(await likeSearch(p, f, limit));

  // Service named in the query ("netflix thrillers", "showmax").
  const service = p.service
    ? await exactEntity(SERVICES.find((s) => s.slug === p.service)!.name, ["service"])
    : null;

  // An entity named by the whole text, or by its leading words ("premier league highlights").
  let main: EntityRow | null = null;
  let leftover = "";
  if (p.text) {
    const ws = p.text.split(" ");
    for (let k = ws.length; k >= 1 && !main; k--) {
      const e = await exactEntity(ws.slice(0, k).join(" "));
      if (e && (k === ws.length || e.kind !== "person" || k >= 2)) {
        main = e;
        leftover = ws.slice(k).join(" ");
      }
    }
  }
  const candidates = p.text ? await entityCandidates(p.text) : [];

  let titles: CardTitle[] = [];
  let top: SmartResult["top"] = null;
  if (main) {
    const r = await entityTitleIds(main.id, p, f, {
      words: leftover,
      limit,
      serviceId: service?.id,
    });
    titles = await getCardsByIds(r.ids);
    top = { type: "entity", entity: toHit(main) };
  } else if (service && !p.text) {
    const r = await entityTitleIds(service.id, p, f, { limit });
    titles = await getCardsByIds(r.ids);
    top = { type: "entity", entity: toHit(service) };
  } else if (p.text) {
    titles = await titleSearch(p, f, limit, service?.id);
  } else {
    // Filters only ("free documentaries", "90s comedies", "nollywood", "k-drama").
    const r = await browseCards({
      kind: f.kind ?? p.kind,
      genre: f.genre,
      genres: p.genres,
      country: p.country,
      documentary: p.documentary || undefined,
      playable: f.free || p.free ? true : undefined,
      quality: f.hd || p.hd ? "HD" : undefined,
      decade: f.decade ?? p.decade,
      lengthBucket: f.lengthBucket ?? p.lengthBucket,
      pageSize: limit,
    });
    titles = r.items;
  }

  // Exact title beats everything for the top slot.
  const norm = normalizeQuery(p.text || p.raw);
  const exactTitle = titles.find((c) => normalizeQuery(c.title) === norm);
  if (
    exactTitle &&
    (!main ||
      top?.type !== "entity" ||
      normalizeQuery(main.name) !== norm ||
      main.kind === "person")
  ) {
    if (!main || normalizeQuery(exactTitle.title) === norm)
      top = { type: "title", card: exactTitle };
  }
  if (!top && titles[0] && p.text) top = { type: "title", card: titles[0] };

  const group = (kinds: EntityKind[]) =>
    rankEntities(
      candidates.filter((c) => kinds.includes(c.kind)),
      p.text,
    )
      .filter((e) => !main || e.id !== main.id || top?.type !== "entity")
      .slice(0, 6)
      .map(toHit);
  const result = {
    top,
    titles,
    people: group(["person"]),
    companies: group(["company", "network"]),
    services: service && top?.type !== "entity" ? [toHit(service)] : group(["service"]),
    channels: group(["channel", "league"]),
    suggestion: null as string | null,
  };
  const nothing =
    titles.length === 0 &&
    !result.people.length &&
    !result.companies.length &&
    !result.channels.length;
  if (nothing || (titles.length === 0 && p.text)) result.suggestion = await didYouMean(p.raw);
  // Fuzzy match: nothing found, but a close spelling exists → show its results too.
  if (nothing && result.suggestion && !corrected) {
    const fixed = await smartSearch(result.suggestion, f, limit, true);
    return { ...fixed, suggestion: result.suggestion, ms: Math.round(performance.now() - start) };
  }
  return done(result);
}

/** exact name > prefix > word; then title count and popularity. */
function rankEntities(rows: EntityRow[], text: string): EntityRow[] {
  const norm = normalizeQuery(text);
  const score = (r: EntityRow) => {
    const name = normalizeQuery(r.name);
    const exact = name === norm || r.aliases.includes(`|${norm}|`) ? 100 : 0;
    const prefix = name.startsWith(norm) ? 20 : 0;
    return exact + prefix + Math.log10(1 + r.n) * 4 + Math.log10(1 + r.popularity) * 2;
  };
  return [...rows].sort((a, b) => score(b) - score(a));
}

/** Up to +0.3 for titles in the profile's favourite genres (ProfileId → Taste.genres). */
function tasteOf(profile?: string): (genres: string) => number {
  const weights =
    profile && profile in PROFILES ? PROFILES[profile as ProfileId].taste?.genres : undefined;
  if (!weights) return () => 0;
  const max = Math.max(...Object.values(weights), 1e-9);
  return (genres) => {
    let best = 0;
    for (const g of genres.split("|")) if (g && (weights[g] ?? 0) > best) best = weights[g];
    return (0.3 * best) / max;
  };
}

async function titleSearch(
  p: ParsedQuery,
  f: SearchFilters,
  limit: number,
  serviceId?: number,
): Promise<CardTitle[]> {
  const ws = ftsWords(p.text);
  if (ws.length === 0) return [];
  const w = titleFilters(p, f);
  const sql = ["title_fts MATCH ?", ...w.sql];
  const args: unknown[] = [ftsQuery(ws), ...w.args];
  if (serviceId !== undefined) {
    sql.push("title_fts.rowid IN (SELECT title_rowid FROM entity_titles WHERE entity_id = ?)");
    args.push(serviceId);
  }
  const rows = await run<
    {
      id: string;
      title: string;
      r: number;
      popularity: number;
      playable: number;
      providers: string;
      genres: string;
    }[]
  >(
    "title search",
    `SELECT t.id, t.title, bm25(title_fts, 10.0, 3.0, 1.0) AS r, t.popularity, t.playable, m.providers, t.genres
       FROM title_fts JOIN titles t ON t.rowid = title_fts.rowid
       JOIN search_meta m ON m.rowid = title_fts.rowid
      WHERE ${sql.join(" AND ")} ORDER BY r LIMIT 300`,
    args,
    "all",
  );
  const norm = normalizeQuery(p.text);
  const taste = tasteOf(f.profile);
  const score = (x: (typeof rows)[number]) => {
    const t = normalizeQuery(x.title);
    const exact = t === norm ? 40 : t.startsWith(norm) ? 12 : 0;
    // bm25 is negative (lower = better).
    return (
      exact -
      x.r +
      0.6 * Math.log10(1 + x.popularity) +
      (x.playable ? 0.4 : 0) +
      (x.providers.length > 2 ? 0.4 : 0) +
      taste(x.genres)
    );
  };
  const ids = rows
    .sort((a, b) => score(b) - score(a))
    .slice(0, limit)
    .map((x) => x.id);
  return getCardsByIds(ids);
}

async function likeSearch(
  p: ParsedQuery,
  f: SearchFilters,
  limit: number,
): Promise<Omit<SmartResult, "ms" | "understood">> {
  const base: Omit<SmartResult, "ms" | "understood"> = {
    top: null,
    titles: [],
    people: [],
    companies: [],
    services: [],
    channels: [],
    suggestion: null,
  };
  const seed = (
    await titleSearch({ ...p, text: p.like!, kind: undefined, genres: [] }, {}, 10)
  ).sort((a, b) => Number(b.art === "poster") - Number(a.art === "poster"))[0];
  if (!seed) return { ...base, suggestion: await didYouMean(p.like!) };
  const [full] = await getTitlesByIds([seed.id]);
  let cards = full ? await getCardsByIds(full.tmdbRecommendationIds.slice(0, 120)) : [];
  const kind = f.kind ?? p.kind;
  const free = (c: CardTitle) => !f.free || c.playable;
  const ofKind = cards.filter((c) => (!kind || c.kind === kind) && free(c));
  // "movies like dark" (a series): its recommendations are mostly series; keep them rather
  // than show nothing.
  cards = ofKind.length >= 6 ? ofKind : cards.filter(free);
  return { ...base, top: { type: "title", card: seed }, titles: cards.slice(0, limit) };
}

// ------------------------------------------------------------------ typo tolerance

/** Words the parser understands (genres, kinds, aliases, services): also valid corrections. */
const KNOWN = new Map<string, number>(
  [
    ...Object.keys(GENRE_WORDS),
    ...Object.keys(KIND_WORDS),
    ...ALIASES.flatMap((a) => a.match),
    ...SERVICES.flatMap((s) => s.match),
  ]
    .flatMap((m) => normalizeQuery(m).split(" "))
    .filter((w) => w.length >= 3)
    .map((w) => [w, 5000]),
);

/**
 * "Did you mean": each word may be replaced by a vocabulary word ≤ 2 edits away (≤ 1 for
 * short words) that is much more common. Candidates come from the terms index by first
 * letter and length, so only plausible words are compared.
 */
export async function didYouMean(raw: string): Promise<string | null> {
  const ws = normalizeQuery(raw).split(" ").filter(Boolean);
  let changed = false;
  const out = await Promise.all(
    ws.map(async (w) => {
      if (w.length < 3 || /\d/.test(w)) return w;
      const maxD = w.length <= 4 ? 1 : 2;
      const rows = await run<{ term: string; n: number }[]>(
        "terms",
        "SELECT term, n FROM terms WHERE first = ? AND len BETWEEN ? AND ?",
        [w[0], w.length - maxD, w.length + maxD],
        "all",
      );
      const cands = [
        ...rows,
        ...[...KNOWN].filter(([k]) => k[0] === w[0]).map(([term, n]) => ({ term, n })),
      ];
      const self = cands.find((c) => c.term === w)?.n ?? 0;
      let best = { term: w, s: Math.log10(1 + self) };
      for (const c of cands) {
        if (c.term === w || Math.abs(c.term.length - w.length) > maxD) continue;
        const d = editDistance(w, c.term);
        if (d > maxD) continue;
        const s = Math.log10(1 + c.n) - 0.6 * d;
        // A word not in the vocabulary takes its best near match; a known word only gives
        // way to a much more common one.
        if (self === 0 ? s > best.s || best.term === w : s > best.s + 0.3)
          best = { term: c.term, s };
      }
      if (best.term !== w) changed = true;
      return best.term;
    }),
  );
  return changed ? out.join(" ") : null;
}

function editDistance(a: string, b: string): number {
  // Damerau (adjacent transposition) Levenshtein.
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [
    i,
    ...Array(b.length).fill(0),
  ]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

// ------------------------------------------------------------------ autocomplete

export interface Suggestion {
  label: "Title" | "Person" | "Company" | "Service" | "Channel" | "League";
  name: string;
  sub: string | null;
  href: string;
  image: string | null;
}

/** Top ~6 suggestions for the nav search box (prefix matches; titles and entities mixed). */
export async function autocomplete(q: string): Promise<Suggestion[]> {
  const ws = ftsWords(q);
  if (ws.length === 0) return [];
  const norm = normalizeQuery(q);
  const [ents, titles] = await Promise.all([
    entityCandidates(q, 80),
    run<
      {
        id: string;
        slug: string;
        title: string;
        year: number | null;
        popularity: number;
        r: number;
      }[]
    >(
      "autocomplete titles",
      `SELECT t.id, t.slug, t.title, t.year, t.popularity, bm25(title_fts, 10.0, 0.0, 0.0) AS r
         FROM title_fts JOIN titles t ON t.rowid = title_fts.rowid
        WHERE title_fts MATCH ? ORDER BY r LIMIT 40`,
      [`name : ${ftsQuery(ws)}`],
      "all",
    ),
  ]);
  const scored: { s: number; x: Suggestion }[] = [];
  for (const t of titles) {
    const n = normalizeQuery(t.title);
    const s =
      (n === norm ? 100 : n.startsWith(norm) ? 30 : 0) - t.r + Math.log10(1 + t.popularity) * 3;
    scored.push({
      s,
      x: {
        label: "Title",
        name: t.title,
        sub: t.year ? String(t.year) : null,
        href: `/title/${t.slug}`,
        image: null,
      },
    });
  }
  const LABEL: Record<EntityKind, Suggestion["label"]> = {
    person: "Person",
    company: "Company",
    network: "Company",
    service: "Service",
    channel: "Channel",
    league: "League",
  };
  for (const e of rankEntities(ents, q).slice(0, 10)) {
    const n = normalizeQuery(e.name);
    const s =
      (n === norm || e.aliases.includes(`|${norm}|`)
        ? 110
        : n.startsWith(`${norm} `) || n.includes(` ${norm} `) || n.endsWith(` ${norm}`)
          ? 45 // whole word ("tom" → Tom Cruise before Tomokazu Seki)
          : n.startsWith(norm)
            ? 30
            : 5) +
      Math.log10(1 + e.n) * 4 +
      Math.log10(1 + e.popularity) * 5;
    scored.push({
      s,
      x: {
        label: LABEL[e.kind],
        name: e.name,
        sub: `${e.sub} · ${e.n} ${e.n === 1 ? "title" : "titles"}`,
        href: entityHref(e.kind, e.slug),
        image: e.image,
      },
    });
  }
  const seen = new Set<string>();
  return (
    scored
      .sort((a, b) => b.s - a.s)
      // One row per name: TMDB lists several "Netflix" companies.
      .filter(({ x }) => {
        const key = `${x.label}|${normalizeQuery(x.name)}`;
        return !seen.has(key) && !seen.has(x.href) && seen.add(key) && seen.add(x.href);
      })
      .slice(0, 6)
      .map(({ x }) => x)
  );
}
