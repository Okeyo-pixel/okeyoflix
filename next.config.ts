import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // better-sqlite3 is a native module: load it from node_modules at runtime, don't bundle it.
  serverExternalPackages: ["better-sqlite3"],
  // Read with fs at runtime (src/lib/home.ts, src/lib/title.ts): ship them with every function.
  // The catalog itself is on Turso in production, so the local databases are never shipped.
  outputFileTracingIncludes: {
    "/**": ["./data/providers.json", "./data/sports-where-to-watch.json"],
  },
  outputFileTracingExcludes: {
    "/**": ["./data/*.db", "./data/*.sqlite*", "./data/*.tmp*"],
  },
  images: {
    // TMDB CDN sizes instead of the optimizer (see src/lib/image-loader.ts).
    loader: "custom",
    loaderFile: "./src/lib/image-loader.ts",
    // Fewer candidate widths = much shorter srcset markup (171 images per home page).
    imageSizes: [160, 240, 360],
    deviceSizes: [500, 780, 1280, 1920],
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
