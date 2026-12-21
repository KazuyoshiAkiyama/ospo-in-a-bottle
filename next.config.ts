import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["exceljs", "docxtemplater", "pizzip"],
  outputFileTracingIncludes: {
    "*": [
      "./config/**/*",
      "./db/migrations/**/*",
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
