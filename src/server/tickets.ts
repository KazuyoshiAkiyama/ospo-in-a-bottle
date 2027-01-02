// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { safeNotify } from "../plugins";
import { createDraftFromTicket, recordTicketConverted } from "./application-facade";
import { appendAudit } from "./audit";
import { asIso, sql, withTransaction } from "./db";
import { AppError } from "./errors";
import { ADDRESSED } from "./roles";
import { loadModules, moduleEnabled, requireModule } from "./modules";
import type { Actor } from "./types";
import { actorOf } from "./users";
import { safeHttpUrl } from "../shared/safe-url";
import { can, requireCapability } from "./authorize";

function safeRelatedUrl(value: string | undefined): string {
  const raw = (value ?? "").trim();
  if (!raw) return "";
  if (!safeHttpUrl(raw)) throw new AppError("リポジトリURLは http または https だけです", 400, "validation");
  return raw;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATUS_LABEL: Record<string, string> = {
  new: "新規",
  in_progress: "対応中",
  answered: "回答済み",
  converted: "申請へ変換済み",
  closed: "クローズ",
};

export const TICKET_TARGETS = [
  ["contribution", "貢献申請"],
  ["publication", "公開申請"],
  ["project_review", "プロジェクト審査"],
  ["contributor_qualification", "貢献者資格"],
  ["event_attendance", "イベント参加"],
  ["sponsorship", "スポンサー・展示"],
] as const;

export function openTicketTargets(): (typeof TICKET_TARGETS)[number][0][] {
  const { requests, events } = loadModules();
  if (!requests) return [];
  return TICKET_TARGETS.map(([id]) => id).filter((id) => events || (id !== "event_attendance" && id !== "sponsorship"));
}

export type TicketView = {
  id: string;
  title: string;
  body: string;
  category: string;
  requesterId: string;
  requesterName: string;
  relatedRepoUrl: string;
  assigneeId: string | null;
  assigneeName: string;
  status: string;
  statusLabel: string;
  answer: string;
  convertedToType: string | null;
  convertedToId: string | null;
  targetUrl: string | null;
  isReport: boolean;
  forwarded: boolean;
  contentHidden: boolean;
  createdAt: string;
  updatedAt: string;
};

export type TicketRow = {
  id: string;
  title: string;
  body: string;
  category: string;
  requester_id: string;
  requester_name: string;
  related_repo_url: string;
  assignee_id: string | null;
  assignee_name: string | null;
  status: string;
  answer: string;
  converted_to_type: string | null;
  converted_to_id: string | null;
  is_report: unknown;
  forwarded: unknown;
  legal_opened: unknown;
  in_ospo: unknown;
  in_legal: unknown;
  created_at: unknown;
  updated_at: unknown;
};

/** $1 is the user who reads. */
const SELECT = `select t.id, t.title, t.body, t.category, t.requester_id, ru.name as requester_name,
  t.related_repo_url, t.assignee_id, au.name as assignee_name, t.status, t.answer,
  t.converted_to_type, t.converted_to_id, t.created_at, t.updated_at,
  exists (select 1 from community_reports r where r.ticket_id = t.id) as is_report,
  exists (select 1 from ticket_recipients f where f.ticket_id = t.id and f.user_id = $1 and f.removed_at is null) as forwarded,
  exists (select 1 from ticket_messages d where d.ticket_id = t.id and d.room = 'with_legal') as legal_opened,
  exists (select 1 from (${ADDRESSED}) who where who.user_id = $1 and who.capability_id = 'ticket.discuss.ospo') as in_ospo,
  exists (select 1 from (${ADDRESSED}) who where who.user_id = $1 and who.capability_id = 'ticket.discuss.legal') as in_legal
  from tickets t
  join users ru on ru.id = t.requester_id
  left join users au on au.id = t.assignee_id`;

function view(row: TicketRow): TicketView {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    category: row.category,
    requesterId: row.requester_id,
    requesterName: row.requester_name,
    relatedRepoUrl: row.related_repo_url,
    assigneeId: row.assignee_id,
    assigneeName: row.assignee_name || "",
    status: row.status,
    statusLabel: STATUS_LABEL[row.status] ?? row.status,
    answer: row.answer,
    convertedToType: row.converted_to_type,
    convertedToId: row.converted_to_id,
    targetUrl: targetUrl(row.converted_to_type, row.converted_to_id),
    isReport: Boolean(row.is_report),
    forwarded: Boolean(row.forwarded),
    contentHidden: false,
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

function targetUrl(type: string | null, id: string | null): string | null {
  if (!type || !id) return null;
  if (type === "contribution" || type === "publication") return `/applications/${id}`;
  if (type === "project_review") return `/projects/${id}`;
  if (type === "contributor_qualification") return `/qualifications/${id}`;
  return null;
}

function readsReport(actor: Actor, row: TicketRow): boolean {
  if (can(actor, "community.reports.read")) return true;
  const mine = can(actor, "ticket.read.own") && actor.id === row.requester_id;
  return mine && moduleEnabled("community") && can(actor, "community.read");
}

function visible(actor: Actor, row: TicketRow): boolean {
  if (can(actor, "ticket.manage")) return true;
  if (row.is_report) return readsReport(actor, row);
  if (row.forwarded || (row.legal_opened && row.in_legal)) return true;
  return can(actor, "ticket.read.all") || (can(actor, "ticket.read.own") && actor.id === row.requester_id);
}

function viewFor(actor: Actor, row: TicketRow): TicketView {
  if (!row.is_report || readsReport(actor, row)) return view(row);
  return { ...view(row), body: "", requesterId: "", requesterName: "", relatedRepoUrl: "", assigneeId: null, assigneeName: "", answer: "", contentHidden: true };
}

export async function requireTicketHandler(actor: Actor, id: string): Promise<TicketRow> {
  requireCapability(actor, "ticket.manage", "問い合わせに対応する権限がありません");
  const row = await requireVisible(actor, id);
  if (row.is_report) requireCapability(actor, "community.reports.read", "コミュニティの報告に対応する権限がありません");
  return row;
}

export async function requireVisible(actor: Actor, id: string): Promise<TicketRow> {
  if (!UUID_RE.test(id)) throw new AppError("問い合わせが見つかりません", 404, "not_found");
  const rows = await sql<TicketRow>(`${SELECT} where t.id = $2`, [actor.id, id]);
  if (!rows[0] || !visible(actor, rows[0])) throw new AppError("問い合わせが見つかりません", 404, "not_found");
  return rows[0];
}

export async function listTickets(actor: Actor, status?: string): Promise<TicketView[]> {
  const params: unknown[] = [actor.id];
  const where: string[] = [];
  if (status && status in STATUS_LABEL) {
    params.push(status);
    where.push(`t.status = $${params.length}`);
  }
  const clause = where.length ? `where ${where.join(" and ")}` : "";
  const rows = await sql<TicketRow>(`${SELECT} ${clause} order by t.created_at desc`, params);
  return rows.filter((row) => visible(actor, row)).map((row) => viewFor(actor, row));
}

export async function getTicket(actor: Actor, id: string): Promise<TicketView> {
  return viewFor(actor, await requireVisible(actor, id));
}

export async function createTicket(input: {
  actor: Actor;
  title: string;
  body: string;
  category?: string;
  relatedRepoUrl?: string;
}): Promise<{ id: string }> {
  requireCapability(input.actor, "ticket.create", "問い合わせを作成する権限がありません");
  const title = input.title.trim();
  const body = input.body.trim();
  if (!title || title.length > 120) throw new AppError("件名を入力してください", 400, "validation");
  if (!body || body.length > 4000) throw new AppError("内容を入力してください", 400, "validation");
  const category = (input.category ?? "general").trim() || "general";
  if (category !== "general") {
    const { loadInquiryCategories } = await import("./config");
    if (!loadInquiryCategories().some((item) => item.id === category)) {
      throw new AppError("相談の種類が不正です", 400, "validation");
    }
  }
  const id = randomUUID();
  await withTransaction(async (tx) => {
    await tx.query(
      `insert into tickets (id, title, body, category, requester_id, related_repo_url, status)
       values ($1, $2, $3, $4, $5, $6, 'new')`,
      [id, title, body, category, input.actor.id, safeRelatedUrl(input.relatedRepoUrl)],
    );
    await appendAudit(tx, {
      entityType: "ticket",
      entityId: id,
      actorUserId: input.actor.id,
      action: "create",
      toStatus: "new",
      payload: { title },
    });
  });
  return { id };
}

export async function assignTicket(input: { actor: Actor; ticketId: string }): Promise<TicketView> {
  requireCapability(input.actor, "ticket.manage", "問い合わせに対応する権限がありません");
  return changeTicket(input.actor, input.ticketId, ["new", "in_progress"], "in_progress", {
    assignee: input.actor.id,
  });
}

export async function answerTicket(input: { actor: Actor; ticketId: string; answer: string }): Promise<TicketView> {
  requireCapability(input.actor, "ticket.manage", "問い合わせに対応する権限がありません");
  const answer = input.answer.trim();
  if (!answer) throw new AppError("回答を記入してください", 400, "comment_required");
  const updated = await changeTicket(input.actor, input.ticketId, ["new", "in_progress"], "answered", {
    assignee: input.actor.id,
    answer,
  });
  await safeNotify({ userId: updated.requesterId, title: "問い合わせに回答しました", body: updated.title, href: `/tickets/${updated.id}` });
  return updated;
}

export async function closeTicket(input: { actor: Actor; ticketId: string }): Promise<TicketView> {
  requireCapability(input.actor, "ticket.manage", "問い合わせに対応する権限がありません");
  return changeTicket(input.actor, input.ticketId, ["answered", "converted"], "closed", {});
}

async function changeTicket(
  actor: Actor,
  ticketId: string,
  from: string[],
  status: string,
  extra: { assignee?: string; answer?: string },
): Promise<TicketView> {
  await requireTicketHandler(actor, ticketId);
  const marks = from.map((_, index) => `$${index + 5}`).join(", ");
  return withTransaction(async (tx) => {
    const updated = await tx.query<{ id: string }>(
      `update tickets
       set status = $2,
           assignee_id = coalesce($3, assignee_id),
           answer = coalesce($4, answer),
           updated_at = now()
       where id = $1 and status in (${marks})
       returning id`,
      [ticketId, status, extra.assignee ?? null, extra.answer ?? null, ...from],
    );
    if (!updated[0]) throw new AppError("この操作はいまの状態ではできません", 409, "invalid_transition");
    await appendAudit(tx, {
      entityType: "ticket",
      entityId: ticketId,
      actorUserId: actor.id,
      action: status,
      toStatus: status,
      comment: extra.answer ?? "",
    });
    const rows = await tx.query<TicketRow>(`${SELECT} where t.id = $2`, [actor.id, ticketId]);
    return view(rows[0]);
  });
}

export async function convertTicket(input: {
  actor: Actor;
  ticketId: string;
  targetWorkflow: string;
}): Promise<{ result: "ok"; draftId: string; targetUrl: string }> {
  requireModule("requests");
  const ticket = await requireTicketHandler(input.actor, input.ticketId);
  // A request has more readers than the report, and the body quotes the reported post.
  if (ticket.is_report) throw new AppError("コミュニティの報告は申請に変換できません", 409, "invalid_transition");
  if (ticket.status === "converted" && ticket.converted_to_id && ticket.converted_to_type === input.targetWorkflow) {
    return { result: "ok", draftId: ticket.converted_to_id, targetUrl: targetUrl(ticket.converted_to_type, ticket.converted_to_id) ?? "" };
  }
  if (ticket.status !== "new" && ticket.status !== "in_progress") {
    throw new AppError("この問い合わせは変換できません", 409, "invalid_transition");
  }
  const draft = await createDraftFromTicket({
    contractVersion: "1",
    idempotencyKey: `${ticket.id}:${input.targetWorkflow}`,
    sourceTicketId: ticket.id,
    targetWorkflow: input.targetWorkflow,
    requesterId: ticket.requester_id,
    requestedBy: input.actor,
    title: ticket.title,
    summary: ticket.body,
    relatedRepoUrl: ticket.related_repo_url,
  });
  const saved = await withTransaction(async (tx) => {
    await draft.write(tx);
    const key = `${ticket.id}:${input.targetWorkflow}`;
    const rows = await tx.query<{ id: string }>(
      `update tickets
       set status = 'converted', converted_to_type = $2, converted_to_id = $3, conversion_key = $4,
           converted_at = now(), converted_by = $5, updated_at = now()
       where id = $1 and status in ('new', 'in_progress') and converted_to_id is null
       returning id`,
      [ticket.id, input.targetWorkflow, draft.draftId, key, input.actor.id],
    );
    if (!rows[0]) throw new AppError("この問い合わせは変換できません", 409, "invalid_transition");
    await appendAudit(tx, {
      entityType: "ticket",
      entityId: ticket.id,
      actorUserId: input.actor.id,
      action: "convert",
      fromStatus: ticket.status,
      toStatus: "converted",
      payload: { targetWorkflow: input.targetWorkflow, draftId: draft.draftId },
    });
    await recordTicketConverted(tx, {
      ticketId: ticket.id,
      draftId: draft.draftId,
      targetWorkflow: input.targetWorkflow,
      requesterId: ticket.requester_id,
      requestedBy: input.actor.id,
    });
    return draft;
  });
  await safeNotify({
    userId: ticket.requester_id,
    title: "問い合わせを申請の下書きにしました",
    body: ticket.title,
    href: saved.targetUrl,
  });
  return { result: "ok", draftId: saved.draftId, targetUrl: saved.targetUrl };
}

export async function seedDemoTicket(): Promise<void> {
  const existing = await sql<{ n: number }>("select count(*)::int as n from tickets");
  if (Number(existing[0]?.n ?? 0) > 0) return;
  await createTicket({
    actor: actorOf("tanaka"),
    title: "queue-js のライセンスを確認したい",
    body: "社内で使っている queue-js を直して上流へ出す前に、ライセンスの読み方を確認したいです。",
    relatedRepoUrl: "https://example.com/queue-js",
    category: "license",
  });
}
