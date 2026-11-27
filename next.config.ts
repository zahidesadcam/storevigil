import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["playwright"],
  outputFileTracingRoot: path.join(process.cwd()),
};

export default nextConfig;
