// Playability check (BUILD_PLAN Phase 6): can each free source actually play here, in Kenya?
//
//   - YouTube: videos.list (status, contentDetails) in batches of 50 ids, 1 unit per call
//     (~32,000 videos ≈ 650 units). Checks removed / private / not embeddable / age-restricted
//     (embeds refuse those) / region-restricted for KE.
//   - Archive / direct files: HEAD on the file URL (redirects followed): 404, 403, other HTTP
//     errors, or a response that isn't a video. Rechecked weekly unless --all.
//
// Writes data/playability.json ({ [sourceKey]: { ok, reason, checkedAt } }); the export drops
// failing sources and turns titles with none left into catalog-only (hidden from rows when no
// Kenyan provider exists either). Reads data/catalog.sqlite only (never the exported catalog).
//
//   node --env-file-if-exists=.env.local scripts/check-playable.ts [--all] [--only youtube|files]
import fs from "node:fs";
import {
  type PlaybackSource,
  type SourceCheck,
  sourceKey,
  type UnplayableReason,
} from "../src/lib/types.ts";
import { allTitles, openDb } from "./lib/db.ts";
import { counters, fetchJson, parseArgs, pool } from "./lib/util.ts";

const FILE = "data/playability.json";
const REGION = "KE";
const FILE_RECHECK_MS = 7 * 24 * 3600 * 1000;
/** Generic client name only (no personal or project details in outgoing requests). */
const UA = "playability-check/1.0";

const args = parseArgs(process.argv.slice(2));
const only = typeof args.only === "string" ? args.only : null;
const all = args.all === true;
/** Parallel HEAD requests (memory-safe default 4). */
const CONCURRENCY = Math.max(1, Math.min(8, Number(args.concurrency) || 4));
/** Write to a temp file, then swap it in: a killed run never leaves a broken file. */
function save(): void {
  fs.writeFileSync(`${FILE}.tmp`, `${JSON.stringify(results)}\n`);
  fs.renameSync(`${FILE}.tmp`, FILE);
}
const key = process.env.YOUTUBE_API_KEY;

const results = (fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : {}) as Record<
  string,
  SourceCheck
>;
const now = new Date().toISOString();
const set = (k: string, reason: UnplayableReason | null) => {
  results[k] = { ok: reason === null, reason, checkedAt: now };
};

// Every free source in the catalog (titles and episodes), de-duplicated.
const db = openDb("data/catalog.sqlite");
const sources = new Map<string, PlaybackSource>();
for (const t of allTitles(db)) {
  for (const s of [...t.sources, ...t.episodes.flatMap((e) => e.sources)]) {
    const k = sourceKey(s);
    if (k) sources.set(k, s);
  }
}
db.close();
const yt = [...sources.values()].filter((s) => s.type === "youtube");
const files = [...sources.values()].filter((s) => s.type === "archive" || s.type === "direct");
console.log(`sources: ${yt.length} YouTube, ${files.length} files`);

// ---------------------------------------------------------------- YouTube
interface VideoItem {
  id: string;
  status: { uploadStatus: string; privacyStatus: string; embeddable: boolean };
  contentDetails: {
    contentRating?: { ytRating?: string };
    regionRestriction?: { allowed?: string[]; blocked?: string[] };
  };
}

function ytReason(v: VideoItem | undefined): UnplayableReason | null {
  if (!v || v.status.uploadStatus !== "processed") return "removed";
  if (v.status.privacyStatus === "private") return "private";
  if (!v.status.embeddable) return "not-embeddable";
  if (v.contentDetails.contentRating?.ytRating === "ytAgeRestricted") return "age-restricted";
  const r = v.contentDetails.regionRestriction;
  if (r?.allowed && !r.allowed.includes(REGION)) return "region-blocked";
  if (r?.blocked?.includes(REGION)) return "region-blocked";
  return null;
}

if (only !== "files") {
  if (!key) throw new Error("YOUTUBE_API_KEY is not set");
  const ids = yt.map((s) => (s.type === "youtube" ? s.videoId : ""));
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += 50) batches.push(ids.slice(i, i + 50));
  let done = 0;
  await pool(batches, 4, async (batch) => {
    const u = new URL("https://www.googleapis.com/youtube/v3/videos");
    u.searchParams.set("part", "status,contentDetails");
    u.searchParams.set("id", batch.join(","));
    u.searchParams.set("maxResults", "50");
    u.searchParams.set("key", key);
    counters.youtubeUnits += 1;
    const r = await fetchJson<{ items: VideoItem[] }>(u);
    const byId = new Map(r.items.map((v) => [v.id, v]));
    for (const id of batch) set(`yt:${id}`, ytReason(byId.get(id)));
    if (++done % 100 === 0) console.log(`  YouTube ${done}/${batches.length} batches`);
  });
}

// ---------------------------------------------------------------- files
/**
 * Rate limits (429) and timeouts say nothing about the file: they return "skip" (no result is
 * recorded, the source stays playable). After 5 rate-limited files in a row a host is skipped
 * for the rest of the run instead of being hammered.
 */
const SKIP = "skip" as const;
const hostStrikes = new Map<string, number>();
const HOST_STRIKES = 5;

async function fileReason(url: string): Promise<UnplayableReason | null | typeof SKIP> {
  const host = new URL(url).host;
  if ((hostStrikes.get(host) ?? 0) >= HOST_STRIKES) return SKIP;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: "HEAD",
        redirect: "follow",
        headers: { "User-Agent": UA },
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status === 429) {
        hostStrikes.set(host, (hostStrikes.get(host) ?? 0) + 1);
        return SKIP;
      }
      hostStrikes.set(host, 0);
      if (res.status === 404 || res.status === 410) return "http-404";
      if (res.status === 403 || res.status === 401) return "http-403";
      if (res.status >= 500) {
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
        continue;
      }
      if (!res.ok) return "http-error";
      const type = res.headers.get("content-type") ?? "";
      // archive.org serves some files as application/octet-stream; only HTML means "not a file".
      return /text\/html/i.test(type) ? "not-video" : null;
    } catch {
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
  return SKIP;
}

if (only !== "youtube") {
  // Old runs stored transient failures as "network": forget them (unknown, not broken).
  for (const [k, v] of Object.entries(results)) if (v.reason === "network") delete results[k];
  const due = files.filter((s) => {
    if (s.type !== "archive" && s.type !== "direct") return false;
    const prev = results[s.fileUrl];
    return all || !prev || Date.now() - Date.parse(prev.checkedAt) > FILE_RECHECK_MS;
  });
  console.log(`files due: ${due.length}`);
  let done = 0;
  let skipped = 0;
  await pool(due, CONCURRENCY, async (s) => {
    if (s.type !== "archive" && s.type !== "direct") return;
    const r = await fileReason(s.fileUrl);
    if (r === SKIP) skipped++;
    else set(s.fileUrl, r);
    counters.archiveRequests++;
    if (++done % 250 === 0) {
      console.log(`  files ${done}/${due.length}`);
      save(); // checkpoint: a re-run resumes from here
    }
  });
  const blocked = [...hostStrikes].filter(([, n]) => n >= HOST_STRIKES).map(([h]) => h);
  console.log(`files skipped (rate-limited/unreachable, left unchanged): ${skipped}`);
  if (blocked.length) console.log(`hosts rate-limiting this client: ${blocked.join(", ")}`);
}

save();
const tally: Record<string, number> = {};
for (const k of sources.keys()) {
  const r = results[k];
  const label = `${k.startsWith("yt:") ? "youtube" : "file"}:${r ? (r.reason ?? "ok") : "unchecked"}`;
  tally[label] = (tally[label] ?? 0) + 1;
}
console.log(tally);
console.log(`~${counters.youtubeUnits} YouTube units, ${counters.archiveRequests} HEAD requests`);
