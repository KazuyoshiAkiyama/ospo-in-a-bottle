"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ModuleFlags } from "@/modules/manifests";
import { useLocale, useMessages } from "@/components/locale";
import { translateError } from "@/src/shared/messages";

type Settings = {
  retentionYears: number;
  fiscalYearStartMonth: number;
  requireManagerApproval: boolean;
  requireLegalForPublication: boolean;
  contributionSimpleRoute: boolean;
  demoMode: boolean;
  education: {
    requiredContributionFirst: boolean;
    requiredPublication: boolean;
    requiredRenewal: boolean;
    requiredQualification: boolean;
    courseId: string;
    validityMonths: number;
    guideUrl: string;
  };
  prereview: {
    projectValidityMonths: number;
    qualificationValidityMonths: number;
    qualificationManagerConsent: boolean;
    fastRouteEnabled: boolean;
    spotCheckRate: number;
  };
  events: {
    managerApproval: boolean;
    legalDefault: boolean;
    requireLegalForSponsorship: boolean;
  };
};

export function SettingsForm({ initial, modules }: { initial: Settings; modules: ModuleFlags }) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [value, setValue] = useState(initial);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    setSaved(false);
    const response = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(value),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    setPending(false);
    if (!response.ok) {
      setMessage(translateError(body.error ?? m.saveFailed, locale));
      return;
    }
    setSaved(true);
    setMessage(m.settingsSavedDetail);
    router.refresh();
  }

  return (
    <form className="card stack" onSubmit={save}>
      <div className="field">
        <label htmlFor="retentionYears">{m.retention}</label>
        <input
          id="retentionYears"
          type="number"
          min={1}
          max={30}
          value={value.retentionYears}
          onChange={(event) => setValue({ ...value, retentionYears: Number(event.target.value) })}
        />
      </div>
      <div className="field">
        <label htmlFor="startMonth">{m.fiscalStart}</label>
        <select
          id="startMonth"
          value={value.fiscalYearStartMonth}
          onChange={(event) => setValue({ ...value, fiscalYearStartMonth: Number(event.target.value) })}
        >
          {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
            <option key={month} value={month}>
              {m.monthN(month)}
            </option>
          ))}
        </select>
      </div>
      {modules.requests ? (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={value.requireManagerApproval}
              onChange={(event) => setValue({ ...value, requireManagerApproval: event.target.checked })}
            />
            {m.requireManagerAll}
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={value.requireLegalForPublication}
              onChange={(event) => setValue({ ...value, requireLegalForPublication: event.target.checked })}
            />
            {m.requireLegalPublication}
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={value.contributionSimpleRoute}
              onChange={(event) => setValue({ ...value, contributionSimpleRoute: event.target.checked })}
            />
            {m.contributionSimple}
          </label>
        </>
      ) : null}
      <label className="check">
        <input type="checkbox" checked={value.demoMode} onChange={(event) => setValue({ ...value, demoMode: event.target.checked })} />
        {m.demoModeHelp}
      </label>
      {modules.requests ? (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={value.education.requiredPublication}
              onChange={(event) => setValue({ ...value, education: { ...value.education, requiredPublication: event.target.checked } })}
            />
            {m.requireTrainingPublication}
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={value.education.requiredContributionFirst}
              onChange={(event) => setValue({ ...value, education: { ...value.education, requiredContributionFirst: event.target.checked } })}
            />
            {m.requireTrainingFirst}
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={value.education.requiredRenewal}
              onChange={(event) => setValue({ ...value, education: { ...value.education, requiredRenewal: event.target.checked } })}
            />
            {m.requireTrainingRenewal}
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={value.education.requiredQualification}
              onChange={(event) => setValue({ ...value, education: { ...value.education, requiredQualification: event.target.checked } })}
            />
            {m.requireTrainingQualification}
          </label>
          <div className="field">
            <label htmlFor="courseId">{m.courseId}</label>
            <input
              id="courseId"
              value={value.education.courseId}
              onChange={(event) => setValue({ ...value, education: { ...value.education, courseId: event.target.value } })}
            />
          </div>
          <div className="field">
            <label htmlFor="validityMonths">{m.validityMonths}</label>
            <input
              id="validityMonths"
              type="number"
              min={1}
              max={120}
              value={value.education.validityMonths}
              onChange={(event) => setValue({ ...value, education: { ...value.education, validityMonths: Number(event.target.value) } })}
            />
          </div>
          <div className="field">
            <label htmlFor="guideUrl">{m.guideUrl}</label>
            <input
              id="guideUrl"
              value={value.education.guideUrl}
              onChange={(event) => setValue({ ...value, education: { ...value.education, guideUrl: event.target.value } })}
            />
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={value.prereview.fastRouteEnabled}
              onChange={(event) => setValue({ ...value, prereview: { ...value.prereview, fastRouteEnabled: event.target.checked } })}
            />
            {m.fastRoute}
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={value.prereview.qualificationManagerConsent}
              onChange={(event) => setValue({ ...value, prereview: { ...value.prereview, qualificationManagerConsent: event.target.checked } })}
            />
            {m.qualificationConsent}
          </label>
          <div className="field">
            <label htmlFor="projectValidityMonths">{m.projectValidity}</label>
            <input
              id="projectValidityMonths"
              type="number"
              min={1}
              max={120}
              value={value.prereview.projectValidityMonths}
              onChange={(event) => setValue({ ...value, prereview: { ...value.prereview, projectValidityMonths: Number(event.target.value) } })}
            />
          </div>
          <div className="field">
            <label htmlFor="qualificationValidityMonths">{m.qualificationValidity}</label>
            <input
              id="qualificationValidityMonths"
              type="number"
              min={1}
              max={120}
              value={value.prereview.qualificationValidityMonths}
              onChange={(event) =>
                setValue({ ...value, prereview: { ...value.prereview, qualificationValidityMonths: Number(event.target.value) } })
              }
            />
          </div>
          <div className="field">
            <label htmlFor="spotCheckRate">{m.spotCheckRate}</label>
            <input
              id="spotCheckRate"
              type="number"
              min={0}
              max={1}
              step={0.1}
              value={value.prereview.spotCheckRate}
              onChange={(event) => setValue({ ...value, prereview: { ...value.prereview, spotCheckRate: Number(event.target.value) } })}
            />
          </div>
        </>
      ) : null}
      {modules.events ? (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={value.events.managerApproval}
              onChange={(event) => setValue({ ...value, events: { ...value.events, managerApproval: event.target.checked } })}
            />
            {m.eventManager}
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={value.events.legalDefault}
              onChange={(event) => setValue({ ...value, events: { ...value.events, legalDefault: event.target.checked } })}
            />
            {m.eventLegalDefault}
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={value.events.requireLegalForSponsorship}
              onChange={(event) => setValue({ ...value, events: { ...value.events, requireLegalForSponsorship: event.target.checked } })}
            />
            {m.eventLegalSponsor}
          </label>
        </>
      ) : null}
      {message ? <p className={saved ? "muted" : "error"}>{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        {m.saveAction}
      </button>
    </form>
  );
}
