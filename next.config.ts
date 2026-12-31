// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { NextConfig } from "next";
import { moduleRewrites } from "./modules/manifests";

const staticDemo = process.env.STATIC_DEMO === "1";
const basePath = staticDemo ? "/ospo-in-a-bottle/demo" : undefined;

const nextConfig: NextConfig = staticDemo
  ? {
      output: "export",
      basePath,
      trailingSlash: true,
      images: { unoptimized: true },
      env: {
        NEXT_PUBLIC_STATIC_DEMO: "1",
        NEXT_PUBLIC_BASE_PATH: basePath ?? "",
      },
      poweredByHeader: false,
    }
  : {
      output: "standalone",
      serverExternalPackages: ["@modelcontextprotocol/server", "exceljs", "docxtemplater", "pizzip", "nodemailer"],
      outputFileTracingIncludes: {
        "*": [
          "./config/**/*",
          "./content/**/*",
          "./db/migrations/**/*",
          "./samples/**/*",
          "./node_modules/generator-function/**/*",
          "./node_modules/async-function/**/*",
        ],
      },
      images: { unoptimized: true },
      outputFileTracingExcludes: { "*": ["./node_modules/sharp/**/*", "./node_modules/@img/**/*"] },
      poweredByHeader: false,
      rewrites: async () => moduleRewrites(),
    };

export default nextConfig;
