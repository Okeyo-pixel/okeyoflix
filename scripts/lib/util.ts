// Shared helpers for ingestion scripts. Runs on Node's built-in TypeScript support:
// use `import type` for types and explicit `.ts` extensions for relative imports.

export const counters = { youtubeUnits: 0, tmdbRequests: 0, archiveRequests: 0 };

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchJson<T>(
  url: string | URL,
  opts: { headers?: Record<string, string>; retries?: number } = {},
): Promise<T> {
  const retries = opts.retries ?? 4;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { headers: opts.headers });
      if (res.ok) return (await res.json()) as T;
      if (res.status === 429 || res.status >= 500) {
        lastErr = new Error(
          `HTTP ${res.status} for ${String(url).replace(/key=[^&]+/, "key=***")}`,
        );
        await sleep(500 * 2 ** attempt);
        continue;
      }
      const body = await res.text();
      throw new Error(`HTTP ${res.status} ${body.slice(0, 200)}`);
    } catch (err) {
      lastErr = err;
      if (attempt === retries) break;
      await sleep(500 * 2 ** attempt);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/** Runs `fn` over items with limited concurrency, preserving order. */
export async function pool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker(): Promise<void> {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

export function parseIsoDuration(iso: string): number {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!m) return 0;
  return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0);
}

export function parseArgs(argv: string[]): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      out[key] = next;
      i++;
    } else out[key] = true;
  }
  return out;
}

const NOISE =
  /\b(full (movie|film|documentary|episode|length|feature)|complete (movie|film)|official|hd|4k|uhd|1080p|720p|remastered|restored|free (movie|film|documentary)|subtitled|english subtitles|documentary film)\b/gi;

/** Pulls a plausible release year out of a title like "Name (1968)". */
export function extractYear(s: string): number | null {
  const m =
    /[([]((?:19|20)\d{2})[)\]]/.exec(s) ??
    /\|\s*((?:19|20)\d{2})\s*(?:\||$)/.exec(s) ??
    /\b((?:19|20)\d{2})\s*$/.exec(s);
  return m ? Number(m[1]) : null;
}

/** "Part 2 of 3" style marker, so multi-part uploads are never merged as duplicates. */
export function partTag(s: string): string {
  const m = /\bpart\s*(\d+)/i.exec(s);
  return m ? `p${m[1]}` : "";
}

/** Cleans a video/item title for matching: first "|" segment, no brackets/noise/diacritics. */
export function cleanTitle(raw: string): string {
  let s = raw.split("|")[0];
  s = s.replace(/[([][^)\]]*[)\]]/g, " ");
  s = s.replace(NOISE, " ");
  s = s.normalize("NFKD").replace(/[̀-ͯ]/g, "");
  s = s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ");
  return s
    .replace(/\b(the|a|an)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function bigrams(s: string): string[] {
  const t = s.replace(/\s/g, "");
  const out: string[] = [];
  for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2));
  return out;
}

/** Sørensen–Dice similarity on character bigrams, 0..1. */
export function dice(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const A = bigrams(a);
  const B = bigrams(b);
  if (A.length === 0 || B.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const x of A) counts.set(x, (counts.get(x) ?? 0) + 1);
  let overlap = 0;
  for (const x of B) {
    const c = counts.get(x) ?? 0;
    if (c > 0) {
      overlap++;
      counts.set(x, c - 1);
    }
  }
  return (2 * overlap) / (A.length + B.length);
}

export function slugify(s: string): string {
  return (
    s
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "untitled"
  );
}

export function stripUrls(s: string): string {
  return s
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
