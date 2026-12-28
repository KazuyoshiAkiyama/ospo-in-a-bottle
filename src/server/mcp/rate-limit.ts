// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

/** Fixed-window counters kept in memory. One app process serves the portal, so this is enough. */
const WINDOW_MS = 60_000;

export const LIMITS = {
  /** Requests per token per minute. */
  perToken: 120,
  /** Write tool calls per token per minute. */
  writesPerToken: 20,
  /** Failed authentication attempts per client address per minute. */
  authFailuresPerAddress: 30,
};

type Bucket = { start: number; count: number };
const buckets = new Map<string, Bucket>();

function envLimit(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

export function take(key: string, limit: number, now = Date.now()): { ok: boolean; retryAfter: number } {
  const bucket = buckets.get(key);
  if (!bucket || now - bucket.start >= WINDOW_MS) {
    buckets.set(key, { start: now, count: 1 });
    if (buckets.size > 10_000) {
      for (const [k, b] of buckets) if (now - b.start >= WINDOW_MS) buckets.delete(k);
    }
    return { ok: true, retryAfter: 0 };
  }
  bucket.count += 1;
  if (bucket.count > limit) return { ok: false, retryAfter: Math.max(1, Math.ceil((bucket.start + WINDOW_MS - now) / 1000)) };
  return { ok: true, retryAfter: 0 };
}

export function peek(key: string, limit: number, now = Date.now()): boolean {
  const bucket = buckets.get(key);
  if (!bucket || now - bucket.start >= WINDOW_MS) return true;
  return bucket.count < limit;
}

export const tokenLimit = () => envLimit("OSPO_MCP_RATE_LIMIT", LIMITS.perToken);
export const writeLimit = () => envLimit("OSPO_MCP_WRITE_RATE_LIMIT", LIMITS.writesPerToken);
export const authFailureLimit = () => envLimit("OSPO_MCP_AUTH_FAILURE_LIMIT", LIMITS.authFailuresPerAddress);

export function resetRateLimits(): void {
  buckets.clear();
}
