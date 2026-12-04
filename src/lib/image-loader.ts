"use client";

/**
 * Global next/image loader (next.config.ts `images.loaderFile`).
 *
 * TMDB already serves fixed sizes from its CDN, so we pick the nearest TMDB size instead of
 * routing 55k posters through the Next.js optimizer (Vercel's free tier allows only ~1,000
 * optimized source images a month). Other allow-listed hosts (YouTube thumbnails,
 * archive.org, Wikimedia) are passed through unchanged: they're already small/fixed-size.
 */
const TMDB = /^https:\/\/image\.tmdb\.org\/t\/p\/(w\d+|original)\//;

// Ladders per image kind, keyed by the size stored at ingestion.
const LADDERS: Record<string, number[]> = {
  w500: [92, 154, 185, 342, 500, 780], // posters
  w1280: [300, 780, 1280], // backdrops
  w185: [45, 185], // cast photos
  w92: [92], // provider logos
};

export default function imageLoader({ src, width }: { src: string; width: number }): string {
  const m = TMDB.exec(src);
  // Fixed-size sources (YouTube / Archive / Wikimedia thumbnails): same file at every width.
  if (!m) return `${src}#w${width}`;
  const ladder = LADDERS[m[1]] ?? [Number(m[1].slice(1)) || 500];
  const size = ladder.find((w) => w >= width) ?? ladder[ladder.length - 1];
  // The "#w" fragment never reaches the server (same cached file); it marks the URL as
  // width-aware so next/image's dev check doesn't warn when the size equals the stored one.
  // Fragments are fine in srcset; browsers fetch (and cache) the URL without them.
  return `${src.replace(TMDB, `https://image.tmdb.org/t/p/w${size}/`)}#w${width}`;
}
