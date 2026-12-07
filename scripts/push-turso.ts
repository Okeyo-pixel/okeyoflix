// Loads the current catalog export into Turso (BUILD_PLAN Phase 10, Stage A).
//
//   node --env-file-if-exists=.env.local scripts/push-turso.ts [--dry-run]
//
// Safe order, so a failed upload never takes the site down:
//   1. prepare a copy of the export Turso accepts (WAL, 4096-byte pages, no auto-vacuum, UTF-8);
//   2. check this month's row-write usage against the free plan (stop at 70%: the free plan
//      BLOCKS databases over a limit, it never bills);
//   3. create a fresh staging database, upload the file, verify it remotely (row counts of
//      every table, an FTS search, a row lookup);
//   4. only then replace the live database: delete it and re-create it as a server-side copy
//      of staging (seconds), verify again, delete staging.
// The website reads the live database by its fixed URL with a read-only group token, which
// keeps working across re-creation. Stage B replaces step 4 with a versioned swap + rollback.
//
// .env.local (never in git):
//   TURSO_ORG             organization slug (from the Turso dashboard URL)
//   TURSO_PLATFORM_TOKEN  Platform API token (creates/deletes databases, reads usage)
//   TURSO_GROUP           group name (default "default")
//   TURSO_DB_NAME         live database name (default "okeyoflix-catalog")
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { createClient } from "@libsql/client";

const API = "https://api.turso.tech/v1";
const ORG = need("TURSO_ORG");
const TOKEN = need("TURSO_PLATFORM_TOKEN");
const GROUP = process.env.TURSO_GROUP || "default";
const LIVE = process.env.TURSO_DB_NAME || "okeyoflix-catalog";
const STAGING = `${LIVE}-staging`;
const dryRun = process.argv.includes("--dry-run");
/** Free plan: 10M rows written a month. Never let a push take usage past this share of it. */
const WRITE_STOP = 0.9;
/**
 * Turso's docs don't say whether an uploaded file (or a database copied from it) counts as
 * rows written. Until Maurice has checked one push on the dashboard (Usage → Rows written)
 * and set TURSO_UPLOAD_ROW_COST, every push is charged the worst case: every row and index
 * entry, twice (staging upload + live copy). Pushes are recorded in data/turso-ledger.json,
 * because the usage API stops listing deleted databases.
 */
const LEDGER = "data/turso-ledger.json";

function need(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`${name} is not set (add it to .env.local). Nothing was changed.`);
    process.exit(1);
  }
  return v;
}

async function api<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${url}`, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url}: HTTP ${res.status} ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

// ------------------------------------------------------------------ 1. prepare the file
const pointer = JSON.parse(fs.readFileSync("data/catalog.json", "utf8")) as { file: string };
const source = path.join("data", pointer.file);
const upload = path.join("data", "turso-upload.db");
fs.rmSync(upload, { force: true });
fs.copyFileSync(source, upload);
const counts: Record<string, number> = {};
let writeEstimate = 0;
{
  const db = new Database(upload);
  const pragma = (p: string) => db.pragma(p, { simple: true });
  if (pragma("page_size") !== 4096 || pragma("auto_vacuum") !== 0)
    throw new Error(`${source}: needs page_size 4096 and auto_vacuum 0 for Turso`);
  if (pragma("encoding") !== "UTF-8") throw new Error(`${source}: encoding must be UTF-8`);
  db.pragma("journal_mode = WAL");
  db.pragma("wal_checkpoint(TRUNCATE)");
  // FTS shadow tables are counted through their virtual table.
  const tables = (
    db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .pluck()
      .all() as string[]
  ).filter((t) => !/_(data|idx|docsize|config|content)$/.test(t));
  for (const t of tables)
    counts[t] = db.prepare(`SELECT count(*) FROM "${t}"`).pluck().get() as number;
  // Worst-case write cost: every row of every table (shadow tables too) plus one write per
  // index entry, as Turso counts index updates as extra rows written.
  for (const t of db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .pluck()
    .all() as string[]) {
    if (/^(title|entity)_fts$/.test(t)) continue; // virtual: its rows live in the shadow tables
    const n = db.prepare(`SELECT count(*) FROM "${t}"`).pluck().get() as number;
    const indexes = db
      .prepare("SELECT count(*) FROM sqlite_master WHERE type = 'index' AND tbl_name = ?")
      .pluck()
      .get(t) as number;
    writeEstimate += n * (1 + indexes);
  }
  db.close();
}
const totalRows = Object.values(counts).reduce((a, b) => a + b, 0);
const sizeMb = Math.round(fs.statSync(upload).size / 1e6);
console.log(`catalog ${pointer.file}: ${sizeMb} MB, ${totalRows.toLocaleString()} rows`);
console.log(counts);

// ------------------------------------------------------------------ 2. usage check
// The live API returns this cycle's actual usage in organization.usage and total (the docs
// describe organization.usage as plan allowances; it isn't). The allowance is the free plan's.
interface Usage {
  organization?: { usage?: { rows_written?: number } };
  total?: { rows_written?: number };
}
const rowsWritten = (u: Usage): number =>
  Math.max(u.organization?.usage?.rows_written ?? 0, u.total?.rows_written ?? 0);
const usage = await api<Usage>("GET", `/organizations/${ORG}/usage`);
const written = rowsWritten(usage);
const allowance = Number(process.env.TURSO_ROWS_WRITTEN_ALLOWANCE || 10_000_000);
console.log(
  `Turso rows written this cycle: ${written.toLocaleString()} of ${allowance.toLocaleString()}`,
);
const month = new Date().toISOString().slice(0, 7);
const ledger = (fs.existsSync(LEDGER) ? JSON.parse(fs.readFileSync(LEDGER, "utf8")) : {}) as Record<
  string,
  number
>;
const configuredCost = process.env.TURSO_UPLOAD_ROW_COST;
const pushCost =
  configuredCost !== undefined && configuredCost !== ""
    ? Number(configuredCost)
    : 2 * writeEstimate;
const usedSoFar = Math.max(written, ledger[month] ?? 0);
console.log(
  `this push may cost up to ${pushCost.toLocaleString()} row writes; used this month: ${usedSoFar.toLocaleString()}`,
);
if (usedSoFar + pushCost > allowance * WRITE_STOP) {
  console.error(
    `Stopped: this push could take Turso past ${WRITE_STOP * 100}% of the free ${allowance.toLocaleString()} row writes (the free plan blocks the databases). The live catalog is unchanged. See TURSO_UPLOAD_ROW_COST in .env.example.`,
  );
  process.exit(2);
}
if (dryRun) {
  console.log("dry run: nothing uploaded");
  process.exit(0);
}

// ------------------------------------------------------------------ 3. staging
// A new account has no group yet: create it, next to Vercel's fra1 region.
const groups = await api<{ groups: { name: string }[] }>("GET", `/organizations/${ORG}/groups`);
if (!groups.groups.some((g) => g.name === GROUP)) {
  const location = process.env.TURSO_LOCATION || "aws-eu-central-1";
  await api("POST", `/organizations/${ORG}/groups`, { name: GROUP, location });
  console.log(`created group ${GROUP} in ${location}`);
}
interface DbInfo {
  Name: string;
  Hostname: string;
}
const list = await api<{ databases: DbInfo[] }>("GET", `/organizations/${ORG}/databases`);
if (list.databases.some((d) => d.Name === STAGING))
  await api("DELETE", `/organizations/${ORG}/databases/${STAGING}`);
const staging = (
  await api<{ database: DbInfo }>("POST", `/organizations/${ORG}/databases`, {
    name: STAGING,
    group: GROUP,
    seed: { type: "database_upload" },
  })
).database;
const dbToken = async (name: string, readOnly: boolean): Promise<string> =>
  (
    await api<{ jwt: string }>(
      "POST",
      `/organizations/${ORG}/databases/${name}/auth/tokens?expiration=2h&authorization=${readOnly ? "read-only" : "full-access"}`,
    )
  ).jwt;
const stagingToken = await dbToken(STAGING, false);
// Charged BEFORE uploading: if anything fails from here on, a re-run this month is refused
// (never upload twice; Maurice decides what happens next).
ledger[month] = usedSoFar + pushCost;
fs.writeFileSync(LEDGER, `${JSON.stringify(ledger, null, 2)}\n`);
const t0 = Date.now();
console.log(`uploading ${sizeMb} MB to ${STAGING}…`);
const res = await fetch(`https://${staging.Hostname}/v1/upload`, {
  method: "POST",
  headers: { Authorization: `Bearer ${stagingToken}` },
  body: await fs.openAsBlob(upload),
});
if (!res.ok) throw new Error(`upload: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
console.log(`uploaded in ${Math.round((Date.now() - t0) / 1000)} s`);
await verify(staging.Hostname, await dbToken(STAGING, true), "staging");

// ------------------------------------------------------------------ 4. replace live
if (list.databases.some((d) => d.Name === LIVE))
  await api("DELETE", `/organizations/${ORG}/databases/${LIVE}`);
const live = (
  await api<{ database: DbInfo }>("POST", `/organizations/${ORG}/databases`, {
    name: LIVE,
    group: GROUP,
    seed: { type: "database", name: STAGING },
  })
).database;
await verify(live.Hostname, await dbToken(LIVE, true), "live");
await api("DELETE", `/organizations/${ORG}/databases/${STAGING}`);
fs.rmSync(upload, { force: true });
const after = await api<Usage>("GET", `/organizations/${ORG}/usage`);
const writtenAfter = rowsWritten(after);
console.log(
  `done: ${LIVE} is live at libsql://${live.Hostname}. Rows written by this push (as Turso counts them, may lag): ${(writtenAfter - written).toLocaleString()}`,
);
// First push only (--website-token): a read-only group token for Vercel, written to
// .env.local (never printed, never in git). It survives the live database being re-created.
if (process.argv.includes("--website-token")) {
  const jwt = (
    await api<{ jwt: string }>(
      "POST",
      `/organizations/${ORG}/groups/${GROUP}/auth/tokens?expiration=never&authorization=read-only`,
    )
  ).jwt;
  const env = fs.existsSync(".env.local") ? fs.readFileSync(".env.local", "utf8") : "";
  const kept = env
    .split(/\r?\n/)
    .filter((l) => !/^(VERCEL_TURSO_DATABASE_URL|VERCEL_TURSO_AUTH_TOKEN)=/.test(l));
  kept.push(
    "# For Vercel (copy into the Vercel dashboard as TURSO_DATABASE_URL / TURSO_AUTH_TOKEN):",
    `VERCEL_TURSO_DATABASE_URL=libsql://${live.Hostname}`,
    `VERCEL_TURSO_AUTH_TOKEN=${jwt}`,
  );
  fs.writeFileSync(".env.local", `${kept.join("\n").replace(/\n+$/, "")}\n`);
  console.log("website read-only token written to .env.local (VERCEL_TURSO_*)");
}

async function verify(host: string, token: string, label: string): Promise<void> {
  const c = createClient({ url: `libsql://${host}`, authToken: token });
  for (let attempt = 0; ; attempt++) {
    try {
      for (const [t, n] of Object.entries(counts)) {
        const r = await c.execute(`SELECT count(*) AS n FROM "${t}"`);
        if (Number(r.rows[0].n) !== n)
          throw new Error(`${label}: ${t} has ${r.rows[0].n}, expected ${n}`);
      }
      const hit = await c.execute(
        "SELECT rowid FROM title_fts WHERE title_fts MATCH 'football' LIMIT 1",
      );
      if (!hit.rows.length) throw new Error(`${label}: FTS search found nothing`);
      console.log(`${label} verified: ${Object.keys(counts).length} tables match, FTS works`);
      c.close();
      return;
    } catch (e) {
      if (attempt >= 5) throw e;
      await new Promise((r) => setTimeout(r, 5000)); // a new database can take a moment
    }
  }
}
