import type { MetadataRoute } from "next";

/**
 * robots.txt: disallow everything. OkeyoFlix is a personal site (BUILD_PLAN Phase 10 gate):
 * search engines stay out; every page also carries `noindex` (src/app/layout.tsx).
 */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
