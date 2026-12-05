// Smarter search data (BUILD_PLAN Phase 7, requested 5 Dec): people, companies and networks
// for every TMDB title in the catalog. One details call per title (credits appended):
//   - cast: top 15 billed (movies: credits; TV: aggregate_credits, whole run)
//   - crew: directors and writers (movies), creators + main directors (TV)
//   - production_companies, networks
// Written to its own file, data/credits.sqlite (no other job writes it), one row per title,
// so the job is resumable: a rerun skips titles already fetched. Low concurrency, memory-safe
// (one payload per worker, nothing accumulated).
//
//   node --max-old-space-size=1024 --env-file-if-exists=.env.local scripts/refetch-credits.ts
//     [--concurrency 4] [--max-minutes N] [--limit N]
import Database from "better-sqlite3";
import { tmdbGet } from "./lib/tmdb.ts";
import { parseArgs } from "./lib/util.ts";

const args = parseArgs(process.argv.slice(2));
const CONCURRENCY = Number(args.concurrency ?? 4);
const MAX_MS = Number(args["max-minutes"] ?? Infinity) * 60_000;
const LIMIT = Number(args.limit ?? Infinity);
const CAST_MAX = 15;

export interface CreditsRow {
  cast: {
    id: number;
    name: string;
    character: string;
    order: number;
    profile: string | null;
    popularity: number;
  }[];
  crew: {
    id: number;
    name: string;
    job: "Director" | "Writer" | "Creator";
    profile: string | null;
    popularity: number;
  }[];
  companies: { id: number; name: string; logo: string | null; country: string | null }[];
  networks: { id: number; name: string; logo: string | null; country: string | null }[];
}

interface Person {
  id: number;
  name: string;
  profile_path: string | null;
  popularity?: number;
}
interface Details {
  production_companies?: {
    id: number;
    name: string;
    logo_path: string | null;
    origin_country?: string;
  }[];
  networks?: { id: number; name: string; logo_path: string | null; origin_country?: string }[];
  created_by?: Person[];
  credits?: {
    cast?: (Person & { character?: string; order?: number })[];
    crew?: (Person & { job?: string; department?: string })[];
  };
  aggregate_credits?: {
    cast?: (Person & {
      roles?: { character?: string; episode_count?: number }[];
      order?: number;
      total_episode_count?: number;
    })[];
    crew?: (Person & {
      jobs?: { job?: string; episode_count?: number }[];
      total_episode_count?: number;
    })[];
  };
}

const src = new Database("data/catalog.sqlite", { readonly: true, fileMustExist: true });
const out = new Database("data/credits.sqlite");
out.pragma("journal_mode = WAL");
out.exec(`CREATE TABLE IF NOT EXISTS credits (
  kind TEXT NOT NULL, id INTEGER NOT NULL, data TEXT NOT NULL, fetched_at TEXT NOT NULL,
  PRIMARY KEY (kind, id))`);
const have = new Set(
  (out.prepare("SELECT kind || ':' || id AS k FROM credits").all() as { k: string }[]).map(
    (r) => r.k,
  ),
);
const todo = (
  src.prepare("SELECT kind, id FROM tmdb_raw").all() as { kind: "movie" | "tv"; id: number }[]
)
  .filter((r) => !have.has(`${r.kind}:${r.id}`))
  .slice(0, LIMIT);
src.close();
console.log(`credits: ${have.size} done, ${todo.length} to fetch (concurrency ${CONCURRENCY})`);

const ins = out.prepare("INSERT OR REPLACE INTO credits VALUES (?, ?, ?, ?)");
const img = (p: string | null | undefined) => p ?? null;

function shape(kind: "movie" | "tv", d: Details): CreditsRow {
  const cast: CreditsRow["cast"] = [];
  const crew: CreditsRow["crew"] = [];
  if (kind === "movie") {
    for (const c of [...(d.credits?.cast ?? [])]
      .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
      .slice(0, CAST_MAX)) {
      cast.push({
        id: c.id,
        name: c.name,
        character: c.character ?? "",
        order: c.order ?? 99,
        profile: img(c.profile_path),
        popularity: c.popularity ?? 0,
      });
    }
    for (const c of d.credits?.crew ?? []) {
      const job =
        c.job === "Director"
          ? "Director"
          : c.job === "Screenplay" || c.job === "Writer"
            ? "Writer"
            : null;
      if (job && !crew.some((x) => x.id === c.id && x.job === job)) {
        crew.push({
          id: c.id,
          name: c.name,
          job,
          profile: img(c.profile_path),
          popularity: c.popularity ?? 0,
        });
      }
    }
  } else {
    const ac = [...(d.aggregate_credits?.cast ?? [])]
      .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
      .slice(0, CAST_MAX);
    for (const c of ac) {
      cast.push({
        id: c.id,
        name: c.name,
        character: c.roles?.[0]?.character ?? "",
        order: c.order ?? 99,
        profile: img(c.profile_path),
        popularity: c.popularity ?? 0,
      });
    }
    for (const c of d.created_by ?? []) {
      crew.push({
        id: c.id,
        name: c.name,
        job: "Creator",
        profile: img(c.profile_path),
        popularity: c.popularity ?? 0,
      });
    }
    // The few directors with the most episodes.
    const dirs = (d.aggregate_credits?.crew ?? [])
      .map((c) => ({
        c,
        n: (c.jobs ?? [])
          .filter((j) => j.job === "Director")
          .reduce((s, j) => s + (j.episode_count ?? 0), 0),
      }))
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n)
      .slice(0, 3);
    for (const { c } of dirs) {
      crew.push({
        id: c.id,
        name: c.name,
        job: "Director",
        profile: img(c.profile_path),
        popularity: c.popularity ?? 0,
      });
    }
  }
  const org = (o: {
    id: number;
    name: string;
    logo_path: string | null;
    origin_country?: string;
  }) => ({
    id: o.id,
    name: o.name,
    logo: img(o.logo_path),
    country: o.origin_country || null,
  });
  return {
    cast,
    crew: crew.slice(0, 12),
    companies: (d.production_companies ?? []).slice(0, 8).map(org),
    networks: (d.networks ?? []).slice(0, 4).map(org),
  };
}

const t0 = Date.now();
let next = 0;
let done = 0;
let failed = 0;
async function worker(): Promise<void> {
  while (next < todo.length && Date.now() - t0 < MAX_MS) {
    const { kind, id } = todo[next++];
    try {
      const d = await tmdbGet<Details>(`/${kind}/${id}`, {
        append_to_response: kind === "tv" ? "aggregate_credits" : "credits",
      });
      ins.run(kind, id, JSON.stringify(shape(kind, d)), new Date().toISOString());
    } catch (e) {
      failed++; // 404 (title removed) or network: retried on the next run
      if (failed <= 5) console.log(`  ${kind}/${id}: ${String(e).slice(0, 120)}`);
    }
    if (++done % 500 === 0) {
      console.log(
        `${done}/${todo.length} (${(done / ((Date.now() - t0) / 1000)).toFixed(1)}/s, ${failed} failed)`,
      );
    }
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
out.close();
console.log(
  `credits finished: ${done - failed} fetched, ${failed} failed, ${todo.length - done} left for the next run`,
);
