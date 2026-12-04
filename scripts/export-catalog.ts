// Writes the slim, read-only catalog the site ships with: data/catalog.db
//   - titles: indexed columns for browse/search, a small `card` JSON, and the full Title
//     (brotli-compressed) for detail pages
//   - rows / row_items: every rule row of every profile and page, resolved once here
//     (ordered title ids, up to SEE_ALL_CAP each, so "See all" pages need no rule engine)
// Each export writes a new versioned file (data/catalog-<stamp>.db) and then points
// data/catalog.json at it, so a running server (which keeps the old file open; Windows can't
// replace open files) switches over without a restart. Older versions are deleted when free.
//   node scripts/export-catalog.ts [workDbPath]
import fs from "node:fs";
import zlib from "node:zlib";
import Database from "better-sqlite3";
import { PAGES } from "../src/config/pages.ts";
import { PROFILES, SHARED_ROWS } from "../src/config/profiles.ts";
import { toCard } from "../src/lib/card.ts";
import { resolveRule, type RuleContext } from "../src/lib/rules.ts";
import type { ProvidersByTitle, Row, RowRule, Title } from "../src/lib/types.ts";
import { allTitles, openDb } from "./lib/db.ts";

/** "See all" pages page through at most this many titles per row. */
const SEE_ALL_CAP = 1000;
/** Rows shown on a page are trimmed to this many cards. */
const ROW_DISPLAY = 40;
/** Rows with fewer titles than this are hidden. */
const MIN_ROW = 6;

const src = openDb(process.argv[2] ?? "data/catalog.sqlite");
const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
const outName = `catalog-${stamp}.db`;
const out = `data/${outName}`;
const tmp = `${out}.tmp`;
fs.rmSync(tmp, { force: true });

const providers = JSON.parse(fs.readFileSync("data/providers.json", "utf8")) as ProvidersByTitle;
const titles = allTitles(src);
const kv = (key: string): string | undefined =>
  (src.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined)
    ?.value;
const ctx: RuleContext = {
  currentYear: new Date().getFullYear(),
  seedSimilar: JSON.parse(kv("seedSimilar") ?? "{}") as Record<string, string[]>,
};

const db = new Database(tmp);
db.exec(`
  CREATE TABLE titles (
    id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL,
    search TEXT NOT NULL, year INTEGER, decade TEXT, length_bucket TEXT, source TEXT NOT NULL,
    playable INTEGER NOT NULL, is_doc INTEGER NOT NULL, quality TEXT, popularity REAL NOT NULL,
    rating REAL, genres TEXT NOT NULL
  );
  -- Heavy columns live apart so filters/counts only scan the small rows above.
  CREATE TABLE title_blobs (id TEXT PRIMARY KEY, card TEXT NOT NULL, data BLOB NOT NULL);
  -- Genre dropdowns. kind '*' = any kind; doc -1 = any, 1 = documentaries only, 0 = none.
  CREATE TABLE genres (
    kind TEXT NOT NULL, doc INTEGER NOT NULL, genre TEXT NOT NULL, n INTEGER NOT NULL,
    PRIMARY KEY (kind, doc, genre)
  ) WITHOUT ROWID;
  -- Facet index for filtered grids (NEXT_STEPS.md §2: no full-table scans). One entry per
  -- (title, facet it matches): 'all', 'g:<genre>', 'free', 'paid', 'hd', 'doc',
  -- 'd:<decade>', 'l:<length>'. A query walks ONE facet's range in popularity order and
  -- checks the other filters on the denormalised columns, so it reads only matching titles.
  CREATE TABLE facets (
    facet TEXT NOT NULL, kind TEXT NOT NULL, popularity REAL NOT NULL, id TEXT NOT NULL,
    playable INTEGER NOT NULL, is_doc INTEGER NOT NULL, quality TEXT, decade TEXT,
    length_bucket TEXT, genres TEXT NOT NULL,
    PRIMARY KEY (facet, kind, popularity DESC, id)
  ) WITHOUT ROWID;
  -- Pre-counted facet sizes: single-filter totals need no row reads at all.
  CREATE TABLE facet_counts (
    facet TEXT NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (facet, kind)
  ) WITHOUT ROWID;
  -- scope = profile id ("maurice") or page id ("page:movies")
  CREATE TABLE rows (
    scope TEXT NOT NULL, pos INTEGER NOT NULL, id TEXT NOT NULL, label TEXT NOT NULL,
    type TEXT NOT NULL, total INTEGER NOT NULL, PRIMARY KEY (scope, id)
  );
  CREATE TABLE row_items (
    scope TEXT NOT NULL, row_id TEXT NOT NULL, pos INTEGER NOT NULL, title_id TEXT NOT NULL,
    PRIMARY KEY (scope, row_id, pos)
  );
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);

// ---------------------------------------------------------------- titles
const ins = db.prepare(
  `INSERT INTO titles VALUES (@id, @slug, @kind, @title, @search, @year, @decade, @lengthBucket,
     @source, @playable, @isDoc, @quality, @popularity, @rating, @genres)`,
);
const insBlob = db.prepare("INSERT INTO title_blobs VALUES (?, ?, ?)");
db.transaction((list: Title[]) => {
  for (const t of list) {
    ins.run({
      id: t.id,
      slug: t.slug,
      kind: t.kind,
      title: t.title,
      search: t.title.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, ""),
      year: t.year,
      decade: t.decade,
      lengthBucket: t.lengthBucket,
      source: t.source,
      playable: t.primarySource.type === "external" ? 0 : 1,
      isDoc: t.isDocumentary ? 1 : 0,
      quality: t.qualityLabel,
      popularity: t.popularity,
      rating: t.rating,
      // "|Drama|Comedy|" so LIKE '%|Drama|%' matches whole genre names
      genres: `|${t.genres.join("|")}|`,
    });
    insBlob.run(
      t.id,
      JSON.stringify(toCard(t, providers[t.id] ?? [])),
      // brotli-compressed JSON keeps the shipped file small
      zlib.brotliCompressSync(JSON.stringify(t), {
        params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 },
      }),
    );
  }
})(titles);

// ---------------------------------------------------------------- facets (filtered grids)
const insFacet = db.prepare("INSERT INTO facets VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
const facetCounts = new Map<string, number>();
db.transaction(() => {
  for (const t of titles) {
    const playable = t.primarySource.type === "external" ? 0 : 1;
    const keys = [
      "all",
      playable ? "free" : "paid",
      ...t.genres.map((g) => `g:${g}`),
      ...(t.qualityLabel === "HD" ? ["hd"] : []),
      ...(t.isDocumentary ? ["doc"] : []),
      ...(t.decade ? [`d:${t.decade}`] : []),
      ...(t.lengthBucket ? [`l:${t.lengthBucket}`] : []),
    ];
    for (const k of keys) {
      insFacet.run(
        k,
        t.kind,
        t.popularity,
        t.id,
        playable,
        t.isDocumentary ? 1 : 0,
        t.qualityLabel,
        t.decade,
        t.lengthBucket,
        `|${t.genres.join("|")}|`,
      );
      facetCounts.set(`${k}\t${t.kind}`, (facetCounts.get(`${k}\t${t.kind}`) ?? 0) + 1);
    }
  }
  const insCount = db.prepare("INSERT INTO facet_counts VALUES (?, ?, ?)");
  for (const [key, n] of facetCounts) insCount.run(...key.split("\t"), n);
})();

// ---------------------------------------------------------------- genre lists (for dropdowns)
const insGenre = db.prepare("INSERT INTO genres VALUES (?, ?, ?, ?)");
db.transaction(() => {
  for (const kind of ["movie", "series", "*"]) {
    for (const doc of [-1, 1, 0]) {
      const counts = new Map<string, number>();
      for (const t of titles) {
        if (kind !== "*" && t.kind !== kind) continue;
        if (doc !== -1 && (t.isDocumentary ? 1 : 0) !== doc) continue;
        for (const g of t.genres) counts.set(g, (counts.get(g) ?? 0) + 1);
      }
      for (const [g, n] of counts) if (n >= 10) insGenre.run(kind, doc, g, n);
    }
  }
})();

// ---------------------------------------------------------------- rows
const insRow = db.prepare("INSERT INTO rows VALUES (?, ?, ?, ?, ?, ?)");
const insItem = db.prepare("INSERT INTO row_items VALUES (?, ?, ?, ?)");
const summary: Record<string, number> = {};

function writeRule(scope: string, pos: number, id: string, label: string, rule: RowRule): void {
  const list = resolveRule(titles, rule, ctx, SEE_ALL_CAP);
  if (list.length < MIN_ROW) return;
  insRow.run(scope, pos, id, label, "rule", list.length);
  list.forEach((t, i) => insItem.run(scope, id, i, t.id));
  summary[`${scope}/${id}`] = list.length;
}

db.transaction(() => {
  // Profiles: own rows first, then shared rows (an id already used is shown once).
  for (const [pid, profile] of Object.entries(PROFILES)) {
    const seen = new Set<string>();
    const rows: Row[] = [...profile.rows, ...SHARED_ROWS].filter((r) => {
      if (seen.has(r.id)) return false;
      seen.add(r.id);
      return true;
    });
    rows.forEach((r, pos) => {
      if (r.source.type === "rule") writeRule(pid, pos, r.id, r.label, r.source.rule);
      // personal / suggestion / live rows are filled in the browser (Phases 6b, 8)
      else insRow.run(pid, pos, r.id, r.label, r.source.type, 0);
    });
  }

  // Pages: listed rows, then one row per genre with enough titles.
  for (const page of Object.values(PAGES)) {
    const scope = `page:${page.id}`;
    let pos = 0;
    for (const r of page.rows) writeRule(scope, pos++, r.id, r.label, { ...r.rule, limit: 0 });
    if (page.genreRowsMin > 0 && page.kind) {
      const counts = new Map<string, number>();
      for (const t of titles) {
        if (t.kind !== page.kind) continue;
        for (const g of t.genres) counts.set(g, (counts.get(g) ?? 0) + 1);
      }
      [...counts]
        .filter(([, n]) => n >= page.genreRowsMin)
        .sort((a, b) => b[1] - a[1])
        .forEach(([g]) =>
          writeRule(scope, pos++, `genre-${g}`, g, {
            kind: page.kind ?? undefined,
            genres: [g],
            sort: "popularity",
            limit: 0,
          }),
        );
    }
  }
})();

db.exec(`
  -- Filtered grids use the facets table; title search moves to FTS5 in Phase 7.
  CREATE INDEX rows_order ON rows(scope, pos);
  ANALYZE;
`);
db.prepare(
  "INSERT INTO meta VALUES ('exportedAt', ?), ('count', ?), ('rowDisplay', ?), ('seeAllCap', ?)",
).run(new Date().toISOString(), String(titles.length), String(ROW_DISPLAY), String(SEE_ALL_CAP));
db.exec("VACUUM");
db.close();
fs.renameSync(tmp, out);
// Atomically repoint the site at the new file.
fs.writeFileSync(
  "data/catalog.json.tmp",
  JSON.stringify({ file: outName, exportedAt: new Date().toISOString() }),
);
fs.renameSync("data/catalog.json.tmp", "data/catalog.json");
// Remove older exports (and the pre-versioning catalog.db) unless a server still holds them.
for (const f of fs.readdirSync("data")) {
  if (f === outName || !/^catalog(-\d{14})?\.db$/.test(f)) continue;
  try {
    fs.rmSync(`data/${f}`);
  } catch {
    console.log(`  kept ${f} (in use; removed on a later export)`);
  }
}

const small = Object.entries(summary).filter(([, n]) => n < 30);
console.log(
  `exported ${titles.length} titles and ${Object.keys(summary).length} rule rows to ${out} (${(fs.statSync(out).size / 1e6).toFixed(1)} MB)`,
);
if (small.length) console.log("rows under 30:", small.map(([k, n]) => `${k}=${n}`).join(", "));
