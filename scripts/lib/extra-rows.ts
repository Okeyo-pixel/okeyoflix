// Extra rows for the endless feed (NEXT_STEPS §8.1), generated at export so each batch at
// request time is a primary-key lookup. Rows from different generators are interleaved
// (round-robin) so the feed keeps changing character as you scroll.
import {
  captivationScore,
  fitsAudience,
  isPlayable,
  passesQuality,
  tasteMatch,
} from "../../src/lib/rules.ts";
import type { RuleContext } from "../../src/lib/rules.ts";
import type { Profile, Title } from "../../src/lib/types.ts";

export interface ExtraRow {
  id: string;
  label: string;
  /** Best first; the export keeps the first EXTRA_POOL. */
  titles: Title[];
}

/** Titles kept per extra row (requests sample ~40 of them). */
export const EXTRA_POOL = 120;
/** Rows with fewer qualifying titles are skipped. */
const MIN_EXTRA = 10;
/** Upper bound of extra rows per scope (30+ batches of 5 need 150+). */
const MAX_EXTRA = 500;

const PLURAL: Record<string, string> = {
  Thriller: "Thrillers",
  Mystery: "Mysteries",
  Crime: "Crime Stories",
  Drama: "Dramas",
  Romance: "Romances",
  Comedy: "Comedies",
  Documentary: "Documentaries",
  Family: "Family Stories",
  Soap: "Soaps",
  Horror: "Horror",
  Action: "Action",
  Adventure: "Adventures",
  Animation: "Animation",
  Western: "Westerns",
  War: "War Stories",
  History: "History",
  Music: "Music Stories",
  "Science Fiction": "Sci-Fi",
  "Sci-Fi & Fantasy": "Sci-Fi & Fantasy",
  "Action & Adventure": "Action & Adventure",
  "War & Politics": "War & Politics",
  Fantasy: "Fantasy",
  Reality: "Reality TV",
  Kids: "Kids' Shows",
  News: "News",
  "TV Movie": "TV Movies",
};
const plural = (g: string): string => PLURAL[g] ?? g;

/** "1990s" -> "90s", "2010s" -> "2010s", "1950s" -> "50s". */
const decadeLabel = (d: string): string => (d.startsWith("19") ? d.slice(2) : d);

const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const languageNames = new Intl.DisplayNames(["en"], { type: "language" });
function languageName(code: string): string {
  try {
    return languageNames.of(code) ?? code;
  } catch {
    return code;
  }
}

/** Round-robin merge of several row lists, skipping duplicate ids. */
function interleave(groups: ExtraRow[][]): ExtraRow[] {
  const out: ExtraRow[] = [];
  const ids = new Set<string>();
  for (let i = 0; groups.some((g) => i < g.length); i++) {
    for (const g of groups) {
      const r = g[i];
      if (!r || ids.has(r.id)) continue;
      ids.add(r.id);
      out.push(r);
    }
  }
  return out.slice(0, MAX_EXTRA);
}

function make(id: string, label: string, list: Title[]): ExtraRow | null {
  return list.length >= MIN_EXTRA ? { id, label, titles: list.slice(0, EXTRA_POOL) } : null;
}

const has = <T>(x: T | null): x is T => x !== null;

/** TMDB keywords that describe production, not story ("based on novel", "sequel"...). */
const META_KEYWORD =
  /based on|director|stinger|credits|sequel|remake|biography|anime|duringcredits|lgbt|woman|female protagonist|male protagonist|^\d|aftercredits|cartoon|live action|reboot|spin off|short film|miniseries|tv movie|adaptation|title spoken/;

const titleCase = (s: string): string =>
  s
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .replace(/\b(I{1,3}|Iv|Vi{0,3})\b/g, (m) => m.toUpperCase()) // World War II
    .replace(/\bAnd\b/g, "and")
    .replace(/\bOf\b/g, "of");

/** TMDB's mood/tone keywords: "Cheerful Picks" rather than "Cheerful Stories". */
const MOODS = new Set(
  "admiring adoring amused angry anxious appreciative approving awestruck bold cautionary celebratory cheerful comforting compassionate complex critical defiant depressing dignified dramatic earnest empathetic frightened shocking disturbing bleak gritty sinister suspicious vengeful exhilarated factual frantic hilarious hopeful horrified informative inspirational intense intimate introspective joyous melancholy nostalgic playful powerful provocative reflective romantic sad sarcastic suspenseful sympathetic tense tragic vibrant whimsical witty educational absurd dark audacious ambiguous assertive candid callous enthusiastic excited grim harsh hateful kind loving mysterious ominous outrageous pessimistic optimistic serene sentimental somber tender thoughtful touching wistful".split(
    " ",
  ),
);
const SPECIAL: Record<string, string> = {
  "black and white": "In Black & White",
  "gay theme": "LGBTQ+ Stories",
  sitcom: "Sitcoms",
  musical: "Musicals",
  docudrama: "Docudramas",
  christmas: "Christmas Favourites",
  "romantic comedy": "Romantic Comedies",
  romcom: "Rom-Coms",
  "love story": "Love Stories",
};

/** Row title for a keyword row, or null when the keyword makes a poor row. */
function keywordLabel(raw: string): string | null {
  const k = raw.trim().replace(/\s+/g, " ");
  if (SPECIAL[k]) return SPECIAL[k];
  if (k === "documentary" || k === "interview" || k === "archive footage") return null;
  if (MOODS.has(k)) return `${titleCase(k)} Picks`;
  if (k.endsWith(" documentary")) return `${titleCase(k.slice(0, -12))} Documentaries`;
  if (k.includes(", ")) return `Set in ${titleCase(k.split(", ")[0])}`;
  return `${titleCase(k)} Stories`;
}

/** "<Keyword> Stories" rows from the most common story keywords in an (ordered) list. */
function keywordRows(list: Title[], max: number): ExtraRow[] {
  const counts = new Map<string, number>();
  for (const t of list)
    for (const k of new Set(t.keywords.map((x) => x.toLowerCase())))
      if (!META_KEYWORD.test(k)) counts.set(k, (counts.get(k) ?? 0) + 1);
  return [...counts]
    .filter(([, n]) => n >= MIN_EXTRA)
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => [k, keywordLabel(k)] as const)
    .filter((e): e is readonly [string, string] => e[1] !== null)
    .slice(0, max)
    .map(([k, label]) =>
      make(
        `kw-${slug(k)}`,
        label,
        list.filter((t) => t.keywords.some((x) => x.toLowerCase() === k)),
      ),
    )
    .filter(has);
}

/**
 * Recommender profiles (Maurice, RGee): every extra row stays taste-matched, fits the
 * profile's audience (languages / excluded kinds) and passes the §7.2 quality bar.
 */
export function recommenderExtras(
  titles: Title[],
  profile: Profile,
  ctx: RuleContext,
  quality: { minRating: number; movieVotes: number; seriesVotes: number },
): ExtraRow[] {
  const taste = profile.taste;
  const audience = profile.audience;
  if (!taste || !audience) return [];
  const avoid = taste.avoidGenres ?? [];
  const passes = (t: Title): boolean =>
    !avoid.some((g) => t.genres.includes(g)) &&
    // The profile's lower bar (RGee: African / reality titles) applies here too.
    passesQuality(t, quality, ctx) &&
    fitsAudience(t, audience, ctx);
  const base = titles.filter(passes);
  const score = new Map(base.map((t) => [t.id, captivationScore(t, ctx)]));
  const match = new Map(base.map((t) => [t.id, tasteMatch(t, taste, ctx)]));
  const byScore = (list: Title[]): Title[] =>
    [...list].sort((a, b) => (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0));
  // "Taste-matched": a real overlap with the profile's genres / keywords / seeds.
  const matched = byScore(base.filter((t) => (match.get(t.id) ?? 0) >= 0.6));
  const byId = new Map(base.map((t) => [t.id, t]));
  const kw = (t: Title): Set<string> => new Set(t.keywords.map((k) => k.toLowerCase()));

  // 1. Sub-genre / keyword themes (configured per profile).
  const themes = (profile.themes ?? [])
    .map((th) =>
      make(
        `theme-${slug(th.label)}`,
        th.label,
        byScore(
          base.filter((t) => {
            if (th.kind && t.kind !== th.kind) return false;
            if (th.genres && !th.genres.some((g) => t.genres.includes(g))) return false;
            const k = kw(t);
            const country = th.originCountries?.some((c) => t.originCountries.includes(c));
            return (country || th.keywords.some((x) => k.has(x))) && (match.get(t.id) ?? 0) >= 0.3;
          }),
        ),
      ),
    )
    .filter(has);

  // 2. "Because you liked <title>": TMDB recommendations of the profile's top matches.
  // Seeds must be strong matches (not just a shared broad genre).
  const because = matched
    .filter((t) => t.tmdbRecommendationIds.length > 0 && (match.get(t.id) ?? 0) >= 1)
    .slice(0, 400)
    .map((seed) =>
      make(
        `because-${seed.id}`,
        `Because you liked ${seed.title}`,
        byScore(
          seed.tmdbRecommendationIds
            .map((id) => byId.get(id))
            .filter((t): t is Title => !!t && (match.get(t.id) ?? 0) >= 0.45),
        ),
      ),
    )
    .filter(has);

  const tasteGenres = Object.entries(taste.genres)
    .filter(([, w]) => w >= 0.25)
    .sort((a, b) => b[1] - a[1])
    .map(([g]) => g);

  // 3. Decade rows within their genres ("90s Thrillers").
  const decades = [...new Set(matched.map((t) => t.decade).filter((d): d is string => !!d))]
    .sort()
    .reverse();
  const decadeRows = tasteGenres
    .flatMap((g) =>
      decades.map((d) =>
        make(
          `decade-${slug(g)}-${d}`,
          `${decadeLabel(d)} ${plural(g)}`,
          matched.filter((t) => t.decade === d && t.genres.includes(g)),
        ),
      ),
    )
    .filter(has);

  // 4. "Starring <actor>": actors billed in the top 5 of several taste matches.
  const actorCount = new Map<string, number>();
  for (const t of matched)
    for (const c of t.cast.slice(0, 5)) actorCount.set(c.name, (actorCount.get(c.name) ?? 0) + 1);
  const starring = [...actorCount]
    .filter(([, n]) => n >= MIN_EXTRA)
    .sort((a, b) => b[1] - a[1])
    .map(([name]) =>
      make(
        `starring-${slug(name)}`,
        `Starring ${name}`,
        matched.filter((t) => t.cast.slice(0, 5).some((c) => c.name === name)),
      ),
    )
    .filter(has);

  // 5. Kind x genre ("Thriller Series", "Romance Movies") and genre pairs ("Crime & Mystery").
  const kindRows = tasteGenres
    .flatMap((g) =>
      (["series", "movie"] as const).map((k) =>
        make(
          `kind-${k}-${slug(g)}`,
          `${g} ${k === "series" ? "Series" : "Movies"}`,
          matched.filter((t) => t.kind === k && t.genres.includes(g)),
        ),
      ),
    )
    .filter(has);
  const pairs = tasteGenres
    .flatMap((a, i) =>
      tasteGenres.slice(i + 1).map((b) =>
        make(
          `pair-${slug(a)}-${slug(b)}`,
          `${a} & ${b}`,
          matched.filter((t) => t.genres.includes(a) && t.genres.includes(b)),
        ),
      ),
    )
    .filter(has);

  // 6. Decade x kind within their genres ("2010s Drama Series") and story keywords.
  const decadeKind = tasteGenres
    .flatMap((g) =>
      decades.flatMap((d) =>
        (["series", "movie"] as const).map((k) =>
          make(
            `decade-${k}-${slug(g)}-${d}`,
            `${decadeLabel(d)} ${g} ${k === "series" ? "Series" : "Movies"}`,
            matched.filter((t) => t.kind === k && t.decade === d && t.genres.includes(g)),
          ),
        ),
      ),
    )
    .filter(has);
  const keywords = keywordRows(matched, 150);

  return interleave([themes, because, keywords, decadeRows, starring, kindRows, pairs, decadeKind]);
}

/** Explore and section pages: cycle through genres, decades, kinds, languages, mixed rows. */
export function browseExtras(titles: Title[]): ExtraRow[] {
  const byPop = [...titles].sort((a, b) => b.popularity - a.popularity);
  const genreCounts = new Map<string, number>();
  for (const t of byPop)
    for (const g of t.genres) genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
  const genres = [...genreCounts]
    .filter(([, n]) => n >= 40)
    .sort((a, b) => b[1] - a[1])
    .map(([g]) => g);
  const decades = [...new Set(byPop.map((t) => t.decade).filter((d): d is string => !!d))]
    .sort()
    .reverse();
  const kinds = [...new Set(byPop.map((t) => t.kind))];

  const genreDecade = genres
    .flatMap((g) =>
      decades.map((d) =>
        make(
          `decade-${slug(g)}-${d}`,
          `${decadeLabel(d)} ${plural(g)}`,
          byPop.filter((t) => t.decade === d && t.genres.includes(g)),
        ),
      ),
    )
    .filter(has);

  const acclaimed = genres
    .map((g) =>
      make(
        `acclaimed-${slug(g)}`,
        `Highly Rated ${plural(g)}`,
        byPop.filter((t) => t.genres.includes(g) && (t.rating ?? 0) >= 7.5 && t.voteCount >= 200),
      ),
    )
    .filter(has);
  const gems = genres
    .map((g) =>
      make(
        `gems-${slug(g)}`,
        `Hidden Gems: ${plural(g)}`,
        byPop.filter(
          (t) =>
            t.genres.includes(g) &&
            (t.rating ?? 0) >= 7 &&
            t.voteCount >= 30 &&
            t.voteCount <= 1500,
        ),
      ),
    )
    .filter(has);
  // "Free <genre>" only where the scope mixes free and paid titles.
  const allFree = byPop.every(isPlayable);
  const free = (allFree ? [] : genres)
    .map((g) =>
      make(
        `free-${slug(g)}`,
        `Free ${plural(g)}`,
        byPop.filter((t) => t.genres.includes(g) && isPlayable(t)),
      ),
    )
    .filter(has);
  const kindRows =
    kinds.length > 1
      ? genres
          .flatMap((g) =>
            kinds.map((k) =>
              make(
                `kind-${k}-${slug(g)}`,
                `${g} ${k === "series" ? "Series" : "Movies"}`,
                byPop.filter((t) => t.kind === k && t.genres.includes(g)),
              ),
            ),
          )
          .filter(has)
      : [];

  const langCounts = new Map<string, number>();
  for (const t of byPop)
    if (t.originalLanguage && t.originalLanguage !== "en")
      langCounts.set(t.originalLanguage, (langCounts.get(t.originalLanguage) ?? 0) + 1);
  const languages = [...langCounts]
    .filter(([, n]) => n >= MIN_EXTRA)
    .sort((a, b) => b[1] - a[1])
    .flatMap(([code]) => {
      const name = languageName(code);
      const all = byPop.filter((t) => t.originalLanguage === code);
      return [
        make(`lang-${code}`, `${name}-Language Picks`, all),
        ...genres.slice(0, 8).map((g) =>
          make(
            `lang-${code}-${slug(g)}`,
            `${name} ${plural(g)}`,
            all.filter((t) => t.genres.includes(g)),
          ),
        ),
      ];
    })
    .filter(has);

  const topicCounts = new Map<string, number>();
  for (const t of byPop)
    for (const x of t.topics) topicCounts.set(x, (topicCounts.get(x) ?? 0) + 1);
  const TOPIC_LABEL: Record<string, string> = {
    africa: "Stories from Africa",
    science: "Science & Discovery",
    space: "Space & Beyond",
    nature: "The Natural World",
    history: "History Uncovered",
    classic: "Timeless Classics",
    sports: "Sports Stories",
    news: "News & Current Affairs",
  };
  const topics = [...topicCounts]
    // Only topics with a proper label (source tags like "archive" or "film" aren't rows).
    .filter(([x, n]) => n >= MIN_EXTRA && TOPIC_LABEL[x])
    .map(([x]) =>
      make(
        `topic-${slug(x)}`,
        TOPIC_LABEL[x],
        byPop.filter((t) => t.topics.includes(x)),
      ),
    )
    .filter(has);

  const keywords = keywordRows(byPop, 200);
  return interleave([genreDecade, acclaimed, keywords, languages, kindRows, gems, topics, free]);
}
