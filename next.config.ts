import type { NextConfig } from "next";

const config: NextConfig = {
  // The embedded database (local development only) loads files from its own package folder.
  serverExternalPackages: ["@electric-sql/pglite"],
  // Keeps pages up and re-sends actions when a phone loses signal for a moment.
  experimental: { useOffline: true },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
      ],
    }];
  },
};

export default config;
