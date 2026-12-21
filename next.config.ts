// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["exceljs", "docxtemplater", "pizzip", "nodemailer"],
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
