import { INGEST_CONFIG, ARCHIVE_CONFIG } from "../src/config/ingest.ts";
import { qualityFromHeight } from "../src/lib/derive.ts";
import type { QualityLabel } from "../src/lib/types.ts";
import type { Db } from "./lib/db.ts";
import { counters, fetchJson, pool, stripUrls } from "./lib/util.ts";

interface ArchiveFile {
  name: string;
  format?: string;
  source?: string;
  size?: string;
  length?: string;
  height?: string;
}
interface ArchiveMetadata {
  metadata?: {
    title?: string | string[];
    year?: string | string[];
    date?: string | string[];
    description?: string | string[];
    licenseurl?: string;
    subject?: string | string[];
    mediatype?: string;
    "access-restricted-item"?: string;
  };
  files?: ArchiveFile[];
  is_dark?: boolean;
}

export interface ArchiveCandidate {
  identifier: string;
  collection: string;
  title: string;
  year: number | null;
  description: string;
  runtimeMinutes: number;
  height: number;
  bitrate: number;
  qualityLabel: QualityLabel;
  fileUrl: string;
  license: string;
  downloads: number;
  thumb: string;
}

function parseLength(s: string | undefined): number {
  if (!s) return 0;
  if (s.includes(":")) return s.split(":").reduce((acc, p) => acc * 60 + Number(p), 0);
  return Number(s) || 0;
}

function first(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

/**
 * Best file per item: original h.264 MP4 > highest resolution > highest bitrate.
 * "512Kb MPEG4" derivatives are used only when nothing else is playable.
 */
export function pickBestFile(files: ArchiveFile[]): {
  file: ArchiveFile;
  height: number;
  bitrate: number;
  seconds: number;
  heightKnown: boolean;
} | null {
  const playable = files.filter((f) => /\.(mp4|m4v|webm)$/i.test(f.name));
  if (playable.length === 0) return null;
  const preferred = playable.filter((f) => f.format !== "512Kb MPEG4");
  const poolFiles = preferred.length > 0 ? preferred : playable;
  const scored = poolFiles.map((f) => {
    const seconds = parseLength(f.length);
    const height = Number(f.height) || 0;
    const bitrate = seconds > 0 ? Math.round(((Number(f.size) || 0) * 8) / seconds) : 0;
    const originalH264 = f.source === "original" && f.format === "h.264" ? 1 : 0;
    return { file: f, height, bitrate, seconds, originalH264, heightKnown: height > 0 };
  });
  scored.sort(
    (a, b) => b.originalH264 - a.originalH264 || b.height - a.height || b.bitrate - a.bitrate,
  );
  const best = scored[0];
  // Runtime may be missing on the chosen file; borrow it from any sibling file.
  const seconds = best.seconds || Math.max(0, ...scored.map((s) => s.seconds));
  return {
    file: best.file,
    height: best.height,
    bitrate: best.bitrate,
    seconds,
    heightKnown: best.heightKnown,
  };
}

interface SearchDoc {
  identifier: string;
  downloads?: number;
}

export interface ArchiveStats {
  collection: string;
  examined: number;
  accepted: number;
  rejected: Record<string, number>;
  heightUnknown: number;
}

export async function ingestArchiveCollection(
  db: Db,
  collection: string,
  opts: { maxAccepted: number; maxExamined: number },
): Promise<ArchiveStats> {
  const stats: ArchiveStats = {
    collection,
    examined: 0,
    accepted: 0,
    rejected: {},
    heightUnknown: 0,
  };
  const seen = db.prepare("SELECT status FROM archive_items WHERE identifier = ?");
  const save = db.prepare(
    "INSERT OR REPLACE INTO archive_items (identifier, collection, status, reason, data) VALUES (?, ?, ?, ?, ?)",
  );
  const reject = (id: string, reason: string): void => {
    stats.rejected[reason] = (stats.rejected[reason] ?? 0) + 1;
    save.run(id, collection, "rejected", reason, null);
  };

  const alreadyAccepted = (
    db
      .prepare(
        "SELECT COUNT(*) AS n FROM archive_items WHERE collection = ? AND status = 'accepted'",
      )
      .get(collection) as { n: number }
  ).n;
  stats.accepted = alreadyAccepted;

  const licenseClause = ARCHIVE_CONFIG.requireLicenseUrl ? " AND licenseurl:*" : "";
  for (
    let page = 1;
    stats.examined < opts.maxExamined && stats.accepted < opts.maxAccepted;
    page++
  ) {
    const u = new URL("https://archive.org/advancedsearch.php");
    u.searchParams.set("q", `collection:${collection} AND mediatype:movies${licenseClause}`);
    u.searchParams.append("fl[]", "identifier");
    u.searchParams.append("fl[]", "downloads");
    u.searchParams.set("sort[]", "downloads desc");
    u.searchParams.set("rows", "100");
    u.searchParams.set("page", String(page));
    u.searchParams.set("output", "json");
    counters.archiveRequests++;
    const res = await fetchJson<{ response: { docs: SearchDoc[] } }>(u);
    const docs = res.response.docs;
    if (docs.length === 0) break;

    const fresh = docs.filter((d) => !seen.get(d.identifier));
    await pool(fresh, 6, async (doc) => {
      if (stats.accepted >= opts.maxAccepted || stats.examined >= opts.maxExamined) return;
      stats.examined++;
      let meta: ArchiveMetadata;
      try {
        counters.archiveRequests++;
        meta = await fetchJson<ArchiveMetadata>(`https://archive.org/metadata/${doc.identifier}`);
      } catch {
        reject(doc.identifier, "metadata-error");
        return;
      }
      const m = meta.metadata ?? {};
      if (meta.is_dark || m["access-restricted-item"] === "true")
        return reject(doc.identifier, "restricted");
      const license = m.licenseurl ?? "";
      const trusted = (ARCHIVE_CONFIG.trustedCollections as readonly string[]).includes(collection);
      if (!license && !trusted) return reject(doc.identifier, "no-licence");
      const best = pickBestFile(meta.files ?? []);
      if (!best) return reject(doc.identifier, "no-playable-file");
      if (best.seconds <= 0) return reject(doc.identifier, "no-runtime");
      const minutes = best.seconds / 60;
      if (minutes < INGEST_CONFIG.minFeatureMinutes) return reject(doc.identifier, "too-short");
      let label: QualityLabel;
      if (best.heightKnown) label = qualityFromHeight(best.height);
      else {
        stats.heightUnknown++;
        label = best.file.format === "512Kb MPEG4" ? "Low" : "SD";
      }
      if (label === "Low" && !INGEST_CONFIG.includeLowQuality)
        return reject(doc.identifier, "low-quality");

      const encoded = best.file.name.split("/").map(encodeURIComponent).join("/");
      const yearStr = first(m.year) || first(m.date).slice(0, 4);
      const cand: ArchiveCandidate = {
        identifier: doc.identifier,
        collection,
        title: first(m.title) || doc.identifier,
        year: yearStr && /^\d{4}$/.test(yearStr) ? Number(yearStr) : null,
        description: stripUrls(first(m.description).replace(/<[^>]+>/g, " ")).slice(0, 600),
        runtimeMinutes: Math.round(minutes),
        height: best.height,
        bitrate: best.bitrate,
        qualityLabel: label,
        fileUrl: `https://archive.org/download/${doc.identifier}/${encoded}`,
        license: license || `trusted-collection:${collection}`,
        downloads: doc.downloads ?? 0,
        thumb: `https://archive.org/services/img/${doc.identifier}`,
      };
      save.run(doc.identifier, collection, "accepted", null, JSON.stringify(cand));
      stats.accepted++;
    });
  }
  return stats;
}

export function loadAcceptedArchive(db: Db): ArchiveCandidate[] {
  return (
    db.prepare("SELECT data FROM archive_items WHERE status = 'accepted'").all() as {
      data: string;
    }[]
  ).map((r) => JSON.parse(r.data) as ArchiveCandidate);
}
