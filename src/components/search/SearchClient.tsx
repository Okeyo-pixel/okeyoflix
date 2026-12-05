"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PosterCard } from "@/components/cards/PosterCard";
import { SearchIcon } from "@/components/icons";
import { EntityList } from "@/components/search/EntityList";
import type { CardTitle } from "@/lib/card";
import type { SmartResult } from "@/lib/smart-search";
import { DECADES, lengthOptions } from "@/lib/filters";
import { useActiveProfile } from "@/lib/profile-store";

const DEBOUNCE_MS = 200;
const TOPICS = [
  ["documentary", "Documentary"],
  ["news", "News"],
  ["science", "Science"],
  ["africa", "Africa"],
  ["classic", "Classic"],
  ["sports", "Sports (all)"],
  ["football", "Football"],
  ["basketball", "Basketball"],
  ["combat", "Combat sports"],
  ["rugby", "Rugby"],
] as const;
const LANGUAGE_NAMES = new Intl.DisplayNames(["en"], { type: "language" });

interface Filters {
  kind: string;
  genre: string;
  topic: string;
  decade: string;
  length: string;
  lang: string;
  provider: string;
  hd: boolean;
  free: boolean;
}

/**
 * Live search: results update as you type (debounced), filters combine, "did you mean" when
 * nothing matches, popular titles when the box is empty. Sensitive titles show blurred cards.
 */
export function SearchClient({
  initialQuery,
  freeOnly,
  popular,
  genres,
  providers,
  languages,
}: {
  initialQuery: string;
  freeOnly: boolean;
  popular: CardTitle[];
  genres: string[];
  providers: string[];
  languages: string[];
}) {
  const router = useRouter();
  const profile = useActiveProfile();
  const [q, setQ] = useState(initialQuery);
  const [f, setF] = useState<Filters>({
    kind: "",
    genre: "",
    topic: "",
    decade: "",
    length: "",
    lang: "",
    provider: "",
    hd: false,
    // The profile's "Free only" toggle starts the Free filter on.
    free: freeOnly,
  });
  const [res, setRes] = useState<(SmartResult & { q: string }) | null>(null);
  const [error, setError] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const query = q.trim();
    const t = window.setTimeout(async () => {
      // Keep the URL shareable without adding history entries per keystroke.
      router.replace(query ? `/search?q=${encodeURIComponent(query)}` : "/search", {
        scroll: false,
      });
      if (!query) {
        setRes(null);
        return;
      }
      const p = new URLSearchParams({ q: query });
      if (profile) p.set("profile", profile);
      for (const [k, v] of Object.entries(f)) {
        if (v === true) p.set(k, "1");
        else if (typeof v === "string" && v) p.set(k, v);
      }
      const mine = ++seq.current;
      try {
        const r = await fetch(`/api/search?${p}`);
        if (!r.ok) throw new Error(String(r.status));
        const data = (await r.json()) as SmartResult;
        // Ignore answers to older keystrokes.
        if (mine === seq.current) {
          setRes({ q: query, ...data });
          setError(false);
        }
      } catch {
        if (mine === seq.current) setError(true);
      }
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [q, f, router, profile]);

  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((x) => ({ ...x, [k]: v }));
  const active = q.trim().length > 0;

  return (
    <div className="space-y-6">
      <h1 className="sr-only">Search</h1>
      <label className="relative block max-w-2xl">
        <span className="sr-only">Search titles</span>
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted [&_svg]:size-5">
          <SearchIcon />
        </span>
        <input
          type="search"
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Titles, people, leagues…"
          // Inline: room for the icon must not depend on generated CSS.
          style={{ paddingLeft: "2.75rem" }}
          className="h-12 w-full rounded-md border border-line bg-elevated pr-3 text-base text-fg placeholder:text-muted focus:border-accent focus:outline-none"
        />
      </label>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filters">
        <Select label="Type" value={f.kind} onChange={(v) => set("kind", v)}>
          <option value="">Any type</option>
          <option value="movie">Movies</option>
          <option value="series">Series</option>
        </Select>
        <Select label="Genre" value={f.genre} onChange={(v) => set("genre", v)}>
          <option value="">Any genre</option>
          {genres.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </Select>
        <Select label="Topic" value={f.topic} onChange={(v) => set("topic", v)}>
          <option value="">Any topic</option>
          {TOPICS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
        <Select label="Decade" value={f.decade} onChange={(v) => set("decade", v)}>
          <option value="">Any decade</option>
          {DECADES.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </Select>
        <Select label="Length" value={f.length} onChange={(v) => set("length", v)}>
          <option value="">Any length</option>
          {lengthOptions(null).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
        <Select label="Language" value={f.lang} onChange={(v) => set("lang", v)}>
          <option value="">Any language</option>
          {languages.map((l) => (
            <option key={l} value={l}>
              {languageName(l)}
            </option>
          ))}
        </Select>
        <Select label="Service" value={f.provider} onChange={(v) => set("provider", v)}>
          <option value="">Any service</option>
          {providers.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </Select>
        <Toggle label="HD only" on={f.hd} onChange={(v) => set("hd", v)} />
        <Toggle label="Free to watch" on={f.free} onChange={(v) => set("free", v)} />
      </div>

      <div aria-live="polite" className="space-y-4">
        {!active ? (
          <>
            <h2 className="text-lg font-semibold text-fg">Popular right now</h2>
            <Grid cards={popular} />
          </>
        ) : error ? (
          <p className="text-muted">Search isn&rsquo;t available right now. Try again.</p>
        ) : res === null ? (
          <p className="text-muted">Searching…</p>
        ) : (
          <Results res={res} onSuggest={setQ} />
        )}
      </div>
    </div>
  );
}

function languageName(code: string): string {
  try {
    return LANGUAGE_NAMES.of(code) ?? code;
  } catch {
    return code;
  }
}

/** Grouped results: top result, titles, people, companies & networks, services, channels & leagues. */
function Results({
  res,
  onSuggest,
}: {
  res: SmartResult & { q: string };
  onSuggest: (q: string) => void;
}) {
  const nothing =
    !res.top &&
    res.titles.length === 0 &&
    res.people.length + res.companies.length + res.services.length + res.channels.length === 0;
  const fuzzy = res.suggestion && (res.top || res.titles.length > 0);
  const suggestion = res.suggestion && (
    <p className="text-muted">
      {fuzzy ? "Showing results for" : "Did you mean"}{" "}
      <button
        type="button"
        onClick={() => onSuggest(res.suggestion ?? "")}
        className="font-semibold text-accent underline-offset-4 hover:underline"
      >
        {res.suggestion}
      </button>
      {fuzzy ? "." : "?"}
    </p>
  );
  if (nothing) {
    return (
      <div className="space-y-2">
        <p className="text-fg">Nothing matches &ldquo;{res.q}&rdquo;.</p>
        {suggestion}
      </div>
    );
  }
  const top = res.top;
  return (
    <div className="space-y-8">
      {suggestion}
      {res.understood.length > 0 && (
        <p className="text-sm text-muted">
          Showing: <span className="text-fg">{res.understood.join(" · ")}</span>
        </p>
      )}
      {top && (
        <section aria-label="Top result" className="space-y-3">
          <h2 className="text-lg font-semibold text-fg">Top result</h2>
          {top.type === "entity" ? (
            <EntityList entities={[top.entity]} large />
          ) : (
            <div className="w-40 md:w-48">
              <PosterCard card={top.card} fluid wide={top.card.art !== "poster"} priority />
            </div>
          )}
        </section>
      )}
      {res.titles.length > 0 && (
        <section aria-label="Titles" className="space-y-3">
          <h2 className="text-lg font-semibold text-fg">
            Titles{" "}
            <span className="text-sm font-normal text-muted">
              {res.titles.length === 48 ? "top 48" : res.titles.length}
            </span>
          </h2>
          <Grid cards={res.titles} />
        </section>
      )}
      <Group title="People" items={res.people} />
      <Group title="Companies & Networks" items={res.companies} />
      <Group title="Services" items={res.services} />
      <Group title="Channels & Leagues" items={res.channels} />
    </div>
  );
}

function Group({ title, items }: { title: string; items: SmartResult["people"] }) {
  if (items.length === 0) return null;
  return (
    <section aria-label={title} className="space-y-3">
      <h2 className="text-lg font-semibold text-fg">{title}</h2>
      <EntityList entities={items} />
    </section>
  );
}

/** Card rules: real posters 2:3; 16:9 art and designed tiles in a landscape grid. */
function Grid({ cards }: { cards: CardTitle[] }) {
  const posters = cards.filter((c) => c.art === "poster");
  const wide = cards.filter((c) => c.art !== "poster");
  return (
    <div className="space-y-3">
      {posters.length > 0 && (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 md:gap-3 lg:grid-cols-6 xl:grid-cols-8">
          {posters.map((c, i) => (
            <PosterCard key={c.id} card={c} fluid priority={i < 8} />
          ))}
        </div>
      )}
      {wide.length > 0 && (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-3 lg:grid-cols-4">
          {wide.map((c, i) => (
            <PosterCard key={c.id} card={c} fluid wide priority={posters.length === 0 && i < 4} />
          ))}
        </div>
      )}
    </div>
  );
}

function Select({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label>
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`h-9 rounded-full border bg-bg px-3 text-sm ${
          value ? "border-accent text-fg" : "border-line text-muted"
        }`}
      >
        {children}
      </select>
    </label>
  );
}

function Toggle({
  label,
  on,
  onChange,
}: {
  label: string;
  on: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(!on)}
      className={`h-9 rounded-full border px-3 text-sm font-semibold ${
        on ? "border-accent bg-accent text-on-accent" : "border-line text-fg hover:bg-hover"
      }`}
    >
      {label}
    </button>
  );
}
