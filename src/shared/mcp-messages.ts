// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Locale } from "./locale";

const ja = {
  mcpTitle: "MCP アクセストークン",
  mcpTip:
    "MCP は、AI アシスタントなどの MCP クライアントからポータルを操作するための接続口です。トークンはあなた本人として扱い、あなたの現在のロールと同じ権限で動きます。",
  mcpCreate: "トークンを作成",
  mcpName: "名前",
  mcpNamePlaceholder: "例: ノートPCのアシスタント",
  mcpScope: "権限",
  mcpScopeRead: "読み取りのみ",
  mcpScopeWrite: "読み取りと下書き作成",
  mcpScopeReadTip: "申請、プロジェクト、イベント、研修、問い合わせを読むだけです。",
  mcpScopeWriteTip: "読むことに加えて、申請の下書きと問い合わせを作成できます。承認、提出、削除はできません。",
  mcpExpiry: "有効期間",
  mcpDays: (days: number) => `${days}日`,
  mcpOnceTitle: "トークンを作成しました",
  mcpOnceBody: "このトークンが表示されるのは今回だけです。安全な場所に保存してください。",
  mcpCopy: "コピー",
  mcpCopied: "コピーしました",
  mcpDismiss: "閉じる",
  mcpEmpty: "トークンはまだありません",
  mcpActive: "有効",
  mcpExpired: "期限切れ",
  mcpRevoked: "取り消し済み",
  mcpExpires: "期限",
  mcpLastUsed: "最終利用",
  mcpNeverUsed: "未使用",
  mcpCreated: "作成",
  mcpRevoke: "取り消す",
  mcpRevokeConfirm: "このトークンを取り消しますか？取り消すと元に戻せません。",
  mcpRevokedDone: "トークンを取り消しました",
  mcpSetup: "クライアントの設定",
  mcpSetupTip: "MCP クライアントに、この URL と Authorization ヘッダーを設定します。YOUR_TOKEN を作成したトークンに置き換えてください。",
  mcpEndpoint: "エンドポイント",
  mcpCancel: "キャンセル",
  mcpFailed: "処理できませんでした",
  mcpErrors: {
    name: "トークンの名前を入力してください（60文字まで）",
    limit: "有効なトークンは1人あたり10個までです。使わないトークンを取り消してください",
  },
  mcpDemoNotice: "デモには実際の MCP エンドポイントはありません。表示しているトークンはすべて架空のものです。",
  mcpDemoToken: "架空のトークン",
};

const en: typeof ja = {
  mcpTitle: "MCP access tokens",
  mcpTip:
    "MCP lets an MCP client, such as an AI assistant, use the portal. A token acts as you, with the same permissions as your current roles.",
  mcpCreate: "Create token",
  mcpName: "Name",
  mcpNamePlaceholder: "e.g. Assistant on my laptop",
  mcpScope: "Access",
  mcpScopeRead: "Read only",
  mcpScopeWrite: "Read and create drafts",
  mcpScopeReadTip: "Only reads applications, projects, events, training, and inquiries.",
  mcpScopeWriteTip: "Also creates application drafts and inquiries. It cannot approve, submit, or delete.",
  mcpExpiry: "Expires in",
  mcpDays: (days: number) => `${days} days`,
  mcpOnceTitle: "Token created",
  mcpOnceBody: "This token is shown only now. Store it somewhere safe.",
  mcpCopy: "Copy",
  mcpCopied: "Copied",
  mcpDismiss: "Close",
  mcpEmpty: "No tokens yet",
  mcpActive: "Active",
  mcpExpired: "Expired",
  mcpRevoked: "Revoked",
  mcpExpires: "Expires",
  mcpLastUsed: "Last used",
  mcpNeverUsed: "Never",
  mcpCreated: "Created",
  mcpRevoke: "Revoke",
  mcpRevokeConfirm: "Revoke this token? This cannot be undone.",
  mcpRevokedDone: "Token revoked",
  mcpSetup: "Client setup",
  mcpSetupTip: "Configure your MCP client with this URL and the Authorization header. Replace YOUR_TOKEN with a token you created.",
  mcpEndpoint: "Endpoint",
  mcpCancel: "Cancel",
  mcpFailed: "The request could not be completed.",
  mcpErrors: {
    name: "Enter a token name (up to 60 characters)",
    limit: "You can have up to 10 active tokens. Revoke one you no longer use",
  },
  mcpDemoNotice: "This demo has no live MCP endpoint. Every token shown here is fake.",
  mcpDemoToken: "Fake token",
};

export type McpMessages = typeof ja;

export function mcpMessages(locale: Locale): McpMessages {
  return locale === "en" ? en : ja;
}

export function translateMcpError(message: string, locale: Locale): string {
  if (locale !== "en") return message;
  if (message.startsWith("トークンの名前")) return en.mcpErrors.name;
  if (message.startsWith("有効なトークン")) return en.mcpErrors.limit;
  return en.mcpFailed;
}
