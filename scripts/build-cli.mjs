// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { build } from "esbuild";

await build({
  entryPoints: ["src/cli/main.ts"],
  outfile: "dist/ospo.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  // unzipper asks for it only to read from S3, which the app does not do.
  external: ["@aws-sdk/client-s3"],
  // yaml is CommonJS and calls require() for Node.js modules.
  banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
});
