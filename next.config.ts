// NOT USED. Next 14.2.30 (see package.json) does not load a TypeScript config
// file; TypeScript next.config support arrived in Next 15. The configuration
// this project actually runs on is next.config.mjs, which is kept identical to
// this file. Edit next.config.mjs - edits here have no effect.
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  eslint: {
    ignoreDuringBuilds: false
  }
};

export default nextConfig;
