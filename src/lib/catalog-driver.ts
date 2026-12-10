// Server-only. The catalog's database driver (BUILD_PLAN Phase 10 prep).
//
// - Local (default): better-sqlite3 on the current export named by data/catalog.json.
// - Turso: set TURSO_DATABASE_URL (libsql://… or file:… for a local libsql copy) and, for a
//   remote database, TURSO_AUTH_TOKEN. Same SQL, same indexes; the catalog file is pushed with
//   scripts/push-turso.ts.
//
// Both return plain row objects; BLOB columns come back as Node Buffers.
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

export type Row = Record<string, unknown>;

export interface CatalogDriver {
  readonly name: "sqlite" | "libsql";
  all(sql: string, args: unknown[]): Promise<Row[]>;
  get(sql: string, args: unknown[]): Promise<Row | undefined>;
}

// ------------------------------------------------------------------ better-sqlite3

/**
 * data/catalog.json names the current export (scripts/export-catalog.ts writes a new versioned
 * file each time). It's re-checked at most every 10 s, so a fresh export goes live without
 * restarting the server. Falls back to data/catalog.db (pre-versioning exports).
 */
const DATA_DIR = path.join(process.cwd(), "data");
const RECHECK_MS = 10_000;

function currentFile(): string {
  try {
    const p = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "catalog.json"), "utf8")) as {
      file?: string;
    };
    if (p.file && /^catalog-\d{14}\.db$/.test(p.file)) return p.file;
  } catch {
    /* no pointer yet */
  }
  return "catalog.db";
}

class SqliteDriver implements CatalogDriver {
  readonly name = "sqlite" as const;
  private db: Database.Database | null = null;
  private openFile = "";
  private checkedAt = -Infinity;

  /** Synchronous handle (also used by the dev-only query-plan check). */
  conn(): Database.Database {
    // performance.now(): elapsed-time check only (Date.now() is disallowed while prerendering).
    const now = performance.now();
    if (this.db && now - this.checkedAt < RECHECK_MS) return this.db;
    this.checkedAt = now;
    const file = currentFile();
    if (!this.db || file !== this.openFile) {
      const next = new Database(path.join(DATA_DIR, file), { readonly: true, fileMustExist: true });
      this.db?.close();
      this.db = next;
      this.openFile = file;
    }
    return this.db;
  }

  async all(sql: string, args: unknown[]): Promise<Row[]> {
    return this.conn()
      .prepare(sql)
      .all(...args) as Row[];
  }

  async get(sql: string, args: unknown[]): Promise<Row | undefined> {
    return this.conn()
      .prepare(sql)
      .get(...args) as Row | undefined;
  }
}

// ------------------------------------------------------------------ libsql / Turso

type LibsqlClient = import("@libsql/client").Client;
type LibsqlValue = import("@libsql/client").InValue;

class LibsqlDriver implements CatalogDriver {
  readonly name = "libsql" as const;
  private client: Promise<LibsqlClient> | null = null;

  constructor(
    private readonly url: string,
    private readonly authToken?: string,
  ) {}

  private conn(): Promise<LibsqlClient> {
    // Loaded on first use, so local development never needs the libsql native module.
    this.client ??= import("@libsql/client").then(({ createClient }) =>
      createClient({ url: this.url, authToken: this.authToken, intMode: "number" }),
    );
    return this.client;
  }

  async all(sql: string, args: unknown[]): Promise<Row[]> {
    const rs = await (await this.conn()).execute({ sql, args: args as LibsqlValue[] });
    return rs.rows.map((r) => {
      const o: Row = {};
      for (const c of rs.columns) {
        const v = r[c];
        o[c] = v instanceof ArrayBuffer ? Buffer.from(v) : v;
      }
      return o;
    });
  }

  async get(sql: string, args: unknown[]): Promise<Row | undefined> {
    return (await this.all(sql, args))[0];
  }
}

// ------------------------------------------------------------------ selection

/** A libsql driver for another database (the small live_status one). */
export function libsqlDriver(url: string, authToken?: string): CatalogDriver {
  return new LibsqlDriver(url, authToken);
}

let driver: CatalogDriver | null = null;

export function catalogDriver(): CatalogDriver {
  if (!driver) {
    const url = process.env.TURSO_DATABASE_URL;
    driver = url
      ? new LibsqlDriver(url, process.env.TURSO_AUTH_TOKEN || undefined)
      : new SqliteDriver();
  }
  return driver;
}

/** The local better-sqlite3 handle, or null when running on Turso (dev plan checks only). */
export function localHandle(): Database.Database | null {
  const d = catalogDriver();
  return d instanceof SqliteDriver ? d.conn() : null;
}
