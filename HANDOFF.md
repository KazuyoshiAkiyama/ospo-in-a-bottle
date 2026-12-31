<!--
SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
SPDX-License-Identifier: CC-BY-4.0
-->

# OSPO in a Bottle 引き継ぎ資料

> この文書は、2026年12月29日時点の調査と統合作業の記録です。現在の構成と手順は、[README.md](README.md)、[セットアップガイド](docs/setup-guide.md)、[CONTRIBUTING.md](CONTRIBUTING.md)、[CHANGELOG.md](CHANGELOG.md)を参照してください。この文書にあるファイルの一部は、その後の変更で移動または削除されています。

- 対象リポジトリ：`KazuyoshiAkiyama/ospo-in-a-bottle`
- 調査日：2026年12月29日（JST）
- 基準：`origin/main` = `8002d18`（`/workspace/ospo-in-a-bottle`）。4つの作業ブランチ（`feat/content`、`feat/events`、`feat/community`、`feat/mcp`）は2026年12月29日にGitHubへプッシュ済みです。
- 第1〜2節は現在の状態と残作業、第4〜7節は統合手順と今後の作業です。第3節は2026年12月29日の決定に基づく**設計案**であり、まだ実装されていません。

## 1. 概要と現在地

`main` をもとに、Next.js アプリを静的に書き出した GitHub Pages デモ（[英語](https://kazuyoshiakiyama.github.io/ospo-in-a-bottle/demo/)、[日本語](https://kazuyoshiakiyama.github.io/ospo-in-a-bottle/demo/?lang=ja)）が公開されています。今回、公開デモの URL が HTTP 200 を返すことを確認しました。ブラウザーでの表示は確認していません。

2026年12月22日に開始した4機能は、いずれも未完成のまま、12月28日 09:16 JST に1コミットずつ保存されています。4ブランチとも `8002d18` から分岐しており、2026年12月29日に同名のブランチとして GitHub へプッシュしました（`main` には未統合）。作業ツリーに未コミットの変更はありませんでした。

| 機能 | ブランチ（作業ツリー） | コミット | 状態 | 型チェック | `npm test` | 通常ビルド | 静的デモビルド | `reuse lint` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| テックブログ・読み物 | `feat/content`（`/workspace/ospo-wt/content`） | `f4cc0f7` | 本体・デモあり。専用テスト、日英文書、第三者通知が未整備 | 成功 | 134件中 成功133・失敗1 | 成功 | 成功 | 成功 368/368 |
| イベント・CFP | `feat/events`（`/workspace/ospo-wt/events`） | `8e972e7` | 本体、専用テスト、日英文書、デモあり。**静的デモのビルドが失敗** | 成功 | 145件中 成功144・失敗1 | 成功 | **失敗** | 成功 349/349 |
| 交流タイムライン | `feat/community`（`/workspace/ospo-wt/community`） | `b1c222b` | 本体・デモあり。専用テストと日英文書が未整備。表示崩れの報告あり | 成功 | 134件中 成功133・失敗1 | 成功 | 成功 | 成功 351/351 |
| MCP サーバー | `feat/mcp`（`/workspace/ospo-wt/mcp`） | `f573510` | コア機能、テスト、日英文書あり。既定で無効。追加機能用ツールが未接続 | 成功 | 146件中 成功146・失敗0 | 成功 | 成功 | 成功 349/349 |

検証条件と結果の詳細：

- 4作業ツリーすべてに `node_modules` があったため、`npm ci` は実行していません。型チェックは `npm run typecheck`、通常ビルドは `npm run build`、静的デモは `node scripts/build-static-demo.mjs` で実行しました。`npm run build` の移行処理は `/tmp` の検証用データベースに向けています。
- 上表のテストは、各ブランチを順番に実行した結果です。content・events・community の失敗は、いずれも `tests/licenses.test.ts:36` のアサーション失敗です。`@emnapi/runtime` と `@img/sharp-wasm32` が未インストールのため、期待値の空配列と一致しません。MCP の作業ツリーにはこの2パッケージが存在し、同テストも成功しました。
- 最初に4ブランチを並行してテストした際は、固定ポートと固定の一時データベースが衝突し、`tests/route-sweep.test.ts` でも失敗しました（初回：content 132成功・2失敗、events 143成功・2失敗、community 132成功・2失敗、mcp 143成功・3失敗）。初回はビルド移行用に設定した環境変数 `OSPO_DB_PATH` も影響した可能性があります（未切り分け）。順次実行ではこれらは再現しなかったため、上表には再実行の値を記載しています。
- events の静的デモで出た最初のエラー：`./app/layout.tsx Module not found: Can't resolve '@/app/events-board.css'`。`scripts/build-static-demo.mjs` が `app/` から `globals.css` だけをコピーするためです。
- ログは `/workspace/ospo-handoff/logs/` に保存しています（再実行は `*-test-rerun.log`）。
- 4ブランチすべての追加・変更ファイル（`REUSE.toml` で管理するファイルを除く）について、指定の著作権者名とライセンスの SPDX ヘッダーがあることを確認しました。

**最初に取り組む機能作業は、第3節の Capability ベースのアクセス制御です。** 4つの新機能も現在は `ospo`・`admin` などのロール名で権限を判定しています。

## 2. 機能ごとの完了済み・残作業

共通事項：新規追加した通常の API ルートは、MCP の `app/api/mcp/route.ts`（Bearer トークン）を除き、`src/server/http.ts` の `withActor` を使っています。`withActor` はログイン確認と、更新リクエストの同一オリジン確認を行います。静的デモは `src/demo/` にあり、サーバーの `config/plugins.yaml` を静的デモへ反映する処理は見当たりませんでした。静的デモで全機能を常時表示するかは、統合時に決めてください。

### 2.1 テックブログと読み物（`feat/content`）

完了済み：

- [x] ブログ（`blog`）と読み物（`library`）を共通の記事データとして実装。読み物の分類はコントリビューション事例（`case-study`）、OSS ライセンス（`licenses`）、ガイド（`guides`）。記事は日本語または英語。下書き、公開依頼、差し戻し、公開、公開取り消し、下書き削除、バージョンによる同時更新チェックがあります。`db/migrations/018_articles.sql`、`modules/_articles/articles.ts`、`modules/_articles/`、`modules/_articles/starters.ts`。
- [x] 見たまま編集できる Markdown エディター（`@mdxeditor/editor` 4.6.5）。`components/markdown-editor.tsx`、`components/markdown-editor-impl.tsx`、`modules/_articles/components/content-editor.tsx`。表示時は `src/server/markdown.ts` で `marked` により変換し、`sanitize-html` で無害化します。
- [x] 希望者のみへのメール配信。初期状態は未購読で、送信直前にも購読状態を再確認し、記事・受信者ごとに重複を防ぎます。配信停止リンクと日英本文があります。`db/migrations/019_blog_mail.sql`、`modules/_articles/blog-mail.ts`、`modules/_articles/api/subscription.ts`、`modules/_articles/pages/unsubscribe.tsx`、`src/server/jobs.ts`。
- [x] プラグイン切り替え：`config/plugins.yaml` の `modules.blog` と `modules.library`。
- [x] サーバー側の権限：ログインした利用者は下書きを作成できます。他人の下書きは作成者と編集者のみ閲覧できます。公開、差し戻し、公開取り消し、メール配信は `isArticleEditor`（`ospo` または `admin`）に限定されています。ただし、**ブログと読み物で権限が分かれていません**。
- [x] 静的デモ：`src/demo/app/blog/`、`src/demo/app/library/`、`src/demo/content-store.ts`、`src/demo/views-content.tsx`。別キー `ospo_static_demo_content_v1` に保存し、初期化時に削除します。メールは送信しません。

残作業：

- [ ] `modules/_articles/articles.ts` の `isArticleEditor` を、ブログと読み物それぞれの Capability に置き換えます。監査や初期記事の `modules/_articles/seed.ts` にあるロール判定も確認します。
- [ ] `modules/_articles/articles.ts` と `modules/_articles/blog-mail.ts` には、イベント・コミュニティにあるようなプレビュー時の書き込み禁止（`assertWritable`）が見当たりません。Capability の共通判定で統一し、確認してください。
- [ ] 専用テストがありません。たとえば `tests/content.test.ts` を追加し、`package.json` の `test` に登録します。対象は、下書きの閲覧制限、ブログと読み物の権限分離、公開フロー、機能オフ時の 404、Markdown の無害化、メールの受信者限定・重複防止・配信停止です。メールは `setBlogMailTransport` の疑似送信で検証します。
- [ ] 日本語 `docs/user-guide.md`・`docs/admin-guide.md` と、英語 `docs/en/user-guide.md`・`docs/en/admin-guide.md` に文書を追加します。このブランチは `docs/` を変更していません。SMTP と `APP_BASE_URL` の設定も記載します。
- [ ] `THIRD_PARTY_NOTICES.md` と `src/generated/third-party-notices.json` が更新されていません。`@mdxeditor/editor`、`marked`、`sanitize-html` は通知データにパッケージとして登録されていません。`npm run licenses:generate` で再生成し、依存先も含めて差分を確認します。
- [ ] テスト用 SMTP での実際の配信確認は未実施です。`APP_BASE_URL` が未設定の場合、メール本文のリンクは相対パスになります。失敗した配信の再送手順も文書化してください。
- [ ] スマートフォンと PC、ライトとダークでのエディター表示を確認します（今回は未確認）。

### 2.2 イベントと CFP（`feat/events`）

完了済み：

- [x] イベント一覧の検索と絞り込み（開催月、開催形式、CFP 受付中、自分の申請・下書き）、終了イベントの分離。`app/events/page.tsx`、`app/events/[id]/page.tsx`、`components/event-board.tsx`、`src/server/event-board.ts`、`src/shared/event-catalog.ts`、`db/migrations/020_event_catalog.sql`。
- [x] イベントから一度の操作で参加申請・登壇申請の下書きを作成します。重複する下書きは既存の申請を開きます。提出は利用者自身が行います。`components/event-detail-actions.tsx`、`app/api/events/draft/route.ts`、`app/api/applications/route.ts`。
- [x] CFP：下書き、文字数上限、提出前チェック、コピー、自己紹介の再利用、同僚との共有とコメント、結果記録、登壇申請への変換、7日前・3日前・前日・当日の通知。`src/server/cfp.ts`、`app/api/cfp/`、`app/cfp/[id]/page.tsx`、`components/cfp-workspace.tsx`、`db/migrations/021_cfp_drafts.sql`、`src/server/jobs.ts`。
- [x] 主催者ビューとイベント情報・CFP 設定：`src/server/event-board.ts`、`app/api/events/catalog/route.ts`。
- [x] サーバー側の権限：主催者ビューとイベント編集は `ospo`・`admin`。CFP は作成者、共有相手、`ospo`・`admin` のみ閲覧でき、編集・共有・登壇申請への変換は作成者のみです。
- [x] プラグイン切り替え：`modules.events`（既定で有効）。
- [x] 専用テスト11件：`tests/event-board.test.ts`。`package.json` に登録済みです。
- [x] 日英文書：`docs/user-guide.md`、`docs/admin-guide.md`、`docs/en/` の対応ファイル、`README.md`。
- [x] 静的デモの画面：`src/demo/event-views.tsx`、`src/demo/app/cfp/`、`src/demo/app/events/`、`src/demo/seed.ts`、`src/demo/store.tsx`。
- [x] 新しい依存パッケージはありません。

残作業：

- [ ] **静的デモのビルド失敗を修正します。** `scripts/build-static-demo.mjs` で `app/events-board.css` もコピーするか、CSS を `app/globals.css` などに統合し、`app/layout.tsx` と `src/demo/app/layout.tsx` の読み込みを合わせます。修正しないまま `main` に反映すると、同じスクリプトを使う Deploy documentation が失敗する見込みです。
- [ ] `src/server/event-board.ts`、`src/server/cfp.ts`、`src/server/events.ts` を `events.manage`、`events.organizer.read`、`cfp.review` などに置き換えます。
- [ ] `tests/route-sweep.test.ts` の変更は移行一覧だけなので、新しいイベント画面と CFP 画面を巡回テストに追加します。デモの確認も行います。
- [ ] ワンタップ申請は `src/server/applications.ts` の `canCreate` に依存し、現在は `developer` または `admin` のみ作成できます。全利用者の基本権限への変更を確認します。
- [ ] 文書にある制限として、申請の取り下げ機能はありません。また CFP は外部サイトへ自動送信せず、利用者がコピーして提出する方式です。追加が必要かは依頼者に確認してください（元の依頼では必須とはされていません）。
- [ ] 旧形式のデモ保存データから、更新後のイベントデモへ移行できることを確認します。

### 2.3 交流タイムライン（`feat/community`）

タイムラインへの投稿を主とし、返信をスレッドにまとめる方式です。

完了済み：

- [x] 投稿、スレッド返信、編集、削除、リアクション、タグ、メンション、検索、未読、ミュート。`src/server/community.ts`、`components/community-board.tsx`、`app/community/`、`app/api/community/`、`db/migrations/022_community.sql`。
- [x] 通報と管理操作（固定、非表示、復元、ロック）。通報ごとに問い合わせチケットを作成します。`db/migrations/023_community_reports.sql`。
- [x] 投稿頻度の制限：投稿は10分に5件、返信は10分に20件、通報は1時間に10件です。
- [x] サーバー側の権限：編集は作成者のみ。削除は作成者または管理者権限を持つ人。管理操作は `isCommunityModerator`（`ospo` または `admin`）。プレビュー中は書き込みできません。
- [x] プラグイン切り替え：`modules.community`（既定で有効）。画面とサーバー処理で確認しています。
- [x] 静的デモ：`src/demo/community.ts`、`src/demo/community-view.tsx`、`src/demo/app/community/`。通常のデモ保存データに含めています。
- [x] 新しい依存パッケージはありません。

残作業：

- [ ] 保存時のコミットメッセージに、後のスクリーンショットで画面にスタイルが当たっていなかったと記録されています。現在の `app/globals.css` には `cm-*` のスタイルがあり、通常ビルドと静的デモの両方の CSS に含まれています。静的デモの HTML もその CSS を読み込みます。`cm-thread-page` には対応する単独の CSS 定義が見つかりませんでした。ブラウザーでの描画は今回未確認のため、原因を確認し、スマートフォン・PC、ライト・ダークで再確認します。
- [ ] 専用テストがありません。`tests/community.test.ts` などを追加して `package.json` に登録します。対象は、投稿・返信、他人の投稿の編集拒否、非表示投稿、管理操作、重複通報、頻度制限、機能オフ時の動作です。
- [ ] 日英の利用者向け・管理者向け文書を `docs/user-guide.md`、`docs/admin-guide.md`、`docs/en/` に追加します。
- [ ] `src/server/community.ts` と `src/demo/community-view.tsx` のロール判定を `community.moderate` などに置き換えます。通報チケットと `src/server/tickets.ts` の閲覧権限も合わせます。
- [ ] Markdown 表示が記事側（`src/server/markdown.ts`）とコミュニティ側（`src/shared/community-markdown.ts`、`src/shared/markdown-lite.ts`）に分かれています。統合は必須ではありませんが、安全性と表示の差を確認してください。

### 2.4 MCP サーバー（`feat/mcp`）

完了済み：

- [x] `/api/mcp` の Streamable HTTP。`app/api/mcp/route.ts`、`src/server/mcp/http.ts`、`src/server/mcp/server.ts`。既定は **オフ**（`modules.mcp: false`）です。
- [x] 個人アクセストークン：SHA-256 ハッシュのみ保存、作成時に一度だけ表示、既定90日・最長365日、有効トークンは1人10個まで、取り消し可能。`db/migrations/024_mcp_tokens.sql`、`src/server/mcp/tokens.ts`、`app/api/account/mcp-tokens/`、`components/mcp-tokens-panel.tsx`。
- [x] スコープは `read` と `write`（読み取りと下書き作成）。毎回、所有者の現在のロールを読み込みます。
- [x] コアツール12個：`whoami`、`search_my_applications`、`get_application`、`list_projects`、`get_project`、`list_events`、`get_event`、`get_my_training`、`list_tickets`、`get_ticket`、`create_application_draft`、`create_ticket`。`src/server/mcp/tools-core.ts`。
- [x] Origin の確認、頻度制限、書き込みの監査。承認、提出、ロール変更、設定変更、削除のツールはありません。
- [x] テスト：`tests/mcp.test.ts`、`tests/mcp-migration.test.ts`（登録済み）。動作確認用 `scripts/mcp-e2e.mjs`（今回は単独では未実行）。
- [x] 日英文書：利用者向け、管理者向け、セットアップの各ガイド。`THIRD_PARTY_NOTICES.md` と `src/generated/third-party-notices.json` も更新済みです。
- [x] 静的デモ：`src/demo/mcp-demo.tsx`。無効な疑似トークンを使った画面のみで、MCP エンドポイントは静的デモでは動きません。

残作業：

- [ ] `src/server/mcp/tools-features.ts` の `registerFeatureTools` は空です。`src/server/mcp/registry.ts` の `registerMcpToolProvider` に、ブログ・読み物の検索と下書き作成、イベント検索と CFP 下書き、コミュニティの読み取りを接続します。コミュニティへの投稿を許可するかは、公開範囲が広いため別途決めてください。既定では読み取りのみを推奨します。
- [ ] トークン発行自体には、有効なログイン利用者であること以外のロール制限がありません（`createOwnToken`）。`mcp.token.create` を追加します。
- [ ] スコープを第3節の Capability に対応させ、機能別ツールの権限テストと文書を追加します。
- [ ] 実際の MCP クライアントから、Caddy 経由の運用環境へ接続する確認は未実施です。OAuth は現在未対応で、個人アクセストークンのみです。

## 3. Capability ベース権限の設計と移行計画

### 3.1 決定事項と着手時期

2026年12月29日、コンテンツ領域と操作ごとに権限を分け、上長・OSPO・法務・管理者などのロールを、その権限の**事前定義された組み合わせ**にすることが決まりました。承認権限も、上長・OSPO・法務の段階ごとに分けます。これを最初の実装作業とします。

**推奨：4ブランチを `main` にマージする前に、現在の `main` をもとに Capability の基盤を先に作ります。** その後、4ブランチをローカルの統合用ブランチに集め、新機能も Capability に変換してから公開します。

- 新機能を先に `main` へ公開すると、旧来のロール判定のまま公開され、ブログと読み物の権限も分離されません。
- 判定用の共通関数を先に用意すれば、MCP の追加ツール、専用テスト、文書を最初から新しい権限モデルで書けます。
- 既存の保存済み4ブランチは変更せず残せるため、元に戻しやすくなります。
- 注意点：基盤を先に作っても、新機能側の変換作業は統合後に必要です。実装を一度にまとめることを優先する場合は、4ブランチを**ローカルの統合用ブランチだけ**に先に集め、その上で Capability を最初に実装する順番でも構いません。いずれの場合も、新機能を `main` に反映する前に権限移行を完了させます。

### 3.2 現在のモデル（`main`）

| 対象 | 現在の実装 |
| --- | --- |
| ロール | `developer`、`manager`、`ospo`、`legal`、`admin` の5種類（`src/server/types.ts`）。 |
| データベース | `db/migrations/001_init.sql` の `users.role`（主ロール）と、`002_demo_mode.sql` の `user_roles`（複数ロール）。両方に5種類の `CHECK` 制約があります。`users.manager_id` が上長を表します。 |
| ロール読み込み | `src/server/users.ts` の `loadRoles` は `user_roles` を読み、行がなければ `users.role` を使います。知らないロール名は除外します。 |
| ワークフロー判定 | `src/server/workflow.ts` の `hasRole`、`actorAllows`、`roleMatches`。`admin` はすべての遷移を実行できます。`applicant` は申請者本人、`manager` は上長ロールを持ち、かつ申請の `managerId` と一致する人です。本番では自分の申請を承認できず、デモモードでは警告付きで許可します（`selfApproval`）。 |
| ワークフロー定義 | `config/workflows/` の6ファイル（`contribution`、`event_attendance`、`event_talk`、`publication`、`qualification`、`sponsorship`）。各遷移に `roles:` があります。`src/server/config.ts` の `parseWorkflow` が検証します。申請には作成時の定義が `applications.workflow_snapshot` として保存されます。資格申請は `src/server/prereview.ts` も `actorAllows` を使います。 |
| 申請作成 | `src/server/applications.ts` の `canCreate` は現在、`developer` または `admin` のみです。プロジェクト登録（`src/server/prereview.ts`）にも同様の制限があります。 |
| 承認以外の権限 | `src/server/accounts.ts`、`users.ts`、`training.ts`、`amounts.ts`、`events.ts`、`tickets.ts`、`archive.ts`、`export.ts`、`insight.ts`、`app/api/settings/` などがロール名を直接判定しています。通知先も `src/plugins/notifier/smtp.ts` がロールで検索します。 |
| 管理 | ロール変更は `src/server/users.ts` の `setUserRoles` と `src/server/accounts.ts`。画面は `app/settings/page.tsx` と `components/account-board.tsx`（ほかに `components/role-assign.tsx`）。自分の管理者ロールは外せません。 |
| ナビゲーション | `src/shared/navigation.ts` の `isApprover`、`isApplicant`、`isStaff`、`navigationFor`、`mobileTabs`。 |
| 代理操作 | `src/server/session.ts` の `actAs`、`app/api/auth/act-as/route.ts`、`components/role-switch.tsx`。デモモードで、元の利用者が管理者の場合に限り、デモユーザーへ切り替えられます。OIDC では `actAs` を拒否します。元の利用者は `sessions.real_user_id`（`db/migrations/015_demo_impersonation.sql`）と `Actor.realUserId` に保持します。 |
| 静的デモ | `src/demo/shell.tsx` でデモユーザーを切り替えます。`src/demo/store.tsx` の `inboxForActor` と `canDecide`、各 `src/demo/views-*` がロール名で判定しています。 |

### 3.3 Capability カタログ（案）

`src/shared/capabilities.ts` に型と一覧を定義し、サーバーと静的デモで共有します。既定の割り当ては `config/roles.yaml` に置き、組織ごとの変更を容易にします。サーバーの共通関数は `can(actor, capability, resource?)` と `requireCapability(...)` とし、該当しなければ拒否します。Capability とは別に、本人かどうか、担当上長かどうか、共有されているかなどの**対象ごとの条件**を判定します。

| 領域 | Capability | 内容と対象条件 |
| --- | --- | --- |
| 申請 | `application.read.own`、`application.create`、`application.submit` | 自分の申請の閲覧、作成、提出。本人のみ |
| 申請 | `application.create.on_behalf` | 他の利用者に代わって申請を作成 |
| 申請 | `application.report` | 自分の完了報告 |
| 申請 | `application.read.team`、`application.read.all` | 自分が担当する申請の閲覧、全申請の閲覧 |
| 申請 | `application.transition.on_behalf` | 他人の申請を代理で提出・報告する操作。通常の承認は別権限 |
| 承認 | `application.approve.manager` | 上長段階の承認・差し戻し・却下。既定では担当上長に限定 |
| 承認 | `application.approve.ospo` | OSPO 段階の承認・差し戻し・却下・法務への回付 |
| 承認 | `application.approve.legal` | 法務段階の承認・差し戻し・却下 |
| 承認 | `application.approve.manager.any` | 担当外の申請に対する上長段階の判断。従来の管理者が持っていた動作を維持する場合のみ使用 |
| 研修 | `training.read.own`、`training.manage` | 自分の研修の閲覧、研修名簿・記録・書き出しの管理 |
| プロジェクト | `project.read`、`project.create`、`project.manage` | プロジェクトの閲覧、自分のプロジェクト登録、審査と管理 |
| 資格審査 | `qualification.apply`、`qualification.review.manager`、`qualification.review.ospo` | 資格審査の申請、上長同意、OSPO による付与 |
| 問い合わせ | `ticket.create`、`ticket.read.own`、`ticket.manage` | 問い合わせ作成、自分の問い合わせ、全体の対応 |
| イベント | `events.read`、`events.recommend`、`events.apply` | 閲覧、イベント登録（推薦）、参加・登壇申請 |
| イベント | `events.manage`、`events.organizer.read` | 公開・編集・CFP 設定、参加者や申請一覧を含む主催者ビュー |
| CFP | `cfp.write.own`、`cfp.comment`、`cfp.review` | 自分の下書きの作成・編集・共有と結果記録、共有された下書きへのコメント、共有されていない下書きも含む全体の閲覧・コメント |
| ブログ | `blog.read`、`blog.write`、`blog.edit.any`、`blog.publish`、`blog.mail.send` | 公開記事の閲覧、自分の下書き作成・編集・削除・公開依頼、他人の記事編集、公開・差し戻し・公開取り消し、メール配信 |
| ブログ | `blog.subscribe` | 自分のメール購読の変更 |
| 読み物 | `library.read`、`library.write`、`library.edit.any`、`library.publish` | ブログと同じ操作を読み物について独立して設定 |
| コミュニティ | `community.read`、`community.post`、`community.react`、`community.report` | 閲覧、投稿・返信・自分の投稿の編集と削除、リアクション、通報 |
| コミュニティ | `community.moderate`、`community.reports.read` | 固定・非表示・復元・ロック・他人の投稿の削除、通報内容の確認 |
| 金額・分析 | `amounts.read`、`amounts.manage`、`insight.manage`、`export.run` | 金額の閲覧と登録、プロジェクト分析、書き出し |
| MCP | `mcp.token.create`、`mcp.token.revoke.own` | 自分のトークン作成、自分のトークンの取り消し |
| 管理 | `settings.manage`、`users.manage`、`users.roles.assign`、`roles.manage`、`archive.manage` | 設定、アカウント管理、利用者へのロール・個別権限の付与、ロール定義の編集、年度アーカイブ |
| デモ | `demo.impersonate` | デモモードでの利用者切り替え |

この表の一部（金額、分析、書き出しなど）は主要な確認箇所から整理したものです。実装時に `hasRole`、`isStaff`、`isApprover`、`roles.includes`、`user_roles` を全検索し、漏れがないようにしてください。資格審査を申請承認と同じ権限にする運用でも構いませんが、その場合も YAML に明示します。

### 3.4 既定のロール（案）

有効なすべての利用者に、**基本権限**を無条件で付与します。複数ロールの権限は和集合です。管理者であっても、ロール名だけによる暗黙の許可は作りません。

- **基本権限（全員）**：`application.read.own`、`application.create`、`application.submit`、`application.report`、`training.read.own`、`project.read`、`project.create`、`qualification.apply`、`ticket.create`、`ticket.read.own`、`events.read`、`events.recommend`、`events.apply`、`cfp.write.own`、`blog.read`、`blog.write`、`blog.subscribe`、`library.read`、`library.write`、`community.read`、`community.post`、`community.react`、`community.report`、`cfp.comment`（共有されたもののみ）、`mcp.token.create`、`mcp.token.revoke.own`。
- MCP の機能自体が無効なら、`mcp.token.create` を持っていても発行できません。Capability と機能スイッチは別々に判定します。

| ロール | 基本権限に加えて付与する Capability |
| --- | --- |
| 一般利用者 `developer` | なし |
| 上長 `manager` | `application.read.team`、`application.approve.manager`、`qualification.review.manager` |
| OSPO `ospo` | `application.read.all`、`application.create.on_behalf`、`application.approve.ospo`、`qualification.review.ospo`、`training.manage`、`project.manage`、`ticket.manage`、`events.manage`、`events.organizer.read`、`cfp.review`、`blog.edit.any`、`blog.publish`、`blog.mail.send`、`library.edit.any`、`library.publish`、`community.moderate`、`community.reports.read`、`amounts.read`、`amounts.manage`、`insight.manage`、`export.run` |
| 法務 `legal` | `application.read.all`、`application.approve.legal` |
| 管理者 `admin` | 上のカタログにある管理・運用・コンテンツ・承認の全 Capability を**明示的に**付与（移行直後は従来の動作を維持） |
| 追加ロール案：ブログ編集者 `blog-editor` | `blog.edit.any`、`blog.publish`、`blog.mail.send` |
| 追加ロール案：読み物編集者 `library-editor` | `library.edit.any`、`library.publish` |
| 追加ロール案：コミュニティ管理者 `community-moderator` | `community.moderate`、`community.reports.read` |

法務に申請以外の編集権限は既定では与えません。ライセンス記事の公開を法務に任せる場合は、`library.publish` を個別に付与するか、読み物編集者ロールを追加します。

**決定事項（2026年12月29日）：** 管理者（`admin`）には、上長・OSPO・法務の全段階の承認権限（3種類の `application.approve.*` と `application.approve.manager.any`）を残します。ロール名による暗黙の許可ではなく、既定ロールで明示的に付与します。また、基本権限を全利用者へ付与すると、`developer` を持たない上長・OSPO・法務も自分で申請やプロジェクト登録ができるようになります。これは今回の「申請者の基本権限は全利用者に付与する」という方針に沿った変更です。

### 3.5 データモデルと移行

機能ブランチの移行番号は 018〜024 なので、Capability は **025 以降**を使います。

| ファイル | 内容 |
| --- | --- |
| `db/migrations/025_capabilities.sql` | Capability、ロール、ロールと Capability、利用者とロール、利用者への個別付与を作成し、既存データを移行 |
| `db/migrations/026_mcp_token_capabilities.sql` | MCP トークンに許可する Capability を追加。`024_mcp_tokens.sql` の後に実行する必要があるため分離 |

025 のテーブル案：

~~~sql
create table capabilities (
  id text primary key,
  label_ja text not null,
  label_en text not null
);
create table roles (
  id text primary key,
  label_ja text not null,
  label_en text not null,
  builtin integer not null default 0,
  customized integer not null default 0
);
create table role_capabilities (
  role_id text not null references roles(id) on delete cascade,
  capability_id text not null references capabilities(id),
  primary key (role_id, capability_id)
);
create table user_role_assignments (
  user_id text not null references users(id) on delete cascade,
  role_id text not null references roles(id),
  assigned_by text references users(id),
  assigned_at text not null default (now()),
  primary key (user_id, role_id)
);
create table user_capabilities (
  user_id text not null references users(id) on delete cascade,
  capability_id text not null references capabilities(id),
  granted_by text references users(id),
  expires_at text,
  created_at text not null default (now()),
  primary key (user_id, capability_id)
);
~~~

- 正とするデータは新しいテーブルです。既存の `user_roles` には5ロールの `CHECK` 制約があるため、新しいテーブルに分けると、参照の多い `users` テーブルを作り直さずにカスタムロールを追加できます。
- 基本権限は `config/roles.yaml` の `baseline` に定義するか、全員に適用する特殊ロールとして管理します。利用者ごとに行を増やさなくても、新規利用者に適用できる方式にしてください。
- 個別付与は追加のみとし、個別の拒否ルールは最初は作りません。最終的な権限は、**基本権限 ＋ 割り当てロールの和集合 ＋ 期限内の個別付与**です。無効な利用者には何も付与しません。

既存ロールの対応：

| 既存の値 | 移行先 |
| --- | --- |
| `developer` | `developer` ＋ 全員共通の基本権限 |
| `manager` | `manager` ＋ 全員共通の基本権限 |
| `ospo` | `ospo` ＋ 全員共通の基本権限 |
| `legal` | `legal` ＋ 全員共通の基本権限 |
| `admin` | `admin` ＋ 全員共通の基本権限 |
| 1人に複数の `user_roles` | すべての組み合わせをそのまま移行 |
| `user_roles` が0行の利用者 | `users.role` の値を1件移行（現在の `loadRoles` と同じ） |

移行手順：

1. 移行前に SQLite のバックアップを取得します（`before-*.sqlite` のコピー）。
2. 025 を適用し、移行前後で各利用者のロール集合が一致することを確認します。
3. `src/server/users.ts` の `actorFromRow` で、リクエストごとに有効な Capability を読み込み、`Actor.capabilities` に入れます。テスト用の `actorOf` やデモデータも対応させます。権限の取り消しが次のリクエストから反映されるように、セッションには権限を固定保存しません。
4. 書き込み経路をすべて新テーブルへ変更します。対象は `src/server/users.ts`、`src/server/accounts.ts`、`src/server/demo-seed.ts`、`src/server/session.ts`、各種シードです。通知先の検索は `src/plugins/notifier/smtp.ts` を Capability による検索に変えます。
5. サーバー、画面、ナビゲーション、静的デモの判定を順に置き換えます。移行期間中も、未変換の処理が拒否側に倒れるようにします。
6. 旧 `users.role` と `user_roles` はすぐには削除せず、表示と復旧のために残します。新経路から新テーブルへだけ書き込むと旧データが古くなるため、標準ロールについては同じトランザクションで旧テーブルにも書き込むか、旧テーブルが更新されないことを明記します。後の移行（027 以降）で利用箇所がなくなったことを確認してから整理します。
7. `config/roles.yaml` の既定値を起動時に同期します。画面で編集したロール（`customized = 1`）は上書きしません。新しい機能の追加時に増える Capability は、該当する既定ロールへ追加できるようにします。

Capability 基盤を4機能より先に公開する場合、025 は新機能のテーブルに依存させず、026 は MCP 統合時まで追加しないでください。`scripts/migrate.mjs` はファイル名を記録し、未適用のファイルを後からでも適用します。

### 3.6 ワークフロー YAML

`roles:` を `capabilities:` に置き換えます。リストは従来どおり、いずれかを満たせば許可する OR 条件です。対象との関係は `relation` に分けて記述します。

~~~yaml
transitions:
  - from: draft
    action: submit
    to: manager_review
    guard: managerRequired
    anyOf:
      - capability: application.submit
        relation: applicant
      - capability: application.transition.on_behalf

  - from: manager_review
    action: approve
    to: ospo_review
    guard: always
    anyOf:
      - capability: application.approve.manager
        relation: assigned_manager
      - capability: application.approve.manager.any

  - from: ospo_review
    action: approve
    to: approved
    guard: legalSkipped
    capabilities: [application.approve.ospo]

  - from: legal_review
    action: approve
    to: approved
    guard: always
    capabilities: [application.approve.legal]
~~~

簡単な遷移には `capabilities: [a, b]`（OR）を使い、対象条件が必要な遷移だけ `anyOf` を使います。`relation` は `applicant` と `assigned_manager` から始めます。承認、差し戻し、却下には、同じ段階の承認 Capability を使い、差し戻しなどを別にしたい場合は将来 `application.return.manager` のように分割できます。

- `parseWorkflow` は未知の Capability、空の条件、権限指定のない遷移を起動時にエラーにします。
- 移行期間は、旧 `roles:` も読み込み時に固定の対応表で新形式へ変換します。新旧を同じ遷移に併記した場合はエラーにします。
- **保存済みの `workflow_snapshot` を必ず考慮してください。** 申請の判定は保存時点の定義を使うため、YAML だけを書き換えると進行中の申請が旧形式のまま残ります。旧スナップショットは読み込み時に変換し、変換結果も Capability で判定します。管理者なら無条件に通す旧処理へ戻さないでください。
- 自分の申請を承認できない `selfApproval` は、Capability とは独立した制約として維持します。
- 6ファイルをすべて更新し、新しい定義の `version` を上げます。画面に表示する操作候補（`src/server/applications.ts` と `src/server/prereview.ts`）も同じ判定関数を使います。

### 3.7 MCP トークンのスコープ

MCP で使える権限は、**利用者の現在の Capability ∩ トークンに許可した Capability ∩ MCP に公開してよい Capability** とし、さらに機能が有効な場合に限ります。

| 現行スコープ | 移行後 |
| --- | --- |
| `read` | MCP 公開対象のうち読み取り用 Capability。`application.read.*`、`project.read`、`training.read.own`、`ticket.read.own`、`events.read`、`blog.read`、`library.read`、`community.read`。対象データの閲覧範囲は通常のサーバー処理に従う |
| `write` | `read` の内容に加えて、`application.create`、`ticket.create`。新機能の追加後は、利用者が選んだ `blog.write`、`library.write`、`cfp.write.own` など |

- 026 で `mcp_token_capabilities (token_id, capability_id)` を作ります。既存トークンは同じハッシュのまま移行できます。
- 既存トークンの権限が移行や新機能の追加によって自動的に広がらないようにしてください。既存の `read`・`write` は、発行時点のコアツールに必要な範囲に限定し、新しい領域を使う場合は新しいトークンを作るか、利用者が明示的に範囲を変更する方式を推奨します。
- トークン作成画面では、利用者自身が持つ権限の中から領域別に選べるようにし、既定は読み取りのみにします。
- `src/server/mcp/registry.ts` の `McpToolDefinition` に必要な Capability を追加し、`src/server/mcp/server.ts` で一覧表示と実行時の両方を確認します。
- 承認、提出、公開、メール配信、管理操作、ロール・設定の変更、削除、MCP トークン自体の発行は、どのスコープでも MCP に公開しません。
- `mcp.token.create` を失った利用者の既存トークンは、次回使用時に拒否します。代理操作中のトークン作成は禁止します。

### 3.8 画面

- **設定画面の権限管理**：`app/settings/page.tsx` と `components/account-board.tsx` を拡張し、利用者ごとにロールを複数選択できるようにします。追加の個別権限は、折りたたんだ詳細欄で付与し、必要なら期限を付けます。
- **ロール一覧**：領域ごとに Capability を並べた表で、事前定義ロールの内容を表示します。複製してカスタムロールを作れるようにします。保存前に、変更によって増減する権限を表示します。
- **有効な権限の表示**：利用者ごとに、最終的な権限とその由来（基本、どのロール、個別付与）を読み取り専用で表示します。`app/account/page.tsx` にも自分の権限を表示します。
- **表現**：領域と操作はアイコンと配置で示し、説明はホバー（スマートフォンではタップ）で開く `components/info-tip.tsx` にまとめます。日本語と英語に対応します。
- **ナビゲーション**：`src/shared/navigation.ts`、`components/shell.tsx`、`src/demo/shell.tsx` を Capability の集合を受け取る形にします。表示を隠すだけでなく、各サーバー処理でも判定します。
- **代理操作**：`src/server/session.ts` で、元の利用者（`realUserId`）が `demo.impersonate` を持ち、デモモードであり、OIDC でないことを確認します。切り替え中は切り替え先の Capability のみを使い、元の管理者の権限を混ぜません。代理操作中の権限付与やトークン作成は禁止することを推奨します。監査ログには実行者と元の利用者を残します。
- **静的デモ**：`src/demo/shell.tsx` の利用者切り替えは残し、`src/shared/capabilities.ts` の同じカタログと既定ロールを使います。`src/demo/store.tsx`、`src/demo/seed.ts`、各デモ画面を更新し、古い保存データでも正しく動くようにします。
- **権限昇格の防止**：付与できるのは自分自身が持つ権限の範囲に限るか、付与専用の責任を明確にします。`users.roles.assign` と `roles.manage` の変更は監査ログに残します。最後の有効な権限管理者や、自分自身の管理権限を失わせる変更は拒否します。`OSPO_BOOTSTRAP_ADMIN_EMAIL` による初回管理者の付与は、`admin` ロールの割り当てとして維持します。

### 3.9 テスト計画

新しい `tests/capabilities.test.ts` を作成し、`package.json` の `test` に登録します。

- [ ] カタログと既定ロール：未知の Capability がないこと、全ロールが基本権限を含むこと、サーバーとデモの既定値が一致すること。
- [ ] 移行：017 の既存データベースと 018〜024 適用済みデータベースの両方から更新。複数ロール、`user_roles` が空の利用者、無効な利用者を含め、2回実行しても変化しないことを確認します（`tests/migration-upgrade.test.ts`）。
- [ ] 承認：6種類のワークフローすべてについて、上長・OSPO・法務の各段階を許可と拒否の両方で確認。担当外の上長、別段階の承認者、自己承認、古いスナップショットを含めます（`tests/workflow.test.ts`、`tests/permissions.test.ts`、`tests/prereview.test.ts`）。
- [ ] 基本権限：どのロールの利用者でも、自分の研修、プロジェクト、資格審査、イベント登録を利用できること（`tests/applicant-access.test.ts`）。
- [ ] 分離：`blog.publish` だけを持つ人が読み物を公開できないこと、`library.publish` だけを持つ人がブログを公開できないこと。カスタムロールと個別付与、期限切れ、取り消し直後の反映。
- [ ] API：未ログイン、権限なし、機能オフ、プレビュー中の書き込みを各新規ルートで確認し、`tests/route-sweep.test.ts` にも新しい画面を追加します。
- [ ] MCP：スコープ外のツールが一覧に出ず実行もできないこと、ロール取り消し後に既存トークンの権限が減ること、承認や管理操作ができないこと。
- [ ] 代理操作と管理画面：本番・OIDC での切り替え拒否、切り替え先の権限のみが使われること、自分への不正な権限付与、最後の管理者の保護、監査ログ。
- [ ] 画面：`tests/navigation.test.ts`、`tests/demo-mode.test.ts`、`tests/i18n.test.ts` を更新します。
- [ ] 完了確認：認可にロール名を直接使うコードが残っていないことを、テストまたは検索で確認します。

## 4. 統合手順

### 4.1 推奨する順序

**`feat/content` → `feat/events` → `feat/community` → `feat/mcp`** を推奨します。データベース移行の番号順（018〜019、020〜021、022〜023、024）と一致し、他の3機能を利用する MCP を最後に接続できます。

1. 4ブランチの最新を `git fetch` で取得します（第6節）。
2. Capability の基盤を作成します（第3節）。`origin/main` から切り離した統合用作業ツリーを作り、そこで進めます。
3. 統合用ブランチに上記の順でマージし、各段階で競合を解決します。最初の2ブランチをまとめた時点で共通ファイルを統一すると、後続の作業が容易になります。
4. `npm install` で `package-lock.json` を再整合させ、その後 `npm ci` で確認します。
5. 新機能の権限判定を Capability に変換し、MCP の機能別ツールを接続します。
6. 第2節の残作業と第5節の共通条件を満たしてから、`main` に反映します。

最初に入れるブランチが `feat/content` でも `feat/events` でも競合の内容は同じでした。MCP を先に入れる順序の一部では、競合が延べ1件増えました。

### 4.2 試験マージで確認した競合

`/workspace/ospo-wt/trial-merge` を `origin/main` から切り離した状態で作成し、4ブランチを実際にマージしました。後続の競合を調べるため、競合ファイルは一時的に既存側の内容にして次へ進めています。したがって、正しい解消内容になるとは限らず、実際に両方の変更を残した場合は競合が多少変わる可能性があります。作業後、この試用作業ツリーは削除しました。

競合は**16ファイル、延べ23件**です。24通りの順序を `git merge-tree` でも調べましたが、競合したファイルの集合は同じ16ファイルでした。各ブランチを単独で `origin/main` にマージする場合は競合しません（Capability の変更を先に行うと、その分の競合が増える可能性があります）。

| 段階 | 競合数 | ファイル |
| --- | --- | --- |
| 1. `feat/content` | 0 | なし |
| 2. `feat/events` | 3 | `config/plugins.yaml`、`src/server/features.ts`、`tests/route-sweep.test.ts` |
| 3. `feat/community` | 12 | `app/globals.css`、`app/page.tsx`、`components/shell.tsx`、`config/plugins.yaml`、`src/demo/seed.ts`、`src/demo/shell.tsx`、`src/demo/store.tsx`、`src/demo/views-core.tsx`、`src/server/features.ts`、`src/shared/messages.ts`、`src/shared/navigation.ts`、`tests/route-sweep.test.ts` |
| 4. `feat/mcp` | 8 | `app/account/page.tsx`、`app/globals.css`、`config/plugins.yaml`、`package-lock.json`、`package.json`、`src/demo/views-catalog.tsx`、`src/server/features.ts`、`tests/route-sweep.test.ts` |

Git が自動で統合した共有ファイルも、内容を確認してください。`src/server/jobs.ts`（content・events）、`tests/helpers.ts`（events・mcp）、`components/icons.tsx`（content・community）、`README.md`、`docs/user-guide.md`、`docs/admin-guide.md`、`docs/en/user-guide.md`、`docs/en/admin-guide.md`（events・mcp）です。events は `src/shared/event-messages.ts`、MCP は `src/shared/mcp-messages.ts` に文言を分けているため、`src/shared/messages.ts` を変更しているのは content と community の2ブランチだけです。

### 4.3 共通ファイルの統一

| ファイル | 解消方法 |
| --- | --- |
| `src/server/features.ts` | MCP 版を土台に1つへまとめます。キーは `blog`、`library`、`cfp`、`community`、`mcp`。MCP 版の `featureEnabled`、`loadFeatureFlags`、`readFeatureFlags`、`mcpEnabled` に加え、community の `requireFeature` を残します。events の `featureFlags`、community の `featuresFrom`・`loadFeatures` は利用箇所がなければ削除できます。`FeatureKey` は全キーをまとめた型にします。 |
| `config/plugins.yaml` | 1つの `features:` に、`blog: true`、`library: true`、`cfp: true`、`community: true`、`mcp: false` を記載します。MCP は未記載・読み込み失敗・不正値でも必ず無効にします。content・community・events の単独実装では未記載の機能を有効と扱うため、それらの版をそのまま採用してはいけません。 |
| `src/shared/navigation.ts` と両 `shell.tsx` | 第4引数を共通の機能フラグ型（`blog`、`library`、`cfp`、`community`、`mcp`）にまとめ、Capability による表示判定へ変更します。community は `mobileTabs` にも第4引数を追加しています。 |
| `tests/route-sweep.test.ts` | MCP 版の動的な移行一覧を採用しつつ、018〜026 がすべて含まれることを明示的に検証するテストも残すと、移行ファイルの欠落に気づけます。新しい画面と API も追加します。 |
| `package.json`、`package-lock.json` | 依存関係とテスト一覧を両方残します。ロックファイルは片方を選ばず、統合後に再生成します。 |
| `src/server/jobs.ts` | `blog-mail` と `cfp-reminder-sweep` の両方を残します。 |
| `src/demo/` | 保存データの読み込み、初期化、ナビゲーションで全機能を扱います。content は別の保存キーを使っています。 |
| 第三者通知 | 統合と依存関係のインストール後に `npm run licenses:generate` を実行します。 |

`mcpEnabled` には、`OSPO_FEATURES="mcp=on"` でファイル設定を上書きするテスト用の処理があります。統合後もこの上書きを残すか、本番では無効にするかを決めて文書化してください。

### 4.4 データベース移行番号

| 番号 | 内容 |
| --- | --- |
| 001〜017 | 現在の `main` |
| 018〜019 | `018_articles.sql`、`019_blog_mail.sql` |
| 020〜021 | `020_event_catalog.sql`、`021_cfp_drafts.sql` |
| 022〜023 | `022_community.sql`、`023_community_reports.sql` |
| 024 | `024_mcp_tokens.sql` |
| 025 | Capability の基盤（提案） |
| 026 | MCP トークンの Capability（提案） |

既存の番号に重複はないため、番号は変更しないでください。`scripts/migrate.mjs` はファイル名で適用済みかを記録します。試験マージした 001〜024 は、新規データベース、017 までのデータベースからの更新、024 を先に適用したデータベースの3通りすべてで適用でき、外部キー違反もありませんでした。適用後に番号やファイル名を変えると再実行されるため、公開後は新しいファイルを追加してください。

## 5. 共通の完了条件

- [ ] **画面**：Apple の Human Interface Guidelines に沿ったデザインとし、ライトモードとダークモードの両方に対応します。スマートフォンと PC で、それぞれに適したレイアウトにします。
- [ ] **言語**：日本語と英語を切り替えられるようにします。日本語は敬体で書きます。文書とデモの両方を確認します。
- [ ] **表示名**：デモの人物名はローマ字にします。UI に「マフマフ」を表示しません。
- [ ] **説明方法**：主にアイコンとレイアウトで操作がわかるようにし、用語の説明は `InfoTip` のチップ（ホバー、スマートフォンではタップ）にします。
- [ ] **権限**：サーバー側で Capability を確認し、機能スイッチがオフの場合は画面・API・ジョブ・MCP でも利用できないようにします。
- [ ] **テストとビルド**：`npm run typecheck`、`npm test`、`npm run build`、`node scripts/build-docs.mjs`（静的デモを含む）を順番に実行します。新しいテストは `package.json` の `test` に登録します。
- [ ] **運用構成**：特定のクラウドに依存しない1台の VM で動かします。Docker、SQLite（WAL）、Litestream、Caddy を使い、AWS Lightsail は Linux VM の一例としてのみ記載します。新機能のために別サービスを必須にしないでください。
- [ ] **ライセンス**：コードは Apache-2.0、文書（`docs/`）は CC BY 4.0 です。REUSE 3.3 に準拠し、`reuse lint` を通します（この環境では `/workspace/.reuse-venv/bin/reuse`）。SPDX ヘッダーは `SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>` と、対応する `SPDX-License-Identifier` を記載します。新しい依存関係は `npm run licenses:generate` で第三者通知に反映します。
- [ ] **反映**：移行前にデータベースをバックアップし、`main` へは強制プッシュを使わずに通常のプッシュで反映します。
- [ ] **公開確認**：GitHub の **Deploy documentation** ワークフロー（`.github/workflows/pages.yml`）の成功を確認します。公開デモを日本語と英語、スマートフォンと PC で開き、HTTP エラー、JavaScript エラー、404 がないことを確認します。

## 6. 既知のリスク・注意点

- **未統合のブランチ**：4ブランチは GitHub にプッシュ済みですが、`main` には未統合です。作業を始めるときは `git fetch` してから各ブランチをチェックアウトしてください。
- **ライセンステスト**：`tests/licenses.test.ts` は以前から、ローカルに `@emnapi/runtime` と `@img/sharp-wasm32` がないために失敗することがあり、今回も content・events・community で再現しました。第三者通知を再生成するときは、未インストールの任意パッケージを誤って削除しないでください。
- **テストの並行実行**：`tests/route-sweep.test.ts` は固定ポート（3461、3462、3464 など）と `/tmp/ospo-*` の固定データベースを使います。複数の作業ツリーでは、順番にテストしてください。実行時は不要な `OSPO_DB_PATH` を解除します。
- **静的デモと公開**：Deploy documentation は `main` へのプッシュで実行され、`node scripts/build-docs.mjs` を動かします。events の CSS 問題を直す前に公開すると、公開処理が失敗する可能性があります。
- **MCP の既定値**：機能フラグを統合する際に、MCP が既定で有効にならないようにしてください。
- **メール**：検証では疑似送信またはテスト用 SMTP を使い、実際の利用者へ送らないでください。
- **権限の変化**：Capability への移行により、全利用者に基本権限が付与されるため、利用者に見える動作が変わります。管理者の承認権限は変わりません（第3.4節）。
- **対象外**：ホストされているコピー `ospo-portal.apps.grok.bot` は、今回の作業の対象外です。
- **未確認事項**：統合後のコード全体のビルドとテスト、各機能のブラウザー表示、実際のメール送信、外部 MCP クライアントからの接続、コンテナーのビルドは行っていません。試験マージは競合を正しく解消していないためです。

## 7. 推奨する次の一手

1. **Capability ベースの権限基盤を実装する。** カタログ、既定ロール、025 の移行、既存機能とワークフローの変換、管理画面を作ります。管理者の承認権限は残します（第3.4節）。
2. **統合用ブランチに4機能を、content → events → community → MCP の順でマージする。** 機能フラグとナビゲーションを統一し、events の静的デモビルドを修正します。
3. **新機能を Capability に変換し、MCP の機能別ツールを接続する。** 026 を追加し、MCP は既定で無効のままにします。
4. **不足しているテスト、日英の文書、第三者通知を補い、コミュニティの表示を確認する。**
5. **全検証を通してから `main` へ通常のプッシュで反映し、Deploy documentation と公開デモを確認する。**
