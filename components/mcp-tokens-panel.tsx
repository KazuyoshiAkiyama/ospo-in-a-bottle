"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useState, type ReactNode } from "react";
import { InfoTip } from "@/components/info-tip";
import { useLocale } from "@/components/locale";
import { AreaName } from "@/components/permission-list";
import { AREAS, type Capability } from "@/src/shared/capabilities";
import { MCP_AREAS, MCP_WRITE } from "@/src/shared/mcp-capabilities";
import { mcpMessages } from "@/src/shared/mcp-messages";
import { translateError } from "@/src/shared/messages";
import type { Locale } from "@/src/shared/locale";

export type McpTokenItem = {
  id: string;
  name: string;
  hint: string;
  capabilities: Capability[];
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  expired: boolean;
};

export type McpPanelApi = {
  create: (input: { name: string; capabilities: Capability[]; expiresInDays: number }) => Promise<{ token: string; record: McpTokenItem }>;
  revoke: (id: string) => Promise<McpTokenItem>;
};

const LEVELS = ["read", "write"] as const;

function areaOf(id: string): (typeof AREAS)[number] {
  return AREAS.find((area) => area.id === id)!;
}

function writes(token: McpTokenItem): boolean {
  return token.capabilities.some((id) => MCP_WRITE.includes(id));
}

function TokenAreas({ capabilities }: { capabilities: Capability[] }) {
  const locale = useLocale();
  const m = mcpMessages(locale);
  return MCP_AREAS.map((area) => {
    const levels = LEVELS.filter((level) => area[level].some((id) => capabilities.includes(id)));
    if (levels.length === 0) return null;
    return (
      <span key={area.id} className="scope-chip">
        {areaOf(area.id).label[locale]}: {levels.map((level) => (level === "read" ? m.mcpScopeRead : m.mcpScopeWrite)).join(", ")}
      </span>
    );
  });
}

function formatWhen(value: string | null, locale: Locale): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function Glyph({ kind }: { kind: "key" | "eye" | "pencil" | "copy" | "check" | "plug" | "clock" }) {
  const paths: Record<typeof kind, ReactNode> = {
    key: (
      <>
        <circle cx="8" cy="14" r="4" />
        <path d="m11 11 8-8m-2 2 2 2m-4 0 2 2" />
      </>
    ),
    eye: (
      <>
        <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" />
        <circle cx="12" cy="12" r="2.5" />
      </>
    ),
    pencil: <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />,
    copy: (
      <>
        <rect x="9" y="9" width="11" height="11" rx="2" />
        <path d="M5 15V6a2 2 0 0 1 2-2h9" />
      </>
    ),
    check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
    plug: <path d="M9 3v5m6-5v5M6 8h12v3a6 6 0 0 1-12 0V8zm6 9v4" />,
    clock: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5V12l3 2" />
      </>
    ),
  };
  return (
    <svg className="mcp-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[kind]}
    </svg>
  );
}

function CopyButton({ text, label, copiedLabel }: { text: string; label: string; copiedLabel: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn mcp-copy"
      aria-label={copied ? copiedLabel : label}
      title={copied ? copiedLabel : label}
      onClick={() => {
        void navigator.clipboard
          ?.writeText(text)
          .then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          })
          .catch(() => undefined);
      }}
    >
      <Glyph kind={copied ? "check" : "copy"} />
      <span>{copied ? copiedLabel : label}</span>
    </button>
  );
}

export function McpTokensPanel({
  initialTokens,
  baseUrl,
  areas,
  canRevoke,
  api,
  demo = false,
  demoToken,
}: {
  initialTokens: McpTokenItem[];
  baseUrl: string;
  /** What a new token can get. Empty: the person cannot create tokens. */
  areas: typeof MCP_AREAS;
  canRevoke: boolean;
  api: McpPanelApi;
  demo?: boolean;
  demoToken?: string;
}) {
  const locale = useLocale();
  const m = mcpMessages(locale);
  const [tokens, setTokens] = useState(initialTokens);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const reads = areas.filter((area) => area.read.length > 0).map((area) => `${area.id}:read`);
  const [chosen, setChosen] = useState<string[]>(reads);
  const [days, setDays] = useState(90);
  const [fresh, setFresh] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const endpoint = `${baseUrl.replace(/\/$/, "")}/api/mcp`;
  const placeholder = demo && demoToken ? demoToken : "YOUR_TOKEN";
  const configJson = JSON.stringify(
    {
      mcpServers: {
        "ospo-in-a-bottle": {
          url: endpoint,
          headers: { Authorization: `Bearer ${placeholder}` },
        },
      },
    },
    null,
    2,
  );
  const curl = `curl -s ${endpoint} \\\n  -H "Authorization: Bearer ${placeholder}" \\\n  -H "Content-Type: application/json" \\\n  -H "Accept: application/json, text/event-stream" \\\n  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"curl","version":"1"}}}'`;

  async function create() {
    setPending(true);
    setMessage("");
    try {
      const ids = areas.flatMap((area) => LEVELS.flatMap((level) => (chosen.includes(`${area.id}:${level}`) ? area[level] : [])));
      const capabilities = [...new Set<Capability>(ids.includes("cfp.write.own") ? [...ids, "events.read"] : ids)];
      const created = await api.create({ name, capabilities, expiresInDays: days });
      setTokens((list) => [created.record, ...list]);
      setFresh(created.token);
      setCreating(false);
      setName("");
      setChosen(reads);
    } catch (error) {
      setMessage(translateError(error instanceof Error && error.message ? error.message : m.mcpFailed, locale));
    } finally {
      setPending(false);
    }
  }

  async function revoke(id: string) {
    if (!window.confirm(m.mcpRevokeConfirm)) return;
    setMessage("");
    try {
      const updated = await api.revoke(id);
      setTokens((list) => list.map((item) => (item.id === id ? updated : item)));
      setFresh(null);
    } catch (error) {
      setMessage(translateError(error instanceof Error && error.message ? error.message : m.mcpFailed, locale));
    }
  }

  return (
    <section className="card mcp-panel" aria-labelledby="mcp-title">
      <div className="mcp-head">
        <h2 id="mcp-title">
          <span className="mcp-head-icon">
            <Glyph kind="plug" />
          </span>
          {m.mcpTitle}
          <InfoTip text={m.mcpTip} />
        </h2>
        {!creating && areas.length > 0 ? (
          <button type="button" className="btn primary" onClick={() => setCreating(true)}>
            ＋ {m.mcpCreate}
          </button>
        ) : null}
      </div>

      {demo ? (
        <p className="mcp-demo-note" role="note">
          <Glyph kind="eye" />
          <span>{m.mcpDemoNotice}</span>
        </p>
      ) : null}

      {fresh ? (
        <div className="mcp-fresh" role="status">
          <strong>{m.mcpOnceTitle}</strong>
          <p>{m.mcpOnceBody}</p>
          <div className="mcp-secret">
            <code>{fresh}</code>
            <CopyButton text={fresh} label={m.mcpCopy} copiedLabel={m.mcpCopied} />
          </div>
          <button type="button" className="btn" onClick={() => setFresh(null)}>
            {m.mcpDismiss}
          </button>
        </div>
      ) : null}

      {creating ? (
        <form
          className="mcp-form"
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          <div className="field">
            <label htmlFor="mcp-name">{m.mcpName}</label>
            <input id="mcp-name" value={name} maxLength={60} placeholder={m.mcpNamePlaceholder} onChange={(event) => setName(event.target.value)} required autoFocus />
          </div>
          <fieldset className="mcp-scopes">
            <legend>
              {m.mcpScope}
              <InfoTip text={m.mcpScopeTip} />
            </legend>
            {areas.map((area) => (
              <div key={area.id} className="mcp-area" role="group" aria-label={areaOf(area.id).label[locale]}>
                <AreaName area={areaOf(area.id)} />
                {LEVELS.filter((level) => area[level].length > 0).map((level) => {
                  const key = `${area.id}:${level}`;
                  const checked = chosen.includes(key);
                  return (
                    <label key={level} className="mcp-scope" data-level={level} data-checked={checked}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => setChosen((list) => (checked ? list.filter((item) => item !== key) : [...list, key]))}
                      />
                      <Glyph kind={level === "read" ? "eye" : "pencil"} />
                      <span>{level === "read" ? m.mcpScopeRead : m.mcpScopeWrite}</span>
                    </label>
                  );
                })}
              </div>
            ))}
          </fieldset>
          <div className="field">
            <span className="mcp-legend" id="mcp-expiry-label">
              {m.mcpExpiry}
            </span>
            <div className="mcp-segment" role="radiogroup" aria-labelledby="mcp-expiry-label">
              {[30, 90, 365].map((option) => (
                <button key={option} type="button" role="radio" aria-checked={days === option} onClick={() => setDays(option)}>
                  {m.mcpDays(option)}
                </button>
              ))}
            </div>
          </div>
          {message ? <p className="error">{message}</p> : null}
          <div className="mcp-actions">
            <button type="button" className="btn" onClick={() => setCreating(false)}>
              {m.mcpCancel}
            </button>
            <button type="submit" className="btn primary" disabled={pending || chosen.length === 0}>
              {m.mcpCreate}
            </button>
          </div>
        </form>
      ) : null}

      {!creating && message ? <p className="error">{message}</p> : null}

      {tokens.length === 0 ? (
        <p className="mcp-empty muted">
          <Glyph kind="key" />
          {m.mcpEmpty}
        </p>
      ) : (
        <ul className="mcp-list">
          {tokens.map((token) => {
            const state = token.revokedAt ? "revoked" : token.expired ? "expired" : "active";
            return (
              <li key={token.id} className="mcp-item" data-state={state}>
                <span className="mcp-item-icon" data-scope={writes(token) ? "write" : "read"}>
                  <Glyph kind={writes(token) ? "pencil" : "eye"} />
                </span>
                <div className="mcp-item-main">
                  <div className="mcp-item-title">
                    <strong>{token.name}</strong>
                    <span className={`mcp-state mcp-state-${state}`}>
                      {state === "active" ? m.mcpActive : state === "expired" ? m.mcpExpired : m.mcpRevoked}
                    </span>
                  </div>
                  <div className="mcp-item-meta">
                    <code>{token.hint}</code>
                  </div>
                  <div className="mcp-item-meta">
                    <TokenAreas capabilities={token.capabilities} />
                  </div>
                  <div className="mcp-item-meta">
                    <span>
                      <Glyph kind="clock" /> {m.mcpExpires}: {formatWhen(token.expiresAt, locale)}
                    </span>
                    <span>
                      {m.mcpLastUsed}: {token.lastUsedAt ? formatWhen(token.lastUsedAt, locale) : m.mcpNeverUsed}
                    </span>
                  </div>
                </div>
                {state === "active" && canRevoke ? (
                  <button type="button" className="btn danger mcp-revoke" onClick={() => void revoke(token.id)}>
                    {m.mcpRevoke}
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <details className="mcp-setup">
        <summary>
          {m.mcpSetup}
          <InfoTip text={m.mcpSetupTip} />
        </summary>
        <div className="mcp-setup-row">
          <span className="mcp-legend">{m.mcpEndpoint}</span>
          <div className="mcp-secret">
            <code>{endpoint}</code>
            <CopyButton text={endpoint} label={m.mcpCopy} copiedLabel={m.mcpCopied} />
          </div>
        </div>
        <div className="mcp-setup-grid">
          <div className="mcp-code">
            <div className="mcp-code-head">
              <span>mcp.json</span>
              <CopyButton text={configJson} label={m.mcpCopy} copiedLabel={m.mcpCopied} />
            </div>
            <pre>{configJson}</pre>
          </div>
          <div className="mcp-code">
            <div className="mcp-code-head">
              <span>curl</span>
              <CopyButton text={curl} label={m.mcpCopy} copiedLabel={m.mcpCopied} />
            </div>
            <pre>{curl}</pre>
          </div>
        </div>
      </details>
    </section>
  );
}
