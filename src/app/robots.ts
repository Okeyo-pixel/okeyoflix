import type { MetadataRoute } from "next";
import { SITE_URL } from "@/config/site";

/** robots.txt: pages may be indexed; APIs and the player are not useful to crawlers. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/watch/", "/profiles"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
