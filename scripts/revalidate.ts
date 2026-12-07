// Tells the live site that a new catalog is in Turso (BUILD_PLAN Phase 10), so cached pages
// re-render. Last step of `npm run publish`.
//   node --env-file-if-exists=.env.local scripts/revalidate.ts
// .env.local: SITE_URL (e.g. https://watch.mauriceokeyo.com) and REVALIDATE_SECRET (the same
// value as in Vercel). Skips politely when they are not set yet.
const site = process.env.SITE_URL;
const secret = process.env.REVALIDATE_SECRET;
if (!site || !secret) {
  console.log("revalidate skipped: set SITE_URL and REVALIDATE_SECRET in .env.local");
  process.exit(0);
}
const res = await fetch(new URL("/api/revalidate", site), {
  method: "POST",
  headers: { "x-revalidate-secret": secret },
});
if (!res.ok) {
  console.error(`revalidate failed: HTTP ${res.status} ${await res.text()}`);
  process.exit(1);
}
console.log(`revalidated ${site}`);

export {};
