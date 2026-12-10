// CI state for the cloud refresh (BUILD_PLAN Phase 10, Stage B step 5).
// The gitignored working databases (the ingest cache data/catalog.sqlite and the TMDB credits
// cache data/credits.sqlite) are kept as gzipped assets on a private GitHub Release tagged
// `ci-state`. If the state is missing or corrupt the job STOPS; it never falls back to a full
// re-ingest.
//
//   pack [dir]  (on Maurice's PC)  writes <dir>/catalog.sqlite.gz and credits.sqlite.gz
//                                  (default dir: ci-state/, gitignored) to upload by hand on
//                                  github.com -> Releases -> tag ci-state (pre-release, private repo).
//   restore     (CI)               downloads the assets and unpacks them into data/
//   save        (CI)               packs data/*.sqlite again and replaces the release assets
//
// restore/save use the `gh` CLI that GitHub-hosted runners ship with (needs GH_TOKEN).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import zlib from "node:zlib";
import Database from "better-sqlite3";

const TAG = "ci-state";
const DBS: { file: string; table: string }[] = [
  { file: "catalog.sqlite", table: "titles" },
  { file: "credits.sqlite", table: "credits" },
];
const cmd = process.argv[2];
const stateDir = path.resolve(process.argv[3] ?? "ci-state");

const gz = (from: string, to: string) =>
  pipeline(fs.createReadStream(from), zlib.createGzip({ level: 6 }), fs.createWriteStream(to));
const gunzip = (from: string, to: string) =>
  pipeline(fs.createReadStream(from), zlib.createGunzip(), fs.createWriteStream(to));
const gh = (...a: string[]) => execFileSync("gh", a, { stdio: "inherit" });

/** Opens read-only and checks the file is a healthy database that has the expected table. */
function check(file: string, table: string): number {
  const db = new Database(file, { readonly: true });
  try {
    const ok = db.pragma("quick_check", { simple: true });
    if (ok !== "ok") throw new Error(`${file}: quick_check says ${String(ok)}`);
    const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table);
    if (!has) throw new Error(`${file}: table ${table} is missing`);
    return (db.prepare(`SELECT count(*) n FROM "${table}"`).get() as { n: number }).n;
  } finally {
    db.close();
  }
}

async function pack(dir: string): Promise<string[]> {
  fs.mkdirSync(dir, { recursive: true });
  const out: string[] = [];
  for (const { file, table } of DBS) {
    const src = path.join("data", file);
    if (!fs.existsSync(src)) throw new Error(`${src} not found: nothing to pack`);
    // VACUUM INTO gives a clean single-file copy (no WAL), even while nothing else is writing.
    const tmp = path.join(dir, `${file}.tmp`);
    fs.rmSync(tmp, { force: true });
    const db = new Database(src, { readonly: true });
    db.exec(`VACUUM INTO '${tmp.replaceAll("'", "''")}'`);
    db.close();
    const rows = check(tmp, table);
    await gz(tmp, path.join(dir, `${file}.gz`));
    fs.rmSync(tmp);
    out.push(path.join(dir, `${file}.gz`));
    console.log(`packed ${file}: ${rows.toLocaleString()} rows in ${table}`);
  }
  return out;
}

if (cmd === "pack") {
  await pack(stateDir);
  console.log(`done. Upload the .gz files in ${stateDir} to a release tagged ${TAG}.`);
} else if (cmd === "restore") {
  fs.mkdirSync(stateDir, { recursive: true });
  try {
    gh("release", "download", TAG, "--dir", stateDir, "--pattern", "*.sqlite.gz", "--clobber");
  } catch {
    console.error(`STOP: no CI state. Release "${TAG}" with the .sqlite.gz assets is missing. Seed it from the PC (npm run ci-state -- pack). The job does not fall back to a full re-ingest.`);
    process.exit(1);
  }
  for (const { file, table } of DBS) {
    const gzFile = path.join(stateDir, `${file}.gz`);
    if (!fs.existsSync(gzFile)) {
      console.error(`STOP: ${file}.gz is missing from release ${TAG}.`);
      process.exit(1);
    }
    for (const suffix of ["", "-wal", "-shm"]) fs.rmSync(path.join("data", file + suffix), { force: true });
    try {
      await gunzip(gzFile, path.join("data", file));
      console.log(`restored ${file}: ${check(path.join("data", file), table).toLocaleString()} rows in ${table}`);
    } catch (e) {
      console.error(`STOP: ${file} is corrupt (${(e as Error).message}). Re-seed the state from the PC.`);
      process.exit(1);
    }
  }
} else if (cmd === "save") {
  const files = await pack(stateDir);
  gh("release", "upload", TAG, ...files, "--clobber");
  console.log(`state saved to release ${TAG}`);
} else {
  console.error("usage: ci-state.ts pack [dir] | restore [dir] | save [dir]");
  process.exit(1);
}
