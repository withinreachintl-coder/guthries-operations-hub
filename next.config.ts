import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  reactCompiler: true,
  // Pin the workspace root to this project so Next stops inferring
  // C:\Users\wr200 from a parent lockfile.
  turbopack: { root: path.resolve(__dirname) },
};

export default nextConfig;
