import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Internal admin tool reading live DB state on every request: we use the
  // dynamic rendering model and opt out of Cache Components for now.
  cacheComponents: false,
  partialPrefetching: false,
  experimental: {
    // Case uploads: up to two images of 20 MB each, plus multipart overhead.
    serverActions: { bodySizeLimit: "45mb" },
    proxyClientMaxBodySize: "45mb",
  },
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
