"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon, platformIcon } from "@/components/icons";
import { InfoTip } from "@/components/info-tip";
import { useLocale, useMessages } from "@/components/locale";
import { ManagerField, initialManager, type ManagerChoice } from "@/components/manager-field";
import { translateError } from "@/src/shared/messages";

type Option = { id: string; label: string };
type AccountDraft = {
  platform: string;
  handle: string;
  profileUrl: string;
  companyEmailLinked: boolean;
  claDcoLinked: boolean;
};

async function post(url: string, body: unknown): Promise<{ ok: boolean; error?: string; id?: string }> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as { error?: string; id?: string };
  return { ok: response.ok, error: payload.error, id: payload.id };
}

function emptyAccount(platform: string): AccountDraft {
  return { platform, handle: "", profileUrl: "", companyEmailLinked: false, claDcoLinked: false };
}

export function AccountFields({
  platforms,
  accounts,
  onChange,
}: {
  platforms: Option[];
  accounts: AccountDraft[];
  onChange: (accounts: AccountDraft[]) => void;
}) {
  const m = useMessages();
  function update(index: number, patch: Partial<AccountDraft>) {
    onChange(accounts.map((item, current) => (current === index ? { ...item, ...patch } : item)));
  }
  return (
    <div className="stack">
      {accounts.map((account, index) => (
        <div className="card stack" key={`${account.platform}-${index}`}>
          <div className="field">
            <label htmlFor={`platform-${index}`}>{m.platform}</label>
            <select id={`platform-${index}`} value={account.platform} onChange={(event) => update(index, { platform: event.target.value })}>
              {platforms.map((platform) => (
                <option key={platform.id} value={platform.id}>
                  {platform.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`handle-${index}`}>{m.accountHandle}</label>
            <input id={`handle-${index}`} value={account.handle} placeholder="@misaki-tanaka-dev" onChange={(event) => update(index, { handle: event.target.value })} />
          </div>
          <div className="field">
            <label htmlFor={`url-${index}`}>{m.profileUrl}</label>
            <input id={`url-${index}`} value={account.profileUrl} placeholder="https://" onChange={(event) => update(index, { profileUrl: event.target.value })} />
          </div>
          <label className="check">
            <input type="checkbox" checked={account.companyEmailLinked} onChange={(event) => update(index, { companyEmailLinked: event.target.checked })} />
            {m.companyEmail}
            <InfoTip text={m.tipCompanyEmail} />
          </label>
          <label className="check">
            <input type="checkbox" checked={account.claDcoLinked} onChange={(event) => update(index, { claDcoLinked: event.target.checked })} />
            {m.claDco}
            <InfoTip text={m.tipCla} />
          </label>
          <button className="btn" type="button" onClick={() => onChange(accounts.filter((_, current) => current !== index))}>
            {m.removeAccount}
          </button>
        </div>
      ))}
      <button className="btn" type="button" onClick={() => onChange([...accounts, emptyAccount(platforms[0]?.id ?? "github")])}>
        <Icon name="ask" />
        {m.addAccount}
      </button>
    </div>
  );
}

export function QualificationApplyForm({
  platforms,
  scopes,
  managers,
  managerId,
}: {
  platforms: Option[];
  scopes: Option[];
  managers?: ManagerChoice[];
  managerId: string | null;
}) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [note, setNote] = useState("");
  const [manager, setManager] = useState(() => initialManager(managers ?? [], managerId));
  const [selected, setSelected] = useState<string[]>(scopes[0] ? [scopes[0].id] : []);
  const [accounts, setAccounts] = useState<AccountDraft[]>([emptyAccount(platforms[0]?.id ?? "github")]);
  const [accountUsageConfirmed, setAccountUsageConfirmed] = useState(false);
  const [conflictOfInterest, setConflictOfInterest] = useState(false);
  const [claSigningAuthority, setClaSigningAuthority] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const result = await post("/api/qualifications", {
      note,
      scopes: selected,
      accounts,
      accountUsageConfirmed,
      conflictOfInterest,
      claSigningAuthority,
      managerId: managers ? manager : undefined,
    });
    setPending(false);
    if (!result.ok || !result.id) {
      setMessage(translateError(result.error ?? m.applyFailed, locale));
      return;
    }
    router.push(`/qualifications/${result.id}`);
    router.refresh();
  }

  return (
    <form className="card stack" onSubmit={save}>
      <div className="heading-row">
        <h2>{m.applyQualification}</h2>
        <InfoTip text={m.tipScope} />
      </div>
      {managers ? <ManagerField managers={managers} value={manager} disabled={pending} onChange={setManager} /> : null}
      <fieldset className="stack">
        <legend className="heading-row">
          {m.scopes}
          <InfoTip text={m.tipScope} />
        </legend>
        {scopes.map((scope) => (
          <label className="check" key={scope.id}>
            <input
              type="checkbox"
              checked={selected.includes(scope.id)}
              onChange={(event) =>
                setSelected(event.target.checked ? [...selected, scope.id] : selected.filter((id) => id !== scope.id))
              }
            />
            {scope.label}
          </label>
        ))}
      </fieldset>
      <AccountFields platforms={platforms} accounts={accounts} onChange={setAccounts} />
      <label className="check">
        <input type="checkbox" checked={accountUsageConfirmed} onChange={(event) => setAccountUsageConfirmed(event.target.checked)} />
        {m.accountWork}
      </label>
      <label className="check">
        <input type="checkbox" checked={conflictOfInterest} onChange={(event) => setConflictOfInterest(event.target.checked)} />
        {m.hasConflict}
      </label>
      <label className="check">
        <input type="checkbox" checked={claSigningAuthority} onChange={(event) => setClaSigningAuthority(event.target.checked)} />
        {m.canSignCla}
        <InfoTip text={m.tipCla} />
      </label>
      <div className="field">
        <label htmlFor="qualificationNote">{m.note}</label>
        <textarea id="qualificationNote" value={note} onChange={(event) => setNote(event.target.value)} />
      </div>
      {message ? <p className="error">{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        {m.apply}
      </button>
    </form>
  );
}

export function QualificationEditForm({
  qualificationId,
  lockVersion,
  platforms,
  scopes,
  initialScopes,
  initialAccounts,
  initialNotes,
  canEditNotes,
  managers,
  managerId,
}: {
  qualificationId: string;
  lockVersion: number;
  platforms: Option[];
  scopes: Option[];
  initialScopes: string[];
  initialAccounts: AccountDraft[];
  initialNotes: string;
  canEditNotes: boolean;
  managers?: ManagerChoice[];
  managerId: string | null;
}) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [selected, setSelected] = useState(initialScopes);
  const [manager, setManager] = useState(() => initialManager(managers ?? [], managerId));
  const [accounts, setAccounts] = useState(initialAccounts.length > 0 ? initialAccounts : [emptyAccount(platforms[0]?.id ?? "github")]);
  const [reviewNotes, setReviewNotes] = useState(initialNotes);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    const result = await post(`/api/qualifications/${qualificationId}`, {
      action: "update",
      lockVersion,
      scopes: selected,
      accounts,
      reviewNotes,
      managerId: managers ? manager : undefined,
    });
    setPending(false);
    setMessage(result.ok ? m.updatedOk : translateError(result.error ?? m.updateFailed, locale));
    if (result.ok) router.refresh();
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h2>{m.edit}</h2>
      {managers ? <ManagerField managers={managers} value={manager} disabled={pending} onChange={setManager} /> : null}
      {scopes.map((scope) => (
        <label className="check" key={scope.id}>
          <input
            type="checkbox"
            checked={selected.includes(scope.id)}
            onChange={(event) => setSelected(event.target.checked ? [...selected, scope.id] : selected.filter((id) => id !== scope.id))}
          />
          {scope.label}
        </label>
      ))}
      <AccountFields platforms={platforms} accounts={accounts} onChange={setAccounts} />
      {canEditNotes ? (
        <div className="field">
          <label htmlFor="reviewNotes">{m.reviewNotes}</label>
          <textarea id="reviewNotes" value={reviewNotes} onChange={(event) => setReviewNotes(event.target.value)} />
        </div>
      ) : null}
      {message ? <p className="muted">{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        {m.save}
      </button>
    </form>
  );
}

export function PlatformMark({ platform, label }: { platform: string; label: string }) {
  return (
    <span className="account-row">
      <Icon name={platformIcon(platform)} />
      <span>{label}</span>
    </span>
  );
}
