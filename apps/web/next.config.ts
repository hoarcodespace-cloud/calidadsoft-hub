import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  transpilePackages: ["@calidad/shared", "@calidad/collaboration"],
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "pg"],
  outputFileTracingRoot: path.join(__dirname),
};

export default nextConfig;
