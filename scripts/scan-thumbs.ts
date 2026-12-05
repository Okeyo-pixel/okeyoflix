// Thumbnail scan (BUILD_PLAN backlog 0, approved 5 Dec: sharp): for every YouTube card that
// uses the 1280-wide maxresdefault, look at the small 320×180 mqdefault of the same video
// (same framing, ~15 KB) and record
//   - letterbox bars: dark rows at the top and bottom (films in 2.39:1 inside a 16:9 frame),
//     as fractions of the height, so the card can crop them;
//   - "mostly black": ≥ 97% dark pixels (a blank frame), so the export uses a designed tile instead.
// Results go to data/thumb-scan.json (atomic saves every 500 videos; reruns skip done ids).
// Low concurrency, generic User-Agent, one image in memory per worker.
//
//   node --max-old-space-size=1024 scripts/scan-thumbs.ts [--concurrency 6] [--limit N]
import fs from "node:fs";
import Database from "better-sqlite3";
import sharp from "sharp";
import { parseArgs } from "./lib/util.ts";

const OUT = "data/thumb-scan.json";
const UA = "thumb-scan/1.0";
const DARK = 24; // luminance (0–255) counted as black
const args = parseArgs(process.argv.slice(2));
const CONCURRENCY = Number(args.concurrency ?? 6);
const LIMIT = Number(args.limit ?? Infinity);

export interface ThumbScan {
  /** Fraction of the height that is a black bar at the top / bottom (0 when none). */
  top: number;
  bottom: number;
  /** ≥ 97% of pixels are black (a blank frame). */
  dark: boolean;
  /** "missing" when YouTube had no image. */
  error?: string;
}

const done: Record<string, ThumbScan> = fs.existsSync(OUT)
  ? (JSON.parse(fs.readFileSync(OUT, "utf8")) as Record<string, ThumbScan>)
  : {};

// Video ids from the current export (read-only).
const file = (JSON.parse(fs.readFileSync("data/catalog.json", "utf8")) as { file: string }).file;
const db = new Database(`data/${file}`, { readonly: true, fileMustExist: true });
const todo: string[] = [];
for (const r of db.prepare("SELECT card FROM title_blobs").iterate() as Iterable<{
  card: string;
}>) {
  const m = /i\.ytimg\.com\/vi\/([^/]+)\/maxresdefault\.jpg/.exec(r.card);
  if (m && !done[m[1]]) todo.push(m[1]);
  if (todo.length >= LIMIT) break;
}
db.close();
console.log(`thumb scan: ${Object.keys(done).length} done, ${todo.length} to scan`);

function save(): void {
  fs.writeFileSync(`${OUT}.tmp`, JSON.stringify(done));
  fs.renameSync(`${OUT}.tmp`, OUT);
}

async function scan(id: string): Promise<ThumbScan> {
  const res = await fetch(`https://i.ytimg.com/vi/${id}/mqdefault.jpg`, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok)
    return {
      top: 0,
      bottom: 0,
      dark: false,
      error: res.status === 404 ? "missing" : `http ${res.status}`,
    };
  const { data, info } = await sharp(Buffer.from(await res.arrayBuffer()))
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  let darkPx = 0;
  const rowDark: boolean[] = [];
  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    let rowMax = 0;
    for (let x = 0; x < w; x++) {
      const v = data[y * w + x];
      rowSum += v;
      if (v > rowMax) rowMax = v;
      if (v < DARK) darkPx++;
    }
    // A bar row is uniformly dark (mean and nearly every pixel), not just a dark scene.
    rowDark.push(rowSum / w < 14 && rowMax < 60);
  }
  let top = 0;
  while (top < h && rowDark[top]) top++;
  let bottom = 0;
  while (bottom < h && rowDark[h - 1 - bottom]) bottom++;
  const dark = darkPx / (w * h) >= 0.97; // blank frames only: dark artistic thumbnails stay
  // Real letterboxing (e.g. 2.39:1 in 16:9 ≈ 12% each edge) is thick and symmetric; dark
  // designed thumbnails fade unevenly, so thinner or lopsided dark edges don't count.
  const bars = top / h >= 0.09 && bottom / h >= 0.09 && Math.abs(top - bottom) / h <= 0.03 && !dark;
  return {
    top: bars ? +(top / h).toFixed(3) : 0,
    bottom: bars ? +(bottom / h).toFixed(3) : 0,
    dark,
  };
}

let next = 0;
let n = 0;
let failed = 0;
const t0 = Date.now();
async function worker(): Promise<void> {
  while (next < todo.length) {
    const id = todo[next++];
    try {
      done[id] = await scan(id);
    } catch {
      failed++; // network error or timeout: left for the next run
    }
    if (++n % 500 === 0) {
      save();
      const rate = n / ((Date.now() - t0) / 1000);
      console.log(`${n}/${todo.length} (${rate.toFixed(1)}/s, ${failed} retry later)`);
    }
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
save();
const all = Object.values(done);
console.log(
  `thumb scan finished: ${all.length} videos, ${all.filter((s) => s.top > 0).length} letterboxed, ${all.filter((s) => s.dark).length} mostly black, ${failed} to retry`,
);
