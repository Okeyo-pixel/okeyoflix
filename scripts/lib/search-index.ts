// Smarter search index (BUILD_PLAN Phase 7), written by scripts/export-catalog.ts:
//
//   title_fts      FTS5: name (title) · extra (people, companies, league, channel) · body
//                  (keywords + overview / video description), bm25-weighted 10 · 3 · 1
//   search_meta    per-title filter columns (topics, language, providers, countries, sensitive)
//   terms          typo vocabulary (title, person and company words) indexed by first letter
//                  and length: "did you mean" compares only words that could be ≤ 2 edits away
//   people / title_people, companies / title_companies     (TMDB credits, data/credits.sqlite)
//   entities       every searchable person, company/network, service, channel and league,
//                  with a precomputed title count; entity_fts over names + aliases;
//                  entity_titles: each entity's titles in display order (paged entity pages)
//
// Everything is FTS5 or an indexed join; counts are precomputed here, never at request time.
import fs from "node:fs";
import Database from "better-sqlite3";
import { LEAGUES, SERVICES, ALIASES, normalizeQuery } from "../../src/config/search-aliases.ts";
import type { ProvidersByTitle, Title } from "../../src/lib/types.ts";
import type { CreditsRow } from "../refetch-credits.ts";

const IMG_PROFILE = "https://image.tmdb.org/t/p/w185";
const IMG_LOGO = "https://image.tmdb.org/t/p/w92";

export function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/\+/g, " plus")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "x"
  );
}

const words = (x: string): string[] =>
  x
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3);

interface Entity {
  kind: "person" | "company" | "network" | "service" | "channel" | "league";
  key: string;
  name: string;
  sub: string;
  image: string | null;
  popularity: number;
  aliases: string[];
  titles: Set<string>;
  note?: string;
}

export function buildSearchIndex(
  db: Database.Database,
  searchable: Title[],
  providers: ProvidersByTitle,
  channelNames: Map<string, string>,
): void {
  db.exec(`
    CREATE VIRTUAL TABLE title_fts USING fts5(
      name, extra, body, content='', tokenize='unicode61 remove_diacritics 2', prefix='2 3'
    );
    CREATE TABLE search_meta (
      rowid INTEGER PRIMARY KEY, topics TEXT NOT NULL, language TEXT, providers TEXT NOT NULL,
      countries TEXT NOT NULL, sensitive INTEGER NOT NULL
    );
    CREATE TABLE terms (term TEXT PRIMARY KEY, n INTEGER NOT NULL, first TEXT NOT NULL, len INTEGER NOT NULL) WITHOUT ROWID;
    CREATE TABLE people (id INTEGER PRIMARY KEY, name TEXT NOT NULL, aliases TEXT, popularity REAL NOT NULL, profile_path TEXT);
    CREATE TABLE title_people (
      person_id INTEGER NOT NULL, title_rowid INTEGER NOT NULL, role TEXT NOT NULL,
      billing_order INTEGER NOT NULL, character TEXT,
      PRIMARY KEY (person_id, title_rowid, role)
    ) WITHOUT ROWID;
    CREATE TABLE companies (id INTEGER PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, logo_path TEXT, country TEXT);
    CREATE TABLE title_companies (company_id INTEGER NOT NULL, title_rowid INTEGER NOT NULL, PRIMARY KEY (company_id, title_rowid)) WITHOUT ROWID;
    CREATE TABLE entities (
      id INTEGER PRIMARY KEY, kind TEXT NOT NULL, slug TEXT NOT NULL, name TEXT NOT NULL,
      sub TEXT NOT NULL, image TEXT, popularity REAL NOT NULL, n INTEGER NOT NULL, note TEXT,
      aliases TEXT NOT NULL
    );
    CREATE VIRTUAL TABLE entity_fts USING fts5(
      name, aliases, content='', tokenize='unicode61 remove_diacritics 2', prefix='2 3'
    );
    CREATE TABLE entity_titles (entity_id INTEGER NOT NULL, pos INTEGER NOT NULL, title_rowid INTEGER NOT NULL, PRIMARY KEY (entity_id, pos)) WITHOUT ROWID;
  `);

  const rowidOf = db.prepare("SELECT rowid FROM titles WHERE id = ?").pluck();
  const rowids = new Map<string, number>(
    searchable.map((t) => [t.id, rowidOf.get(t.id) as number]),
  );
  const byId = new Map(searchable.map((t) => [t.id, t]));

  // ---------------------------------------------------------------- credits (people, companies)
  const credits = new Map<string, CreditsRow>();
  if (fs.existsSync("data/credits.sqlite")) {
    const cdb = new Database("data/credits.sqlite", { readonly: true });
    const get = cdb.prepare("SELECT data FROM credits WHERE kind = ? AND id = ?").pluck();
    for (const t of searchable) {
      if (t.tmdbId === null) continue;
      const d = get.get(t.kind === "series" ? "tv" : "movie", t.tmdbId) as string | undefined;
      if (d) credits.set(t.id, JSON.parse(d) as CreditsRow);
    }
    cdb.close();
  } else {
    console.log(
      "search: data/credits.sqlite missing (run npm run refetch-credits): no people/companies",
    );
  }

  const ents = new Map<string, Entity>();
  const ent = (
    kind: Entity["kind"],
    key: string,
    init: () => Omit<Entity, "kind" | "key" | "titles" | "aliases"> & { aliases?: string[] },
  ): Entity => {
    const k = `${kind}:${key}`;
    let e = ents.get(k);
    if (!e) {
      const i = init();
      e = { kind, key, aliases: [], titles: new Set(), ...i };
      ents.set(k, e);
    }
    return e;
  };

  const insPerson = db.prepare("INSERT OR IGNORE INTO people VALUES (?, ?, NULL, ?, ?)");
  const insTP = db.prepare("INSERT OR IGNORE INTO title_people VALUES (?, ?, ?, ?, ?)");
  const insCo = db.prepare("INSERT OR IGNORE INTO companies VALUES (?, ?, ?, ?, ?)");
  const insTC = db.prepare("INSERT OR IGNORE INTO title_companies VALUES (?, ?)");
  const roleCount = new Map<number, Record<string, number>>();
  const extraNames = new Map<string, string[]>();

  db.transaction(() => {
    for (const [titleId, c] of credits) {
      const rowid = rowids.get(titleId)!;
      const names: string[] = [];
      const addPerson = (
        p: { id: number; name: string; profile: string | null; popularity: number },
        role: string,
        order: number,
        character: string | null,
      ) => {
        insPerson.run(p.id, p.name, p.popularity, p.profile);
        insTP.run(p.id, rowid, role, order, character);
        const e = ent("person", String(p.id), () => ({
          name: p.name,
          sub: "",
          image: p.profile ? IMG_PROFILE + p.profile : null,
          popularity: p.popularity,
        }));
        e.popularity = Math.max(e.popularity, p.popularity);
        e.titles.add(titleId);
        const rc = roleCount.get(p.id) ?? {};
        rc[role] = (rc[role] ?? 0) + 1;
        roleCount.set(p.id, rc);
        names.push(p.name);
      };
      for (const p of c.cast) addPerson(p, "Actor", p.order, p.character || null);
      for (const p of c.crew) addPerson(p, p.job, 0, null);
      for (const [list, kind] of [
        [c.companies, "company"],
        [c.networks, "network"],
      ] as const) {
        for (const o of list) {
          // Networks and companies share TMDB ids in different spaces: offset networks.
          const id = kind === "network" ? 10_000_000 + o.id : o.id;
          insCo.run(id, o.name, kind, o.logo, o.country);
          insTC.run(id, rowid);
          const e = ent(kind, String(o.id), () => ({
            name: o.name,
            sub: kind === "network" ? "TV network" : "Studio",
            image: o.logo ? IMG_LOGO + o.logo : null,
            popularity: 0,
          }));
          e.titles.add(titleId);
          names.push(o.name);
        }
      }
      extraNames.set(titleId, names);
    }
  })();
  for (const [k, e] of ents) {
    if (e.kind !== "person") continue;
    const rc = roleCount.get(Number(k.split(":")[1])) ?? {};
    const top = Object.entries(rc).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Actor";
    e.sub = top;
  }

  // ---------------------------------------------------------------- services
  const providerToService = new Map<string, (typeof SERVICES)[number]>();
  for (const s of SERVICES) for (const p of s.provider ?? []) providerToService.set(p, s);
  for (const t of searchable) {
    for (const p of providers[t.id] ?? []) {
      const s = providerToService.get(p.name);
      const e = ent("service", s ? s.slug : slugify(p.name), () => ({
        name: s ? s.name : p.name,
        sub: "Streaming in Kenya",
        image: p.logoUrl,
        popularity: 0,
        aliases: s ? s.match : [],
      }));
      e.titles.add(t.id);
    }
    const ps = t.primarySource;
    const site: string[] = [];
    if (ps.type !== "external") site.push("free");
    if (t.sources.some((x) => x.type === "youtube")) site.push("youtube");
    if (t.sources.some((x) => x.type === "archive")) site.push("archive");
    if (
      t.sources.some((x) => x.type === "direct" && x.provider === "nasa") ||
      /\bnasa\b/i.test(channelNames.get(ps.type === "youtube" ? ps.channelId : "") ?? "")
    )
      site.push("nasa");
    if (t.sources.some((x) => x.type === "direct" && x.provider === "wikimedia"))
      site.push("wikimedia");
    for (const kind of site) {
      const s = SERVICES.find((x) => x.site === kind)!;
      ent("service", s.slug, () => ({
        name: s.name,
        sub: "Free on OkeyoFlix",
        image: null,
        popularity: 0,
        aliases: s.match,
      })).titles.add(t.id);
    }
  }
  // Services with no Kenyan listings (Showmax, Disney+, Apple TV+): their own originals, from
  // the TMDB network / company of the same name, clearly labelled.
  for (const s of SERVICES) {
    if (s.site || ents.has(`service:${s.slug}`)) continue;
    const wanted = new Set([normalizeQuery(s.name), normalizeQuery(s.name.replace("+", " plus"))]);
    const own = [...ents.values()].filter(
      (e) => (e.kind === "network" || e.kind === "company") && wanted.has(normalizeQuery(e.name)),
    );
    const titles = new Set(own.flatMap((e) => [...e.titles]));
    if (titles.size === 0) continue;
    const e = ent("service", s.slug, () => ({
      name: s.name,
      sub: `${s.name} originals`,
      image: own.find((o) => o.image)?.image ?? null,
      popularity: 0,
      aliases: s.match,
      note: `JustWatch lists no ${s.name} catalogue for Kenya; these are ${s.name}'s own productions.`,
    }));
    for (const id of titles) e.titles.add(id);
  }

  // ---------------------------------------------------------------- channels and leagues
  for (const t of searchable) {
    for (const src of t.sources) {
      if (src.type !== "youtube") continue;
      const name = channelNames.get(src.channelId);
      if (!name) continue;
      ent("channel", src.channelId, () => ({
        name,
        sub: "YouTube channel",
        image: fs.existsSync(`public/channel-logos/${src.channelId}.jpg`)
          ? `/channel-logos/${src.channelId}.jpg`
          : null,
        popularity: 0,
      })).titles.add(t.id);
    }
  }
  const phrase = (list: string[]) =>
    list.length
      ? new RegExp(
          `\\b(?:${list.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`,
          "i",
        )
      : null;
  for (const L of LEAGUES) {
    const names = phrase(L.match);
    const teams = phrase(L.teams ?? []);
    const exclude = phrase(L.exclude ?? []);
    const aliasKeys = ALIASES.filter(
      (a) => a.to && normalizeQuery(a.to) === normalizeQuery(L.name),
    ).flatMap((a) => a.match);
    const e = ent("league", slugify(L.name), () => ({
      name: L.name,
      sub: "League",
      image: null,
      popularity: 0,
      aliases: [...new Set([...L.match, ...aliasKeys])],
    }));
    for (const t of searchable) {
      const text = `${t.title} ${t.overview.slice(0, 600)}`;
      const tagged = !!L.tag && t.league === L.tag;
      const sportOk =
        t.sport === L.sport || (!t.sport && L.sport === "football" && t.topics.includes("sports"));
      const mentioned = sportOk && ((names && names.test(text)) || (teams && teams.test(t.title)));
      if ((tagged || mentioned) && !(exclude && exclude.test(text) && !tagged)) e.titles.add(t.id);
    }
    if (L.tag) {
      // The league's official channel logo (same file the sports badge uses).
      const logo = [...e.titles]
        .map((id) => byId.get(id))
        .find((t) => t?.league === L.tag && t?.primarySource.type === "youtube");
      const ps = logo?.primarySource;
      if (ps?.type === "youtube" && fs.existsSync(`public/channel-logos/${ps.channelId}.jpg`))
        e.image = `/channel-logos/${ps.channelId}.jpg`;
    }
  }

  // ---------------------------------------------------------------- write entities
  const insEnt = db.prepare("INSERT INTO entities VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const insEntFts = db.prepare("INSERT INTO entity_fts (rowid, name, aliases) VALUES (?, ?, ?)");
  const insET = db.prepare("INSERT INTO entity_titles VALUES (?, ?, ?)");
  const usedSlugs = new Set<string>();
  // Most popular first, so the best-known person gets the clean slug.
  const list = [...ents.values()].filter((e) => e.titles.size > 0);
  const titleScore = (t: Title) =>
    Math.log10(1 + t.popularity) +
    (t.primarySource.type !== "external" ? 0.3 : 0) +
    (providers[t.id]?.length ? 0.3 : 0);
  for (const e of list) {
    if (e.kind !== "person")
      e.popularity = [...e.titles].reduce(
        (s, id) => s + Math.log10(1 + (byId.get(id)?.popularity ?? 0)),
        0,
      );
  }
  list.sort((a, b) => b.popularity - a.popularity);
  let nextId = 1;
  let links = 0;
  db.transaction(() => {
    for (const e of list) {
      const prefix =
        e.kind === "company" || e.kind === "network"
          ? "company"
          : e.kind === "league"
            ? "channel"
            : e.kind;
      let slug = slugify(e.name);
      if (usedSlugs.has(`${prefix}:${slug}`))
        slug = `${slug}-${e.key.replace(/[^a-z0-9]+/gi, "").toLowerCase()}`;
      usedSlugs.add(`${prefix}:${slug}`);
      const id = nextId++;
      insEnt.run(
        id,
        e.kind,
        slug,
        e.name,
        e.sub,
        e.image,
        e.popularity,
        e.titles.size,
        e.note ?? null,
        // "|epl|english premier league|": exact alias matches at query time.
        `|${e.aliases.map(normalizeQuery).join("|")}|`,
      );
      insEntFts.run(id, e.name, e.aliases.join(" "));
      const ordered = [...e.titles]
        .map((tid) => byId.get(tid)!)
        .sort((a, b) => titleScore(b) - titleScore(a));
      ordered.forEach((t, pos) => insET.run(id, pos, rowids.get(t.id)!));
      links += ordered.length;
    }
  })();
  db.exec(
    "CREATE UNIQUE INDEX entities_slug ON entities(kind, slug); CREATE INDEX title_people_title ON title_people(title_rowid);",
  );

  // ---------------------------------------------------------------- titles + typo vocabulary
  const insFts = db.prepare("INSERT INTO title_fts (rowid, name, extra, body) VALUES (?, ?, ?, ?)");
  const insMeta = db.prepare("INSERT INTO search_meta VALUES (?, ?, ?, ?, ?, ?)");
  const termCount = new Map<string, number>();
  const count = (w: string, n = 1) => termCount.set(w, (termCount.get(w) ?? 0) + n);
  db.transaction(() => {
    for (const t of searchable) {
      const rowid = rowids.get(t.id)!;
      const ps = t.primarySource;
      const extra = [
        t.league ?? "",
        t.sport ?? "",
        ps.type === "youtube" ? (channelNames.get(ps.channelId) ?? "") : "",
        ...(extraNames.get(t.id) ?? t.cast.slice(0, 5).map((c) => c.name)),
      ].join(" ");
      const body = `${t.keywords.join(" ")} ${t.overview.slice(0, 600)}`;
      insFts.run(rowid, t.title, extra, body);
      const topics = [...t.topics, ...(t.sport ? [t.sport] : [])];
      insMeta.run(
        rowid,
        `|${topics.join("|")}|`,
        t.originalLanguage,
        `|${[...new Set((providers[t.id] ?? []).map((p) => p.name))].join("|")}|`,
        `|${t.originCountries.join("|")}|`,
        t.isSensitive ? 1 : 0,
      );
      for (const w of words(t.title)) count(w);
    }
    for (const e of list)
      if (e.kind !== "person" || e.titles.size > 0) for (const w of words(e.name)) count(w);
    const insTerm = db.prepare("INSERT INTO terms VALUES (?, ?, ?, ?)");
    for (const [w, n] of termCount) insTerm.run(w, n, w[0], w.length);
  })();
  db.exec("CREATE INDEX terms_first_len ON terms(first, len);");
  const by = (k: string) => list.filter((e) => e.kind === k).length;
  console.log(
    `search: ${searchable.length} titles; entities: ${by("person")} people, ${by("company")} companies, ${by("network")} networks, ${by("service")} services, ${by("channel")} channels, ${by("league")} leagues (${links} links); ${termCount.size} vocabulary words`,
  );
}
