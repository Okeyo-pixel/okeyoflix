// One-off (Stage B step 1): create the small `okeyoflix-live` Turso database in the catalog's
// group, create its live_status table and write the credentials to .env.local (never printed):
//   TURSO_LIVE_DATABASE_URL, TURSO_LIVE_AUTH_TOKEN (full access to this one database; it is what
//   the GitHub Actions job needs). The site reads it with the group's read-only token.
// Safe to re-run: an existing database is reused and a fresh token is minted.
//   node --env-file-if-exists=.env.local scripts/setup-live-db.ts
import fs from "node:fs";
import { createClient } from "@libsql/client";
import { ensureLiveTable } from "./lib/live-db.ts";

const API = "https://api.turso.tech/v1";
const ORG = process.env.TURSO_ORG;
const TOKEN = process.env.TURSO_PLATFORM_TOKEN;
const GROUP = process.env.TURSO_GROUP || "default";
const NAME = "okeyoflix-live";
if (!ORG || !TOKEN) throw new Error("TURSO_ORG / TURSO_PLATFORM_TOKEN not set in .env.local");

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
}

interface Db {
  Name: string;
  Hostname: string;
}
const list = await api<{ databases: Db[] }>("GET", `/organizations/${ORG}/databases`);
let db = list.databases.find((d) => d.Name === NAME);
if (!db) {
  db = (await api<{ database: Db }>("POST", `/organizations/${ORG}/databases`, { name: NAME, group: GROUP }))
    .database;
  console.log(`created ${NAME}`);
}
const { jwt } = await api<{ jwt: string }>(
  "POST",
  `/organizations/${ORG}/databases/${NAME}/auth/tokens?authorization=full-access`,
);
const url = `libsql://${db.Hostname}`;
const client = createClient({ url, authToken: jwt });
await ensureLiveTable(client);

const env = fs.existsSync(".env.local") ? fs.readFileSync(".env.local", "utf8") : "";
const kept = env.split(/\r?\n/).filter((l) => !/^(TURSO_LIVE_DATABASE_URL|TURSO_LIVE_AUTH_TOKEN)=/.test(l));
while (kept.length && kept[kept.length - 1] === "") kept.pop();
kept.push(`TURSO_LIVE_DATABASE_URL=${url}`, `TURSO_LIVE_AUTH_TOKEN=${jwt}`, "");
fs.writeFileSync(".env.local", kept.join("\n"));
console.log(`${NAME} ready at ${url}; credentials written to .env.local`);
