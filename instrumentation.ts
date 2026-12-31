// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
export async function register(): Promise<void> {
  if (process.env.NEXT_PHASE === "phase-production-build" || process.env.npm_lifecycle_event === "build") return;
  // Only this form of the condition keeps the import out of the edge bundle, which npm run dev also compiles.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { ensureBootstrapped } = await import("./src/server/bootstrap");
    try {
      await ensureBootstrapped();
    } catch (error) {
      console.error(error);
      process.exit(1);
    }
  }
}
