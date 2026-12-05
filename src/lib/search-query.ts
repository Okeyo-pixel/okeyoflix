// Query understanding for smarter search (BUILD_PLAN Phase 7): rule-based, no paid APIs, no
// LLM calls. Turns "netflix thrillers", "tom hardy movies", "90s comedies", "free
// documentaries", "premier league highlights" or "movies like dark" into filters plus the
// words left to match (people, companies, leagues and titles are resolved against the index).
import {
  ALIASES,
  GENRE_WORDS,
  KIND_WORDS,
  SERVICES,
  normalizeQuery,
} from "@/config/search-aliases";
import type { Decade, LengthBucket, TitleKind } from "./types";

export interface ParsedQuery {
  /** Normalised input. */
  raw: string;
  /** Words left after filters were taken out (matched against titles and entities). */
  text: string;
  kind?: TitleKind;
  genres: string[];
  country?: string;
  documentary?: boolean;
  free?: boolean;
  hd?: boolean;
  decade?: Decade;
  lengthBucket?: LengthBucket;
  /** Service slug (src/config/search-aliases.ts SERVICES), e.g. "netflix". */
  service?: string;
  /** "movies like dark": the title to find recommendations for. */
  like?: string;
  /** Human-readable list of what was understood ("Netflix", "Thriller", "1990s"). */
  understood: string[];
}

type Phrase = { words: string[]; apply: (p: ParsedQuery) => void };

const tokens = (s: string) => s.split(" ").filter(Boolean);
/** "premier league" → "Premier League"; keeps "K-drama", "EPL"-style input readable. */
const titleCase = (s: string) =>
  s.replace(/(^|[\s-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

/** All recognised phrases, longest first (greedy longest match). */
const PHRASES: Phrase[] = (() => {
  const list: Phrase[] = [];
  for (const a of ALIASES) {
    for (const m of a.match) {
      list.push({
        words: tokens(normalizeQuery(m)),
        apply: (p) => {
          if (a.to) p.text = `${p.text} ${a.to}`.trim();
          if (a.genres) p.genres.push(...a.genres);
          if (a.kind) p.kind = a.kind;
          if (a.country) p.country = a.country;
          if (a.documentary) p.documentary = true;
          p.understood.push(titleCase(a.to ? a.to : m));
        },
      });
    }
  }
  for (const s of SERVICES) {
    for (const m of s.match) {
      list.push({
        words: tokens(normalizeQuery(m)),
        apply: (p) => {
          if (s.site === "free") p.free = true;
          else p.service = s.slug;
          p.understood.push(s.name);
        },
      });
    }
  }
  for (const [w, g] of Object.entries(GENRE_WORDS)) {
    list.push({ words: tokens(w), apply: (p) => (p.genres.push(g), p.understood.push(g)) });
  }
  for (const [w, k] of Object.entries(KIND_WORDS)) {
    list.push({
      words: tokens(w),
      apply: (p) => ((p.kind = k), p.understood.push(k === "movie" ? "Movies" : "Series")),
    });
  }
  list.push({ words: ["hd"], apply: (p) => ((p.hd = true), p.understood.push("HD")) });
  list.push({
    words: ["short"],
    apply: (p) => ((p.lengthBucket = "short"), p.understood.push("Short")),
  });
  return list.sort((a, b) => b.words.length - a.words.length);
})();

/** "90s", "1990s", "90's", "2000s" → "1990s"… */
function decadeOf(w: string): Decade | null {
  const m = /^(?:(19|20)?(\d)0)'?s$/.exec(w);
  if (!m) return null;
  const century = m[1] ?? (Number(m[2]) >= 3 ? "19" : "20");
  return `${century}${m[2]}0s`;
}

export function parseQuery(input: string): ParsedQuery {
  const raw = normalizeQuery(input).slice(0, 100);
  const p: ParsedQuery = { raw, text: "", genres: [], understood: [] };

  // "movies like dark", "shows similar to the office", "like breaking bad"
  const like = /^(?:(movies?|films?|shows?|series)\s+)?(?:like|similar to)\s+(.+)$/.exec(raw);
  if (like) {
    if (like[1]) p.kind = KIND_WORDS[like[1]] ?? (like[1].startsWith("show") ? "series" : "movie");
    p.like = like[2];
    p.understood.push(`Like “${like[2]}”`);
    return p;
  }

  const ws = tokens(raw);
  const left: string[] = [];
  for (let i = 0; i < ws.length;) {
    const dec = decadeOf(ws[i]);
    if (dec) {
      p.decade = dec;
      p.understood.push(dec);
      i++;
      continue;
    }
    const hit = PHRASES.find(
      (ph) => ph.words.length <= ws.length - i && ph.words.every((w, j) => ws[i + j] === w),
    );
    if (hit) {
      hit.apply(p);
      i += hit.words.length;
    } else {
      left.push(ws[i]);
      i++;
    }
  }
  p.text = [...left, p.text].filter(Boolean).join(" ").trim();
  p.genres = [...new Set(p.genres)];
  // A query that is only a name ("netflix", "showmax", "documentary") is also an entity
  // lookup: keep the words so the service/league itself can be the top result.
  return p;
}

/** True when the query was nothing but filters (no words left to match). */
export const filtersOnly = (p: ParsedQuery) => !p.text && !p.like;
