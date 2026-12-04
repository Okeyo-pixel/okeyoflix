import type { QualityLabel } from "../src/lib/types.ts";
import { INGEST_CONFIG } from "../src/config/ingest.ts";
import { qualityFromHeight } from "../src/lib/derive.ts";
import type { Cand } from "./ingest.ts";
import type { Db } from "./lib/db.ts";
import { cleanTitle, extractYear, fetchJson, pool, sleep, stripUrls } from "./lib/util.ts";

const API = "https://commons.wikimedia.org/w/api.php";
const UA = { "User-Agent": "okeyoflix-ingest/0.1 (personal non-commercial catalog)" };

interface MetaEntry {
  name: string;
  value: unknown;
}
interface ImageInfo {
  url: string;
  mime: string;
  height: number;
  metadata?: MetaEntry[];
  extmetadata?: Record<string, { value: string }>;
}
interface ApiResponse<T> {
  query?: T;
  continue?: Record<string, string>;
}

async function api<T>(params: Record<string, string>): Promise<ApiResponse<T>> {
  const u = new URL(API);
  u.search = new URLSearchParams({ format: "json", ...params }).toString();
  // Wikimedia rate-limits aggressively: pace requests and back off hard on 429.
  for (let attempt = 0; ; attempt++) {
    await sleep(1200);
    try {
      return await fetchJson<ApiResponse<T>>(u, { headers: UA, retries: 0 });
    } catch (err) {
      if (attempt >= 5) throw err;
      await sleep(8000 * (attempt + 1));
    }
  }
}

function playtime(meta: MetaEntry[] | undefined): number {
  const m = meta?.find((e) => e.name === "playtime_seconds");
  return typeof m?.value === "number" ? m.value : Number(m?.value) || 0;
}

const SEARCHES = [
  "documentary",
  "full film",
  "feature film",
  "history",
  "nature",
  "science",
  "interview",
];
const OK_LICENSE = /public domain|pd-|cc0|cc by/i;

/** Long-form (>= 20 min, >= 480p) free-licence video from Wikimedia Commons. */
export async function ingestDirect(db: Db, opts: { deadline: number }): Promise<void> {
  const save = db.prepare(
    "INSERT OR REPLACE INTO direct_items (id, provider, data) VALUES (?, ?, ?)",
  );
  const known = new Set(
    (db.prepare("SELECT id FROM direct_items").all() as { id: string }[]).map((r) => r.id),
  );
  let examined = 0;
  let accepted = 0;
  for (const term of SEARCHES) {
    let cont: Record<string, string> = {};
    for (let page = 0; page < 6 && Date.now() < opts.deadline; page++) {
      const res = await api<{ search: { title: string }[] }>({
        action: "query",
        list: "search",
        srsearch: `filetype:video ${term}`,
        srnamespace: "6",
        srlimit: "50",
        ...cont,
      });
      const titles = (res.query?.search ?? [])
        .map((s) => s.title)
        .filter((t) => !known.has(`wikimedia-${t}`));
      if (titles.length > 0) {
        const info = await api<{
          pages: Record<string, { title: string; imageinfo?: ImageInfo[] }>;
        }>({
          action: "query",
          titles: titles.join("|"),
          prop: "imageinfo",
          iiprop: "url|mime|size|metadata|extmetadata",
        });
        await pool(Object.values(info.query?.pages ?? {}), 1, async (p) => {
          const ii = p.imageinfo?.[0];
          examined++;
          const id = `wikimedia-${p.title}`;
          known.add(id);
          if (!ii || !ii.mime.startsWith("video/")) return;
          const secs = playtime(ii.metadata);
          const lic = ii.extmetadata?.LicenseShortName?.value ?? "";
          if (secs < INGEST_CONFIG.minFeatureMinutes * 60 || !OK_LICENSE.test(lic)) return;
          const q: QualityLabel = qualityFromHeight(ii.height);
          if (q === "Low" && !INGEST_CONFIG.includeLowQuality) return;
          const name = p.title.replace(/^File:/, "").replace(/\.[a-z0-9]+$/i, "");
          const cand: Cand = {
            key: id,
            origin: "direct",
            rawTitle: name,
            clean: cleanTitle(name),
            year: extractYear(name),
            runtimeMin: Math.round(secs / 60),
            quality: q,
            popularity: 0,
            description: stripUrls(
              (ii.extmetadata?.ImageDescription?.value ?? "").replace(/<[^>]+>/g, " "),
            ).slice(0, 500),
            thumb: "",
            isDoc: /documentary/i.test(term + name),
            topics: ["documentary"],
            collections: [],
            source: {
              type: "direct",
              provider: "wikimedia",
              fileUrl: ii.url,
              mimeType: ii.mime,
              videoHeight: ii.height,
              qualityLabel: q,
              license: lic,
              attributionUrl: `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, "_"))}`,
            },
          };
          save.run(id, "wikimedia", JSON.stringify(cand));
          accepted++;
        });
      }
      if (!res.continue) break;
      cont = res.continue;
    }
  }
  console.log(`  wikimedia: examined ${examined}, accepted ${accepted}`);
}

export function loadDirect(db: Db): Cand[] {
  return (
    db.prepare('SELECT data FROM direct_items WHERE data LIKE \'%"origin":"direct"%\'').all() as {
      data: string;
    }[]
  )
    .map((r) => JSON.parse(r.data) as Cand)
    .filter((c) => c.runtimeMin > 0);
}
