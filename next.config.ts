import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Internal admin tool reading live DB state on every request: we use the
  // dynamic rendering model and opt out of Cache Components for now.
  cacheComponents: false,
  partialPrefetching: false,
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
