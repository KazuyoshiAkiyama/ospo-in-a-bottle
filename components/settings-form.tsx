"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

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

export function SettingsForm({ initial }: { initial: Settings }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const response = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(value),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    setPending(false);
    if (!response.ok) {
      setMessage(body.error ?? "保存できませんでした");
      return;
    }
    setMessage("保存しました。デモモードはすぐに反映されます。経路の変更は新しい申請から反映されます。");
    router.refresh();
  }

  return (
    <form className="card stack" onSubmit={save}>
      <div className="field">
        <label htmlFor="retentionYears">保持年数</label>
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
        <label htmlFor="startMonth">年度の開始月</label>
        <select
          id="startMonth"
          value={value.fiscalYearStartMonth}
          onChange={(event) => setValue({ ...value, fiscalYearStartMonth: Number(event.target.value) })}
        >
          {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
            <option key={month} value={month}>
              {month}月
            </option>
          ))}
        </select>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={value.requireManagerApproval}
          onChange={(event) => setValue({ ...value, requireManagerApproval: event.target.checked })}
        />
        すべての申請で上長承認を必須にする
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={value.requireLegalForPublication}
          onChange={(event) => setValue({ ...value, requireLegalForPublication: event.target.checked })}
        />
        公開申請は法務審査を必須にする
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={value.contributionSimpleRoute}
          onChange={(event) => setValue({ ...value, contributionSimpleRoute: event.target.checked })}
        />
        貢献申請は OSPO の承認で完了する
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={value.demoMode}
          onChange={(event) => setValue({ ...value, demoMode: event.target.checked })}
        />
        デモモード（ロールを切り替えて一連の流れを進める）
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={value.education.requiredPublication}
          onChange={(event) => setValue({ ...value, education: { ...value.education, requiredPublication: event.target.checked } })}
        />
        公開申請に必須研修を求める
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={value.education.requiredContributionFirst}
          onChange={(event) => setValue({ ...value, education: { ...value.education, requiredContributionFirst: event.target.checked } })}
        />
        初めての貢献申請に必須研修を求める
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={value.education.requiredRenewal}
          onChange={(event) => setValue({ ...value, education: { ...value.education, requiredRenewal: event.target.checked } })}
        />
        再申請にも必須研修を求める
      </label>
      <div className="field">
        <label htmlFor="courseId">必須研修のコース</label>
        <input
          id="courseId"
          value={value.education.courseId}
          onChange={(event) => setValue({ ...value, education: { ...value.education, courseId: event.target.value } })}
        />
      </div>
      <div className="field">
        <label htmlFor="validityMonths">受講の有効月数</label>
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
        <label htmlFor="guideUrl">未受講の案内URL</label>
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
        条件を満たす貢献は届け出にする
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={value.prereview.qualificationManagerConsent}
          onChange={(event) => setValue({ ...value, prereview: { ...value.prereview, qualificationManagerConsent: event.target.checked } })}
        />
        資格の取得に上長の同意を求める
      </label>
      <div className="field">
        <label htmlFor="projectValidityMonths">プロジェクト審査の有効月数</label>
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
        <label htmlFor="qualificationValidityMonths">資格の有効月数</label>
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
        <label htmlFor="spotCheckRate">届け出の抜き取り割合</label>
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
      <label className="check">
        <input
          type="checkbox"
          checked={value.events.managerApproval}
          onChange={(event) => setValue({ ...value, events: { ...value.events, managerApproval: event.target.checked } })}
        />
        イベント申請は上長の承認が必要
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={value.events.legalDefault}
          onChange={(event) => setValue({ ...value, events: { ...value.events, legalDefault: event.target.checked } })}
        />
        イベント申請は最初から法務審査が必要
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={value.events.requireLegalForSponsorship}
          onChange={(event) => setValue({ ...value, events: { ...value.events, requireLegalForSponsorship: event.target.checked } })}
        />
        スポンサーと展示は法務審査が必要
      </label>
      {message ? <p className={message.startsWith("保存しました") ? "muted" : "error"}>{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        保存する
      </button>
    </form>
  );
}
