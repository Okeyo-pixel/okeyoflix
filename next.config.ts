import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // better-sqlite3 is a native module: load it from node_modules at runtime, don't bundle it.
  serverExternalPackages: ["better-sqlite3"],
  images: {
    // Allow-listed image hosts only (CLAUDE.md): TMDB, archive.org, YouTube thumbnails, Wikimedia.
    remotePatterns: [
      { protocol: "https", hostname: "image.tmdb.org", pathname: "/t/p/**" },
      { protocol: "https", hostname: "archive.org", pathname: "/services/img/**" },
      { protocol: "https", hostname: "i.ytimg.com", pathname: "/vi/**" },
      { protocol: "https", hostname: "upload.wikimedia.org", pathname: "/**" },
    ],
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
