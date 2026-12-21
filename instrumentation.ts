// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.npm_lifecycle_event === "build") return;
  const { ensureBootstrapped } = await import("./src/server/bootstrap");
  try {
    await ensureBootstrapped();
  } catch (error) {
    console.error(error instanceof Error ? error.message : "startup failed");
  }
}
