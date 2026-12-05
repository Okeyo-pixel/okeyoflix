import type { MetadataRoute } from "next";
import { SITE_URL } from "@/config/site";

/**
 * Sitemap: the browsing pages. Title pages are reachable from them; listing all ~64,000 here
 * would mean a full catalog scan per request (CLAUDE.md: no full-table scans on page load).
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const pages: [string, MetadataRoute.Sitemap[number]["changeFrequency"], number][] = [
    ["/", "daily", 1],
    ["/free", "daily", 0.9],
    ["/movies", "daily", 0.8],
    ["/series", "daily", 0.8],
    ["/documentaries", "daily", 0.8],
    ["/live", "hourly", 0.7],
    ["/sports", "hourly", 0.7],
    ["/search", "weekly", 0.5],
    ["/about", "monthly", 0.3],
  ];
  return pages.map(([path, changeFrequency, priority]) => ({
    url: `${SITE_URL}${path}`,
    changeFrequency,
    priority,
  }));
}
