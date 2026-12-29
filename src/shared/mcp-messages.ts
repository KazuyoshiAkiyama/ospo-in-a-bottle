// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Locale } from "./locale";

const ja = {
  mcpTitle: "MCP アクセストークン",
  mcpTip:
    "MCP は、AI アシスタントなどの MCP クライアントからポータルを操作するための接続口です。トークンはあなた本人として動きます。使えるのは、トークンに選んだ権限のうち、あなたがいま持っているものだけです。",
  mcpCreate: "トークンを作成",
  mcpName: "名前",
  mcpNamePlaceholder: "例: ノートPCのアシスタント",
  mcpScope: "権限",
  mcpScopeTip: "「作成」で作れるのは、下書きと問い合わせだけです。承認、提出、公開、削除はできません。CFP の「作成」には、イベントの「読み取り」が含まれます。",
  mcpScopeRead: "読み取り",
  mcpScopeWrite: "作成",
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
  mcpDemoNotice: "デモには実際の MCP エンドポイントはありません。表示しているトークンはすべて架空のものです。",
  mcpDemoToken: "架空のトークン",
};

const en: typeof ja = {
  mcpTitle: "MCP access tokens",
  mcpTip:
    "MCP lets an MCP client, such as an AI assistant, use the portal. A token acts as you. It can use only the permissions you choose for it, and only while you hold them.",
  mcpCreate: "Create token",
  mcpName: "Name",
  mcpNamePlaceholder: "e.g. Assistant on my laptop",
  mcpScope: "Access",
  mcpScopeTip: "Create covers drafts and inquiries only. A token cannot approve, submit, publish, or delete. Create for CFP includes Read for events.",
  mcpScopeRead: "Read",
  mcpScopeWrite: "Create",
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
  mcpDemoNotice: "This demo has no live MCP endpoint. Every token shown here is fake.",
  mcpDemoToken: "Fake token",
};

export type McpMessages = typeof ja;

export function mcpMessages(locale: Locale): McpMessages {
  return locale === "en" ? en : ja;
}
