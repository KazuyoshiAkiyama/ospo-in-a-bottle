import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.DOCKER_BUILD === "1" ? { output: "standalone" as const } : {}),
  serverExternalPackages: ["@electric-sql/pglite", "pg", "exceljs", "docxtemplater", "pizzip"],
  outputFileTracingIncludes: {
    "*": [
      "./config/**/*",
      "./migrations/**/*",
      "./samples/**/*",
      "./node_modules/generator-function/**/*",
      "./node_modules/async-function/**/*",
    ],
  },
  poweredByHeader: false,
  async rewrites() {
    return [{ source: "/favicon.ico", destination: "/icon.svg" }];
  },
};

export default nextConfig;
