import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // @repo/domain ships TypeScript source shared with the engine.
  transpilePackages: ["@repo/domain"],
};

export default nextConfig;
