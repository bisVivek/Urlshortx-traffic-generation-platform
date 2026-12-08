import type { NextConfig } from "next";

// Every admin page reads live data from the local SQLite file, so pages are
// rendered per request (each page calls `await connection()`); no component cache.
const nextConfig: NextConfig = {
  // Self-contained server in .next/standalone, used by the Docker image.
  output: "standalone",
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
