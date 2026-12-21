// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { createHash, randomUUID } from "node:crypto";
import { sql, type Queryable } from "./db";

export type AuditInput = {
  entityType: string;
  entityId: string | null;
  actorUserId: string | null;
  viewerSub?: string | null;
  action: string;
  fromStatus?: string | null;
  toStatus?: string | null;
  comment?: string;
  payload?: Record<string, unknown>;
};

function stable(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return Object.fromEntries(entries.map(([key, item]) => [key, sortValue(item)]));
  }
  return value;
}

export function auditHash(prev: string, body: unknown): string {
  return createHash("sha256").update(prev).update("\n").update(stable(body)).digest("hex");
}

export async function appendAudit(tx: Queryable, input: AuditInput): Promise<void> {
  const locked = await tx.query<{ last_hash: string }>(
    "update audit_chain set last_hash = last_hash where id = 1 returning last_hash",
  );
  const prev = locked[0]?.last_hash ?? "GENESIS";
  const id = randomUUID();
  const at = new Date().toISOString();
  const body = {
    id,
    at,
    entityType: input.entityType,
    entityId: input.entityId,
    actorUserId: input.actorUserId,
    viewerSub: input.viewerSub ?? null,
    action: input.action,
    fromStatus: input.fromStatus ?? null,
    toStatus: input.toStatus ?? null,
    comment: input.comment ?? "",
    payload: input.payload ?? {},
  };
  const hash = auditHash(prev, body);
  await tx.query(
    `insert into audit_events (
      id, entity_type, entity_id, actor_user_id, viewer_sub, action, from_status, to_status, comment, payload, prev_hash, hash, event_at
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13)`,
    [
      id,
      body.entityType,
      body.entityId,
      body.actorUserId,
      body.viewerSub,
      body.action,
      body.fromStatus,
      body.toStatus,
      body.comment,
      JSON.stringify(body.payload),
      prev,
      hash,
      at,
    ],
  );
  await tx.query("update audit_chain set last_hash = $1 where id = 1", [hash]);
}

export async function verifyAuditChain(): Promise<{ ok: boolean; count: number }> {
  const chain = await sql<{ last_hash: string }>("select last_hash from audit_chain where id = 1");
  const events = await sql<{
    id: string;
    entity_type: string;
    entity_id: string | null;
    actor_user_id: string | null;
    viewer_sub: string | null;
    action: string;
    from_status: string | null;
    to_status: string | null;
    comment: string;
    payload: unknown;
    prev_hash: string;
    hash: string;
    event_at: string;
  }>("select * from audit_events order by seq asc");
  let prev = "GENESIS";
  for (const event of events) {
    let payload: unknown = event.payload ?? {};
    if (typeof event.payload === "string") {
      try {
        payload = JSON.parse(event.payload);
      } catch {
        payload = {};
      }
    }
    const body = {
      id: event.id,
      at: event.event_at,
      entityType: event.entity_type,
      entityId: event.entity_id,
      actorUserId: event.actor_user_id,
      viewerSub: event.viewer_sub,
      action: event.action,
      fromStatus: event.from_status,
      toStatus: event.to_status,
      comment: event.comment,
      payload,
    };
    const expected = auditHash(prev, body);
    if (event.prev_hash !== prev || event.hash !== expected) return { ok: false, count: events.length };
    prev = event.hash;
  }
  return { ok: (chain[0]?.last_hash ?? "GENESIS") === prev, count: events.length };
}
