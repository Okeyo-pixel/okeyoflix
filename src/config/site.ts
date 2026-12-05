/** Single source of truth for the site name. Change NEXT_PUBLIC_SITE_NAME (or the fallback) to rename. */
export const SITE_NAME: string = process.env.NEXT_PUBLIC_SITE_NAME ?? "OkeyoFlix";

export const SITE_DESCRIPTION =
  "A personal streaming hub: free legal films and documentaries, plus where to watch everything else in Kenya.";

/** Public URL (metadata, sitemap, Open Graph). Set NEXT_PUBLIC_SITE_URL in production. */
export const SITE_URL: string = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://watch.mauriceokeyo.com"
).replace(/\/$/, "");
