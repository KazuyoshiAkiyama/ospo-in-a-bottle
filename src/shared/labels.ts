// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
export const ROLE_LABEL: Record<string, string> = {
  developer: "申請者",
  manager: "上長",
  ospo: "OSPO",
  legal: "法務",
  admin: "管理者",
};

export const STATUS_LABEL: Record<string, string> = {
  draft: "下書き",
  returned: "差戻し",
  manager_review: "上長確認中",
  ospo_review: "OSPO審査中",
  legal_review: "法務審査中",
  approved: "承認済み",
  completed: "完了",
  rejected: "却下",
};

export const TYPE_LABEL: Record<string, string> = {
  contribution: "貢献申請",
  publication: "公開申請",
  project_registration: "参加プロジェクトの登録",
  blanket_contribution: "包括申請",
  community_membership: "会員としての入会",
  event_attendance: "参加申請",
  event_talk: "登壇申請",
  sponsorship: "スポンサー・展示",
};

export const ACTION_LABEL: Record<string, string> = {
  create: "下書きを作成",
  save: "内容を保存",
  submit: "申請",
  approve: "承認",
  send_back: "差戻し",
  reject: "却下",
  to_legal: "法務へ回す",
  report: "事後報告",
  import: "CSV取込",
  manual_amount: "金額の手入力",
  settings: "設定変更",
  file_add: "資料を追加",
  file_remove: "資料を外す",
};

export const CATEGORY_LABEL: Record<string, string> = {
  sponsor: "協賛",
  exhibit: "展示",
  membership: "会費",
};

export const STEP_LABEL = ["申請", "上長", "OSPO", "法務", "完了"] as const;
