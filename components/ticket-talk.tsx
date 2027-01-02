"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { SendResult, useSend } from "@/components/use-send";
import { useLocale, useMessages } from "@/components/locale";
import { formatDateTime } from "@/src/shared/format";
import { requestMessages } from "@/src/shared/request-messages";
import type { TicketRoom } from "@/src/shared/ticket-rooms";

type Message = { id: string; authorName: string; body: string; createdAt: string };
type Recipient = { id: string; name: string; message: string; forwardedBy: string; forwardedAt: string };
export type TalkAction = { action: "forward"; userId: string; message: string } | { action: "end_forwarding"; userId: string } | { action: "message"; room: TicketRoom; message: string };
type Run = (body: TalkAction) => Promise<boolean>;

export function TicketTalkPanels({ ticketId, rooms, recipients, people, run: demoRun }: { ticketId: string; rooms: { room: TicketRoom; messages: Message[] }[]; recipients: Recipient[]; people: { id: string; name: string }[] | null; run?: Run }) {
  const m = useMessages();
  const { send, result, pending } = useSend();
  const run: Run = demoRun ?? (async (body) => Boolean(await send(`/api/tickets/${ticketId}`, "POST", body, m.updatedOk)));
  return (
    <div className="stack" style={{ marginTop: 16 }}>
      {people ? <ForwardForm people={people.filter((person) => !recipients.some((item) => item.id === person.id))} pending={pending} run={run} /> : null}
      {rooms.map((item) => (
        <Room key={item.room} {...item} recipients={item.room === "recipients" ? recipients : []} canEnd={people !== null} pending={pending} run={run} />
      ))}
      <SendResult result={result} />
    </div>
  );
}

function ForwardForm({ people, pending, run }: { people: { id: string; name: string }[]; pending: boolean; run: Run }) {
  const t = requestMessages(useLocale());
  const [userId, setUserId] = useState("");
  const [message, setMessage] = useState("");
  return (
    <form
      className="card stack"
      onSubmit={async (event) => {
        event.preventDefault();
        if (await run({ action: "forward", userId, message })) {
          setUserId("");
          setMessage("");
        }
      }}
    >
      <h2>{t.forward}</h2>
      <p className="muted">{t.forwardNote}</p>
      <div className="field">
        <label htmlFor="forwardTo">{t.forwardTo}</label>
        <select id="forwardTo" required value={userId} onChange={(event) => setUserId(event.target.value)}>
          <option value="">{t.choosePerson}</option>
          {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="forwardMessage">{t.forwardMessage}</label>
        <textarea id="forwardMessage" maxLength={1000} value={message} onChange={(event) => setMessage(event.target.value)} />
      </div>
      <div className="form-actions">
        <button className="btn primary" type="submit" disabled={pending}>{t.forward}</button>
      </div>
    </form>
  );
}

function Room({ room, messages, recipients, canEnd, pending, run }: { room: TicketRoom; messages: Message[]; recipients: Recipient[]; canEnd: boolean; pending: boolean; run: Run }) {
  const t = requestMessages(useLocale());
  const [text, setText] = useState("");
  const [title, readers] = t.rooms[room];
  return (
    <section className="card stack" aria-labelledby={`room-${room}`}>
      <h2 id={`room-${room}`}>{title}</h2>
      <p className="muted">{readers}</p>
      {recipients.map((person) => (
        <div className="input-row" key={person.id}>
          <span>
            {t.forwardTo}: <strong>{person.name}</strong> <span className="muted">{t.addedBy(person.forwardedBy, formatDateTime(person.forwardedAt))}</span>
            {person.message ? <span className="pre-line"> {person.message}</span> : null}
          </span>
          {canEnd ? <button className="btn" type="button" disabled={pending} aria-label={`${t.endForward}: ${person.name}`} onClick={() => void run({ action: "end_forwarding", userId: person.id })}>{t.endForward}</button> : null}
        </div>
      ))}
      {messages.length === 0 ? <p className="muted">{t.noMessages}</p> : null}
      <ol className="history">
        {messages.map((item) => (
          <li key={item.id}>
            <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>
            <div>
              <strong>{item.authorName}</strong>
              <p className="pre-line wrap-anywhere">{item.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          if (await run({ action: "message", room, message: text })) setText("");
        }}
      >
        <div className="field">
          <label htmlFor={`write-${room}`}>{title}: {t.write}</label>
          <textarea id={`write-${room}`} required maxLength={4000} value={text} onChange={(event) => setText(event.target.value)} />
        </div>
        <div className="form-actions">
          <button className="btn" type="submit" disabled={pending || !text.trim()}>{t.write}</button>
        </div>
      </form>
    </section>
  );
}
