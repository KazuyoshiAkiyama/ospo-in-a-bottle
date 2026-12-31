// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { InsightSourceResult } from "../types";

export type InsightDeps = {
  fetchImpl?: typeof fetch;
  token?: string;
  exec?: (file: string, args: string[]) => Promise<string>;
};

const TIMEOUT_MS = 15_000;

export async function getJson(fetchImpl: typeof fetch, url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const response = await fetchImpl(url, { headers: { accept: "application/json", ...headers }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${response.status}`);
  return response.json();
}

export function failed(source: string, error: unknown): InsightSourceResult {
  return { source, ok: false, data: {}, error: error instanceof Error ? error.message : "取得できませんでした" };
}

export function skipped(source: string, reason: string): InsightSourceResult {
  return { source, ok: true, skipped: true, data: { reason } };
}
