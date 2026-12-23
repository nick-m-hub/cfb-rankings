import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // The Coefficient Playoff moved under Playoff Models (2026-12-08); query strings (?format=12) carry over.
  redirects: async () => [
    { source: "/coefficient", destination: "/playoff-models/uefa", permanent: true },
    { source: "/coefficient/:season", destination: "/playoff-models/uefa/:season", permanent: true },
    // Temporary: /promotion becomes an index page once there is a second promotion system.
    { source: "/promotion", destination: "/promotion/leagues", permanent: false },
  ],
  partialPrefetching: true,
  // The share-image route reads team logos from disk; make sure they ship with that function.
  outputFileTracingIncludes: { "/api/share/top25": ["./public/logos/*.png"] },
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
