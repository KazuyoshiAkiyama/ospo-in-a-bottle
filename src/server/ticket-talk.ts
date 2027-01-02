// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { safeNotify } from "../plugins";
import type { Capability } from "../shared/capabilities";
import type { TicketRoom } from "../shared/ticket-rooms";
import { appendAudit } from "./audit";
import { can } from "./authorize";
import { asIso, sql, withTransaction } from "./db";
import { AppError } from "./errors";
import { ADDRESSED } from "./roles";
import { requireTicketHandler, requireVisible, type TicketRow } from "./tickets";
import type { Actor } from "./types";
import { actorFromRow, findUserById } from "./users";

const OPEN = ["new", "in_progress", "answered"];

export type TicketMessage = { id: string; authorName: string; body: string; createdAt: string };
export type TicketTalk = {
  rooms: { room: TicketRoom; messages: TicketMessage[] }[];
  recipients: { id: string; name: string; message: string; forwardedBy: string; forwardedAt: string }[];
};

/** Forwarding opens only the room of the recipients. The requester sees no room, and an administrator reads no discussion. */
export function roomsFor(actor: Actor, ticket: Pick<TicketRow, "requester_id" | "forwarded" | "is_report" | "in_ospo" | "in_legal">): TicketRoom[] {
  if (actor.id === ticket.requester_id) return [];
  if (ticket.is_report && !can(actor, "community.reports.read")) return [];
  const rooms: TicketRoom[] = [];
  if (ticket.forwarded || can(actor, "ticket.manage")) rooms.push("recipients");
  if (ticket.in_legal && !ticket.is_report) rooms.push("with_legal");
  if (ticket.in_ospo) rooms.push("ospo_only");
  return rooms;
}

export async function ticketTalk(actor: Actor, ticketId: string): Promise<TicketTalk> {
  const ticket = await requireVisible(actor, ticketId);
  const rooms = roomsFor(actor, ticket);
  if (rooms.length === 0) return { rooms: [], recipients: [] };
  const rows = await sql<{ id: string; room: TicketRoom; author: string; body: string; created_at: unknown }>(
    `select m.id, m.room, u.name as author, m.body, m.created_at from ticket_messages m join users u on u.id = m.author_id
     where m.ticket_id = $1 and m.room in (select value from json_each($2)) order by m.created_at, m.id`,
    [ticket.id, rooms],
  );
  const recipients = rooms.includes("recipients")
    ? await sql<{ id: string; name: string; message: string; by_name: string; forwarded_at: unknown }>(
        `select u.id, u.name, r.message, b.name as by_name, r.forwarded_at from ticket_recipients r
         join users u on u.id = r.user_id join users b on b.id = r.forwarded_by
         where r.ticket_id = $1 and r.removed_at is null order by r.forwarded_at`,
        [ticket.id],
      )
    : [];
  return {
    rooms: rooms.map((room) => ({
      room,
      messages: rows.filter((row) => row.room === room).map((row) => ({ id: row.id, authorName: row.author, body: row.body, createdAt: asIso(row.created_at) })),
    })),
    recipients: recipients.map((row) => ({ id: row.id, name: row.name, message: row.message, forwardedBy: row.by_name, forwardedAt: asIso(row.forwarded_at) })),
  };
}

export async function forwardTicket(input: { actor: Actor; ticketId: string; userId: string; message: string }): Promise<void> {
  const ticket = await requireTicketHandler(input.actor, input.ticketId);
  const message = input.message.trim();
  if (!OPEN.includes(ticket.status)) throw new AppError("この操作はいまの状態ではできません", 409, "invalid_transition");
  if (message.length > 1000) throw new AppError("コメントが長すぎます", 400, "validation");
  const found = await findUserById(input.userId);
  const person = found && (await actorFromRow(found, { authMode: "dev" }));
  if (!person) throw new AppError("回送先を選んでください", 400, "validation");
  if (person.id === ticket.requester_id) throw new AppError("依頼した本人には回送できません", 400, "validation");
  if (ticket.is_report && !can(person, "community.reports.read")) throw new AppError("コミュニティの報告は、報告を見る権限のある人にだけ回送できます", 400, "validation");
  await withTransaction(async (tx) => {
    await tx.query(
      `insert into ticket_recipients (ticket_id, user_id, message, forwarded_by) values ($1, $2, $3, $4)
       on conflict (ticket_id, user_id) do update set message = excluded.message, forwarded_by = excluded.forwarded_by, forwarded_at = now(), removed_at = null`,
      [ticket.id, person.id, message, input.actor.id],
    );
    await tx.query("update tickets set status = case status when 'new' then 'in_progress' else status end, updated_at = now() where id = $1", [ticket.id]);
    await appendAudit(tx, { entityType: "ticket", entityId: ticket.id, actorUserId: input.actor.id, action: "forward", payload: { userId: person.id } });
  });
  await safeNotify({ userId: person.id, title: "問い合わせが回送されました", body: ticket.title, href: `/tickets/${ticket.id}` });
}

export async function endForwarding(input: { actor: Actor; ticketId: string; userId: string }): Promise<void> {
  const ticket = await requireTicketHandler(input.actor, input.ticketId);
  await withTransaction(async (tx) => {
    const ended = await tx.query("update ticket_recipients set removed_at = now() where ticket_id = $1 and user_id = $2 and removed_at is null returning user_id", [ticket.id, input.userId]);
    if (ended.length > 0) await appendAudit(tx, { entityType: "ticket", entityId: ticket.id, actorUserId: input.actor.id, action: "forward_end", payload: { userId: input.userId } });
  });
}

export async function writeMessage(input: { actor: Actor; ticketId: string; room: string; body: string }): Promise<void> {
  const ticket = await requireVisible(input.actor, input.ticketId);
  const room = roomsFor(input.actor, ticket).find((item) => item === input.room);
  if (!room) throw new AppError("この議論に書き込む権限がありません", 403, "forbidden");
  const body = input.body.trim();
  if (!body || body.length > 4000) throw new AppError("内容を入力してください", 400, "validation");
  await withTransaction(async (tx) => {
    await tx.query("insert into ticket_messages (id, ticket_id, room, author_id, body) values ($1, $2, $3, $4, $5)", [randomUUID(), ticket.id, room, input.actor.id, body]);
    // The text stays out of the audit log, because the log has other readers.
    await appendAudit(tx, { entityType: "ticket", entityId: ticket.id, actorUserId: input.actor.id, action: "message", payload: { room } });
  });
  const notice = { title: "問い合わせに書き込みがありました", body: ticket.title, href: `/tickets/${ticket.id}` };
  const people = new Set(room === "recipients" ? (await ticketTalk(input.actor, ticket.id)).recipients.map((person) => person.id) : await readersOf(roomCapability(room, Boolean(ticket.is_report))));
  if (room === "recipients" && ticket.assignee_id) people.add(ticket.assignee_id);
  people.delete(input.actor.id);
  people.delete(ticket.requester_id);
  for (const userId of people) await safeNotify({ ...notice, userId });
}

function roomCapability(room: Exclude<TicketRoom, "recipients">, isReport: boolean): Capability {
  if (room === "with_legal") return "ticket.discuss.legal";
  return isReport ? "community.reports.read" : "ticket.discuss.ospo";
}

async function readersOf(capability: Capability): Promise<string[]> {
  return (await sql<{ user_id: string }>(`select distinct user_id from (${ADDRESSED}) where capability_id = $1`, [capability])).map((row) => row.user_id);
}
