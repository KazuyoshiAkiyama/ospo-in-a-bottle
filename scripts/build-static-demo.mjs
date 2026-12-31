// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const stage = path.join(root, ".static-demo-stage");
const outTarget = path.join(root, "docs-site", "demo");

rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });

try {
  for (const name of ["node_modules", "components", "modules", "src", "public", "config", "package.json", "tsconfig.json", "next.config.ts", "next-env.d.ts"]) {
    const srcPath = path.join(root, name);
    if (existsSync(srcPath)) symlinkSync(srcPath, path.join(stage, name));
  }

  const stageApp = path.join(stage, "app");
  cpSync(path.join(root, "src", "demo", "app"), stageApp, { recursive: true });
  for (const name of readdirSync(path.join(root, "app")).filter((file) => file.endsWith(".css"))) {
    cpSync(path.join(root, "app", name), path.join(stageApp, name));
  }

  const nextBin = path.join(root, "node_modules", ".bin", "next");
  execFileSync(nextBin, ["build"], {
    cwd: stage,
    stdio: "inherit",
    env: {
      ...process.env,
      STATIC_DEMO: "1",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  });

  rmSync(outTarget, { recursive: true, force: true });
  mkdirSync(path.dirname(outTarget), { recursive: true });
  cpSync(path.join(stage, "out"), outTarget, { recursive: true });
} finally {
  rmSync(stage, { recursive: true, force: true });
}
