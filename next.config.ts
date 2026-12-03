import type { NextConfig } from "next";

// User data must never be copied into the build: uploads can be many GB, and anything inside
// .next/ is wiped by the next build. `npm start` (scripts/start.mjs) points the server at these folders.
const DATA_FOLDERS = ["./uploads/**/*", "./db/**/*"];

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingExcludes: {
    "/*": DATA_FOLDERS, // every route's trace
    "next-server": DATA_FOLDERS, // the production server's own trace
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
};

export default nextConfig;
