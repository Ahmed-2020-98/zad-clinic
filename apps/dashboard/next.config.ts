import type { NextConfig } from "next";

// The browser only talks to the dashboard's own origin; these rewrites forward
// API and Sanctum calls to Laravel so session cookies stay first-party (ADR 0001).
const API_URL = process.env.API_URL ?? "http://localhost:8000";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  transpilePackages: ["@zad/api-client"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${API_URL}/api/:path*` },
      { source: "/sanctum/:path*", destination: `${API_URL}/sanctum/:path*` },
    ];
  },
};

export default nextConfig;
