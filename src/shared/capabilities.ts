// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
export const CAPABILITIES = [
  { id: "application.read.own", area: "application", label: { ja: "自分の申請を見る", en: "View own requests" } },
  { id: "application.create", area: "application", label: { ja: "申請を作成する", en: "Create requests" } },
  { id: "application.submit", area: "application", label: { ja: "自分の申請を提出する", en: "Submit own requests" } },
  { id: "application.report", area: "application", label: { ja: "自分の申請の完了を報告する", en: "Report completion of own requests" } },
  { id: "application.create.on_behalf", area: "application", label: { ja: "他の利用者に代わって申請を作成する", en: "Create requests on behalf of others" } },
  { id: "application.read.team", area: "application", label: { ja: "担当する申請を見る", en: "View requests assigned to them as manager" } },
  { id: "application.read.all", area: "application", label: { ja: "すべての申請を見る", en: "View all requests" } },
  { id: "application.transition.on_behalf", area: "application", label: { ja: "他の利用者に代わって提出と完了の報告をする", en: "Submit and report on behalf of others" } },
  { id: "application.approve.manager", area: "approval", label: { ja: "担当する申請を上長として判断する", en: "Decide assigned requests at the manager stage" } },
  { id: "application.approve.manager.any", area: "approval", label: { ja: "担当外の申請も上長の段階で判断する", en: "Decide any request at the manager stage" } },
  { id: "application.approve.ospo", area: "approval", label: { ja: "OSPO の段階で判断する", en: "Decide at the OSPO stage" } },
  { id: "application.approve.legal", area: "approval", label: { ja: "法務の段階で判断する", en: "Decide at the legal stage" } },
  { id: "training.read.own", area: "training", label: { ja: "自分の研修を見る", en: "View own training" } },
  { id: "training.manage", area: "training", label: { ja: "研修の名簿と記録を管理する", en: "Manage the training roster and records" } },
  { id: "project.read", area: "project", label: { ja: "プロジェクトを見る", en: "View projects" } },
  { id: "project.create", area: "project", label: { ja: "プロジェクトの登録を申請する", en: "Request project registration" } },
  { id: "project.manage", area: "project", label: { ja: "プロジェクトを審査し管理する", en: "Review and manage projects" } },
  { id: "note.create", area: "project", label: { ja: "貢献を届け出る", en: "Submit contribution notes" } },
  { id: "note.manage", area: "project", label: { ja: "すべての届け出を見て処理する", en: "View and process all contribution notes" } },
  { id: "qualification.apply", area: "qualification", label: { ja: "資格を申請する", en: "Apply for a qualification" } },
  { id: "qualification.review.manager", area: "qualification", label: { ja: "担当する資格の申請に同意する", en: "Consent to assigned qualification requests" } },
  { id: "qualification.review.manager.any", area: "qualification", label: { ja: "担当外の資格の申請にも同意する", en: "Consent to any qualification request" } },
  { id: "qualification.review.ospo", area: "qualification", label: { ja: "資格を審査して付与する", en: "Review and grant qualifications" } },
  { id: "ticket.create", area: "ticket", label: { ja: "問い合わせを作成する", en: "Create inquiries" } },
  { id: "ticket.read.own", area: "ticket", label: { ja: "自分の問い合わせを見る", en: "View own inquiries" } },
  { id: "ticket.read.all", area: "ticket", label: { ja: "すべての問い合わせを見る", en: "View all inquiries" } },
  { id: "ticket.manage", area: "ticket", label: { ja: "すべての問い合わせに対応する", en: "Handle all inquiries" } },
  { id: "events.read", area: "events", label: { ja: "イベントを見る", en: "View events" } },
  { id: "events.recommend", area: "events", label: { ja: "イベントの登録を申請する", en: "Request event registration" } },
  { id: "events.apply", area: "events", label: { ja: "イベントの参加・登壇・協賛を申請する", en: "Request attendance, talks, and sponsorship" } },
  { id: "events.manage", area: "events", label: { ja: "イベントを公開し管理する", en: "Publish and manage events" } },
  { id: "events.organizer.read", area: "events", label: { ja: "公開前と終了後を含むすべてのイベントと、参加者と申請の一覧を見る", en: "View all events, including unpublished and archived ones, with their attendees and requests" } },
  { id: "cfp.write.own", area: "cfp", label: { ja: "自分の CFP の下書きを書き、共有する", en: "Write and share own CFP drafts" } },
  { id: "cfp.comment", area: "cfp", label: { ja: "共有された CFP の下書きを見てコメントする", en: "View and comment on CFP drafts shared with them" } },
  { id: "cfp.review", area: "cfp", label: { ja: "すべての CFP の下書きを見てコメントする", en: "View and comment on all CFP drafts" } },
  { id: "community.read", area: "community", label: { ja: "コミュニティの投稿を見る", en: "View community posts" } },
  { id: "community.post", area: "community", label: { ja: "コミュニティに投稿・返信し、自分の投稿を直す", en: "Post, reply, and edit own posts in the community" } },
  { id: "community.react", area: "community", label: { ja: "コミュニティの投稿にリアクションを付ける", en: "React to community posts" } },
  { id: "community.report", area: "community", label: { ja: "コミュニティの投稿を報告する", en: "Report community posts" } },
  { id: "community.moderate", area: "community", label: { ja: "コミュニティの投稿を固定・非表示・ロック・削除する", en: "Pin, hide, lock, and delete community posts" } },
  { id: "community.reports.read", area: "community", label: { ja: "コミュニティの報告を見る", en: "View community reports" } },
  { id: "blog.read", area: "blog", label: { ja: "公開されたブログの記事を読む", en: "Read published blog posts" } },
  { id: "blog.write", area: "blog", label: { ja: "自分のブログの記事を書き、公開を依頼する", en: "Write own blog posts and ask for publication" } },
  { id: "blog.edit.any", area: "blog", label: { ja: "他の利用者のブログの記事も編集する", en: "Edit blog posts by others" } },
  { id: "blog.publish", area: "blog", label: { ja: "ブログの記事の公開・差し戻し・公開の取り消しをする", en: "Publish, return, and unpublish blog posts" } },
  { id: "blog.mail.send", area: "blog", label: { ja: "ブログの記事をメールで配信する", en: "Send blog posts by email" } },
  { id: "blog.subscribe", area: "blog", label: { ja: "ブログのメール配信を受け取る", en: "Subscribe to blog email" } },
  { id: "library.read", area: "library", label: { ja: "公開された読み物を読む", en: "Read published library articles" } },
  { id: "library.write", area: "library", label: { ja: "自分の読み物を書き、公開を依頼する", en: "Write own library articles and ask for publication" } },
  { id: "library.edit.any", area: "library", label: { ja: "他の利用者の読み物も編集する", en: "Edit library articles by others" } },
  { id: "library.publish", area: "library", label: { ja: "読み物の公開・差し戻し・公開の取り消しをする", en: "Publish, return, and unpublish library articles" } },
  { id: "mcp.token.create", area: "mcp", label: { ja: "MCP のトークンを作成して使う", en: "Create and use MCP tokens" } },
  { id: "mcp.token.revoke.own", area: "mcp", label: { ja: "自分の MCP のトークンを取り消す", en: "Revoke own MCP tokens" } },
  { id: "amounts.read", area: "amounts", label: { ja: "金額を見る", en: "View amounts" } },
  { id: "amounts.manage", area: "amounts", label: { ja: "金額を登録し取り込む", en: "Enter and import amounts" } },
  { id: "insight.manage", area: "insight", label: { ja: "プロジェクトの指標を更新し警告を見る", en: "Refresh project metrics and view alerts" } },
  { id: "export.run", area: "export", label: { ja: "すべての申請を書き出す", en: "Export all requests" } },
  { id: "settings.manage", area: "administration", label: { ja: "設定を変更する", en: "Change settings" } },
  { id: "users.manage", area: "administration", label: { ja: "アカウントを管理する", en: "Manage accounts" } },
  { id: "users.roles.assign", area: "administration", label: { ja: "ロールと個別の権限を付与する", en: "Assign roles and individual permissions" } },
  { id: "roles.manage", area: "administration", label: { ja: "ロールの内容を編集する", en: "Edit role definitions" } },
  { id: "archive.manage", area: "administration", label: { ja: "年度の写しを作成し開く", en: "Create and open fiscal-year archives" } },
  { id: "demo.impersonate", area: "demo", label: { ja: "デモの利用者に切り替える", en: "Switch to demo users" } },
] as const;

export type Area = (typeof CAPABILITIES)[number]["area"];

export const AREAS: { id: Area; label: { ja: string; en: string } }[] = [
  { id: "application", label: { ja: "申請", en: "Requests" } },
  { id: "approval", label: { ja: "承認", en: "Approvals" } },
  { id: "training", label: { ja: "研修", en: "Training" } },
  { id: "project", label: { ja: "プロジェクト", en: "Projects" } },
  { id: "qualification", label: { ja: "資格", en: "Qualifications" } },
  { id: "ticket", label: { ja: "問い合わせ", en: "Inquiries" } },
  { id: "events", label: { ja: "イベント", en: "Events" } },
  { id: "cfp", label: { ja: "CFP", en: "CFP" } },
  { id: "community", label: { ja: "コミュニティ", en: "Community" } },
  { id: "blog", label: { ja: "ブログ", en: "Blog" } },
  { id: "library", label: { ja: "読み物", en: "Library" } },
  { id: "mcp", label: { ja: "MCP", en: "MCP" } },
  { id: "amounts", label: { ja: "金額", en: "Amounts" } },
  { id: "insight", label: { ja: "指標", en: "Metrics" } },
  { id: "export", label: { ja: "書き出し", en: "Export" } },
  { id: "administration", label: { ja: "管理", en: "Administration" } },
  { id: "demo", label: { ja: "デモ", en: "Demo" } },
];

export type Capability = (typeof CAPABILITIES)[number]["id"];

const IDS: ReadonlySet<string> = new Set(CAPABILITIES.map((item) => item.id));

export function isCapability(value: unknown): value is Capability {
  return typeof value === "string" && IDS.has(value);
}

export const BUILTIN_ROLES = ["developer", "manager", "ospo", "legal", "admin"] as const;
export type BuiltinRole = (typeof BUILTIN_ROLES)[number];

export type RoleContent = { label: { ja: string; en: string }; capabilities: Capability[] };

export type RoleDefaults = {
  baseline: Capability[];
  roles: ({ id: string } & RoleContent)[];
};

export function defaultCapabilities(defaults: RoleDefaults, roles: readonly string[]): Set<Capability> {
  return new Set([
    ...defaults.baseline,
    ...defaults.roles.filter((role) => roles.includes(role.id)).flatMap((role) => role.capabilities),
  ]);
}

/** An individual permission. It lasts through the end of the day in Japan, or without an end. */
export type Grant = { capability: Capability; expiresOn: string | null };

export type HeldPermission = {
  capability: Capability;
  baseline: boolean;
  roles: RoleContent["label"][];
  grant: Grant | null;
};

export function permissionOrigins(baseline: readonly Capability[], roles: readonly RoleContent[], grants: readonly Grant[]): HeldPermission[] {
  return CAPABILITIES.map(({ id }) => ({
    capability: id,
    baseline: baseline.includes(id),
    roles: roles.filter((role) => role.capabilities.includes(id)).map((role) => role.label),
    grant: grants.find((grant) => grant.capability === id) ?? null,
  })).filter((item) => item.baseline || item.roles.length > 0 || item.grant);
}
