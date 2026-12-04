// Writes the slim, read-only catalog the site ships with: data/catalog.db
// (titles only, plus indexed columns for browse/search; no API caches).
//   node scripts/export-catalog.ts [workDbPath] [outPath]
import fs from "node:fs";
import zlib from "node:zlib";
import Database from "better-sqlite3";
import type { Title } from "../src/lib/types.ts";
import { allTitles, openDb } from "./lib/db.ts";

const src = openDb(process.argv[2] ?? "data/catalog.sqlite");
const out = process.argv[3] ?? "data/catalog.db";
const tmp = `${out}.tmp`;
fs.rmSync(tmp, { force: true });

const db = new Database(tmp);
db.exec(`
  CREATE TABLE titles (
    id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL,
    search TEXT NOT NULL, year INTEGER, source TEXT NOT NULL, playable INTEGER NOT NULL,
    is_doc INTEGER NOT NULL, quality TEXT, popularity REAL NOT NULL, rating REAL,
    genres TEXT NOT NULL, data BLOB NOT NULL
  );
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);
const ins = db.prepare(
  `INSERT INTO titles VALUES (@id, @slug, @kind, @title, @search, @year, @source, @playable,
     @isDoc, @quality, @popularity, @rating, @genres, @data)`,
);
const titles = allTitles(src);
db.transaction((list: Title[]) => {
  for (const t of list) {
    ins.run({
      id: t.id,
      slug: t.slug,
      kind: t.kind,
      title: t.title,
      search: t.title.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, ""),
      year: t.year,
      source: t.source,
      playable: t.primarySource.type === "external" ? 0 : 1,
      isDoc: t.isDocumentary ? 1 : 0,
      quality: t.qualityLabel,
      popularity: t.popularity,
      rating: t.rating,
      // "|Drama|Comedy|" so LIKE '%|Drama|%' matches whole genre names
      genres: `|${t.genres.join("|")}|`,
      // brotli-compressed JSON keeps the shipped file well under GitHub's 100 MB limit
      data: zlib.brotliCompressSync(JSON.stringify(t), {
        params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 },
      }),
    });
  }
})(titles);
db.exec(`
  CREATE INDEX titles_pop ON titles(popularity DESC);
  CREATE INDEX titles_kind ON titles(kind, playable, popularity DESC);
  CREATE INDEX titles_doc ON titles(is_doc, playable, popularity DESC);
  CREATE INDEX titles_year ON titles(year);
`);
db.prepare("INSERT INTO meta VALUES ('exportedAt', ?), ('count', ?)").run(
  new Date().toISOString(),
  String(titles.length),
);
db.exec("VACUUM");
db.close();
fs.renameSync(tmp, out);
console.log(
  `exported ${titles.length} titles to ${out} (${(fs.statSync(out).size / 1e6).toFixed(1)} MB)`,
);
