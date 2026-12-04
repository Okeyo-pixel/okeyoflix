/**
 * Calls each external API once and reports OK / FAIL.
 * Run with: npm run check-keys   (reads .env.local)
 */

type Result = { name: string; ok: boolean; detail: string };

async function checkTmdb(): Promise<Result> {
  const token = process.env.TMDB_API_READ_TOKEN;
  if (!token) return { name: "TMDB", ok: false, detail: "TMDB_API_READ_TOKEN is not set" };
  try {
    const res = await fetch("https://api.themoviedb.org/3/configuration", {
      headers: { Authorization: `Bearer ${token}`, accept: "application/json" },
    });
    if (!res.ok) return { name: "TMDB", ok: false, detail: `HTTP ${res.status} ${res.statusText}` };
    return { name: "TMDB", ok: true, detail: "authenticated" };
  } catch (err) {
    return { name: "TMDB", ok: false, detail: String(err) };
  }
}

async function checkYouTube(): Promise<Result> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return { name: "YouTube", ok: false, detail: "YOUTUBE_API_KEY is not set" };
  try {
    const url = new URL("https://www.googleapis.com/youtube/v3/videos");
    url.searchParams.set("part", "id");
    url.searchParams.set("id", "dQw4w9WgXcQ");
    url.searchParams.set("key", key);
    const res = await fetch(url);
    if (!res.ok)
      return { name: "YouTube", ok: false, detail: `HTTP ${res.status} ${res.statusText}` };
    return { name: "YouTube", ok: true, detail: "key accepted" };
  } catch (err) {
    return { name: "YouTube", ok: false, detail: String(err) };
  }
}

async function main(): Promise<void> {
  const results = await Promise.all([checkTmdb(), checkYouTube()]);
  for (const r of results) {
    console.log(`${r.ok ? "OK  " : "FAIL"}  ${r.name}: ${r.detail}`);
  }
  process.exit(results.every((r) => r.ok) ? 0 : 1);
}

void main();
