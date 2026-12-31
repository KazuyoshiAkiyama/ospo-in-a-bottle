// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { loadQualificationCatalog } from "./config";
import { sql, withTransaction, type Queryable } from "./db";
import { AppError } from "./errors";
import { managerToStore } from "./managers";
import { getSettings } from "./settings";
import { tokyoToday } from "./training";
import type { Actor } from "./types";
import { safeHttpUrl } from "../shared/safe-url";
import { can } from "./authorize";

export type AccountInput = {
  platform?: string;
  handle?: string;
  profileUrl?: string;
  companyEmailLinked?: boolean;
  claDcoLinked?: boolean;
};

export type QualificationAccount = {
  id: string;
  platform: string;
  handle: string;
  profileUrl: string;
  companyEmailLinked: boolean;
  claDcoLinked: boolean;
};

export type TrainingSnapshot = { state: "satisfied" | "expired" | "missing"; expiresOn: string | null };

const HANDLE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,78}$/;

function scopesOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string" && value.startsWith("[")) {
    try {
      const parsed = JSON.parse(value) as unknown;
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  if (typeof value === "string" && value.startsWith("{")) {
    return value
      .slice(1, -1)
      .split(",")
      .map((item) => item.replace(/^"|"$/g, "").trim())
      .filter(Boolean);
  }
  return [];
}

export function normalizeScopes(input: unknown): string[] {
  const allowed = new Set(loadQualificationCatalog().scopes.map((item) => item.id));
  const scopes = Array.isArray(input) ? input.map(String) : [];
  const unique = [...new Set(scopes)];
  if (unique.some((id) => !allowed.has(id))) throw new AppError("資格の範囲が不正です", 400, "validation");
  return unique;
}

export function normalizeAccounts(input: unknown): Omit<QualificationAccount, "id">[] {
  if (input == null) return [];
  if (!Array.isArray(input)) throw new AppError("外部アカウントの形式が不正です", 400, "validation");
  const platforms = new Map(loadQualificationCatalog().platforms.map((item) => [item.id, item]));
  const accounts = input.map((raw) => {
    const row = (raw ?? {}) as AccountInput;
    const platform = String(row.platform ?? "").trim();
    const handle = String(row.handle ?? "").trim().replace(/^@/, "");
    const spec = platforms.get(platform);
    if (!spec) throw new AppError("外部アカウントの種類が不正です", 400, "validation");
    if (!HANDLE.test(handle)) throw new AppError("アカウント名を入力してください", 400, "validation");
    let profileUrl = String(row.profileUrl ?? "").trim();
    if (!profileUrl && spec.profileUrl) profileUrl = spec.profileUrl.replace("{handle}", encodeURIComponent(handle));
    if (profileUrl && (!safeHttpUrl(profileUrl) || !profileUrl.startsWith("https://"))) {
      throw new AppError("プロフィールURLは https:// で始めてください", 400, "validation");
    }
    if (profileUrl.length > 300) throw new AppError("プロフィールURLが長すぎます", 400, "validation");
    return {
      platform,
      handle,
      profileUrl,
      companyEmailLinked: row.companyEmailLinked === true,
      claDcoLinked: row.claDcoLinked === true,
    };
  });
  if (accounts.length > 12) throw new AppError("外部アカウントは12件までです", 400, "validation");
  return accounts;
}

export async function replaceAccounts(tx: Queryable, qualificationId: string, accounts: Omit<QualificationAccount, "id">[]): Promise<void> {
  await tx.query("delete from qualification_accounts where qualification_id = $1", [qualificationId]);
  for (const account of accounts) {
    await tx.query(
      `insert into qualification_accounts (id, qualification_id, platform, handle, profile_url, company_email_linked, cla_dco_linked)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [randomUUID(), qualificationId, account.platform, account.handle, account.profileUrl, account.companyEmailLinked, account.claDcoLinked],
    );
  }
}

export async function accountsFor(ids: string[]): Promise<Map<string, QualificationAccount[]>> {
  const map = new Map<string, QualificationAccount[]>();
  if (ids.length === 0) return map;
  const rows = await sql<{
    id: string;
    qualification_id: string;
    platform: string;
    handle: string;
    profile_url: string;
    company_email_linked: boolean;
    cla_dco_linked: boolean;
  }>(
    `select id, qualification_id, platform, handle, profile_url, company_email_linked, cla_dco_linked
     from qualification_accounts
     where qualification_id = any($1::uuid[])
     order by platform, handle`,
    [ids],
  );
  for (const row of rows) {
    const list = map.get(row.qualification_id) ?? [];
    list.push({
      id: row.id,
      platform: row.platform,
      handle: row.handle,
      profileUrl: row.profile_url,
      companyEmailLinked: Boolean(row.company_email_linked),
      claDcoLinked: Boolean(row.cla_dco_linked),
    });
    map.set(row.qualification_id, list);
  }
  return map;
}

export async function trainingFor(userIds: string[]): Promise<Map<string, TrainingSnapshot>> {
  const map = new Map<string, TrainingSnapshot>();
  if (userIds.length === 0) return map;
  const settings = await getSettings();
  const today = tokyoToday();
  const rows = await sql<{ user_id: string; expires_on: string }>(
    `select t.user_id, t.expires_on
     from training_records t
     where t.course_id = $1
       and t.user_id in (select value from json_each($2))
       and t.expires_on = (
         select max(t2.expires_on) from training_records t2
         where t2.user_id = t.user_id and t2.course_id = t.course_id
       )`,
    [settings.education.courseId, userIds],
  );
  for (const id of userIds) map.set(id, { state: "missing", expiresOn: null });
  for (const row of rows) {
    const expiresOn = String(row.expires_on).slice(0, 10);
    map.set(row.user_id, { state: expiresOn >= today ? "satisfied" : "expired", expiresOn });
  }
  return map;
}

export function readScopes(value: unknown): string[] {
  return scopesOf(value);
}

/** Outside demo mode a reviewer is an ordinary applicant on their own qualification. */
export function reviewsQualification(actor: Actor, developerId: string, demoMode: boolean): boolean {
  return can(actor, "qualification.review.ospo") && (demoMode || actor.id !== developerId);
}

export async function updateQualificationProfile(input: {
  actor: Actor;
  qualificationId: string;
  scopes?: unknown;
  accounts?: unknown;
  reviewNotes?: string;
  managerId?: string | null;
  lockVersion: number;
}): Promise<{ lockVersion: number }> {
  const scopes = normalizeScopes(input.scopes ?? []);
  const accounts = normalizeAccounts(input.accounts ?? []);
  if (scopes.length === 0) throw new AppError("資格の範囲を1つ以上選んでください", 400, "validation");
  if (accounts.length === 0) throw new AppError("外部アカウントを1件以上入力してください", 400, "validation");
  const settings = await getSettings();
  return withTransaction(async (tx) => {
    const rows = await tx.query<{ developer_id: string; manager_id: string; status: string; lock_version: number }>(
      "select developer_id, manager_id, status, lock_version from qualifications where id = $1 for update",
      [input.qualificationId],
    );
    const row = rows[0];
    if (!row) throw new AppError("資格が見つかりません", 404, "not_found");
    const staff = reviewsQualification(input.actor, row.developer_id, settings.demoMode);
    const owner = input.actor.id === row.developer_id && (row.status === "draft" || row.status === "returned");
    if (!staff && !owner) throw new AppError("この資格は編集できません", 403, "forbidden");
    if (Number(row.lock_version) !== input.lockVersion) {
      throw new AppError("この資格はすでに更新されています。最新の内容を確認してください", 409, "conflict");
    }
    const managerId = await managerToStore(
      tx,
      { id: row.developer_id, managerId: row.manager_id },
      owner ? input.managerId : undefined,
      "qualification.review.manager",
    );
    const reviewNotes = staff ? String(input.reviewNotes ?? "").trim().slice(0, 4000) : null;
    const updated = await tx.query<{ lock_version: number }>(
      `update qualifications set
         scopes = $2::text[],
         manager_id = $5,
         review_notes = case when $3::text is null then review_notes else $3 end,
         lock_version = lock_version + 1,
         updated_at = now()
       where id = $1 and lock_version = $4
       returning lock_version`,
      [input.qualificationId, scopes, reviewNotes, row.lock_version, managerId],
    );
    if (!updated[0]) throw new AppError("この資格はすでに更新されています。最新の内容を確認してください", 409, "conflict");
    await replaceAccounts(tx, input.qualificationId, accounts);
    return { lockVersion: Number(updated[0].lock_version) };
  });
}

const DEMO_PROFILES = [
  {
    developerId: "11111111-1111-4111-8111-111111111111",
    qualificationId: "66666666-6666-4666-8666-666666666663",
    managerId: "22222222-2222-4222-8222-222222222222",
    scopes: ["business_contribution", "cla_dco"],
    note: "業務として、担当するOSSへの貢献と公開を行う。",
    reviewNotes: "必須研修の受講と、GitHubおよびHugging Faceの業務アカウントを確認して付与。",
    grantedBy: "33333333-3333-4333-8333-333333333333",
    accounts: [
      ["github", "misaki-tanaka-dev", "https://github.com/misaki-tanaka-dev"],
      ["huggingface", "misaki-tanaka", "https://huggingface.co/misaki-tanaka"],
    ],
  },
  {
    developerId: "22222222-2222-4222-8222-222222222222",
    qualificationId: "66666666-6666-4666-8666-666666666661",
    managerId: "55555555-5555-4555-8555-555555555555",
    scopes: ["repository_maintainer", "cla_dco"],
    note: "開発部のメンテナーとして、担当リポジトリへの業務貢献を行う。",
    reviewNotes: "担当リポジトリのメンテナー権限を確認済み。CLA署名の対象。",
    grantedBy: "33333333-3333-4333-8333-333333333333",
    accounts: [
      ["github", "sho-suzuki-dev", "https://github.com/sho-suzuki-dev"],
      ["huggingface", "sho-suzuki", "https://huggingface.co/sho-suzuki"],
    ],
  },
  {
    developerId: "33333333-3333-4333-8333-333333333333",
    qualificationId: "66666666-6666-4666-8666-666666666662",
    managerId: "55555555-5555-4555-8555-555555555555",
    scopes: ["ai_publishing", "business_contribution"],
    note: "OSPOとして、モデルとデータセットの公開手順を確認する。",
    reviewNotes: "Hugging Face上の公開アカウントと、業務利用の範囲を確認済み。",
    grantedBy: "55555555-5555-4555-8555-555555555555",
    accounts: [
      ["github", "ren-sato-ospo", "https://github.com/ren-sato-ospo"],
      ["huggingface", "ren-sato", "https://huggingface.co/ren-sato"],
    ],
  },
];

export async function ensureDemoQualificationProfiles(): Promise<void> {
  for (const profile of DEMO_PROFILES) {
    const users = await sql<{ id: string }>("select id from users where id = $1", [profile.developerId]);
    if (!users[0]) continue;
    const manager = await sql<{ id: string }>("select id from users where id = $1", [profile.managerId]);
    const approver = await sql<{ id: string }>("select id from users where id = $1", [profile.grantedBy]);
    if (!manager[0] || !approver[0]) continue;
    let qualificationId = profile.qualificationId;
    const existing = await sql<{ id: string; scopes: unknown }>(
      "select id, scopes from qualifications where developer_id = $1 order by created_at desc limit 1",
      [profile.developerId],
    );
    if (!existing[0] && qualificationId) {
      await sql(
        `insert into qualifications (
           id, developer_id, status, manager_id, note, conflict_of_interest, cla_signing_authority,
           account_usage_confirmed, granted_at, expires_at, scopes, review_notes, granted_by
         ) values ($1, $2, 'qualified', $3, $4, false, true, true, now(), now() + interval '12 months', $5::text[], $6, $7)
         on conflict (id) do nothing`,
        [qualificationId, profile.developerId, profile.managerId, profile.note, profile.scopes, profile.reviewNotes, profile.grantedBy],
      );
    }
    const current = existing[0] ?? (await sql<{ id: string; scopes: unknown }>("select id, scopes from qualifications where id = $1", [qualificationId]))[0];
    if (!current) continue;
    qualificationId = current.id;
    if (readScopes(current.scopes).length === 0) {
      await sql(
        `update qualifications
         set scopes = $2::text[],
             review_notes = case when review_notes = '' then $3 else review_notes end,
             granted_by = coalesce(granted_by, $4),
             note = case when note = '' or note = 'デモの資格' then $5 else note end
         where id = $1`,
        [qualificationId, profile.scopes, profile.reviewNotes, profile.grantedBy, profile.note],
      );
    }
    for (const [platform, handle, profileUrl] of profile.accounts) {
      await sql(
        `insert into qualification_accounts (id, qualification_id, platform, handle, profile_url, company_email_linked, cla_dco_linked)
         select $1, $2, $3, $4, $5, true, true
         where not exists (
           select 1 from qualification_accounts where qualification_id = $2 and platform = $3 and handle = $4
         )`,
        [randomUUID(), qualificationId, platform, handle, profileUrl],
      );
    }
  }
}
