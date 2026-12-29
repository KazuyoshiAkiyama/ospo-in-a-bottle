<!-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> -->
<!-- SPDX-License-Identifier: CC-BY-4.0 -->

# セットアップガイド

この文書は、OSPO in a Bottle を1台の VM に導入する手順です。構成は Docker の `node:22-alpine`、SQLite の WAL、Litestream、Caddy です。

扱わない範囲は、画面の操作と、管理者の日常運用です。操作は利用者ガイド、運用は管理者ガイドを参照してください。

## 前提

導入には、Linux の VM、Docker、Docker Compose が必要です。OSPO in a Bottle は特定のクラウドに依存せず、任意の Linux VM（オンプレミス、社内サーバー、各種クラウドの VPS など）で同じ手順を使えます。AWS Lightsail は、そうした VM の一例にすぎません。公開する場合は、ホスト名の DNS と、80 番および 443 番の到達も必要です。

データはホストの `./data` に保存します。SQLite のファイルは `./data/ospo.sqlite` です。アプリのコンテナ内では `/data/ospo.sqlite` を使います。

本番ではデモモードを切ります。`OSPO_DEMO_MODE` と `OSPO_SEED_DEMO` は `false` にします。

## リポジトリの配置

1. VM に Docker と Compose をインストールします。
2. リポジトリを VM に置きます。
3. `.env.example` を `.env` にコピーします。

`.env` には秘密の値だけを書きます。リポジトリにはコミットしません。

## 公開名の設定

1. `.env` の `OSPO_SITE` に公開ホスト名を書きます。
2. DNS の A レコードをこの VM に向けます。
3. `APP_BASE_URL` に `https://` で始まる公開 URL を書きます。

`APP_BASE_URL` が `https://` のとき、セッション Cookie に Secure が付きます。メール本文のリンクにも、この URL を使います。

## 認証の設定

認証は `config/auth.yaml` の `provider` で選択します。ローカル確認は `dev`、本番は `oidc` です。

### ローカル認証

1. `config/auth.yaml` の `provider` を `dev` のままにします。
2. パスワードログインを使う場合は、`DEV_LOGIN_PASSWORD` を設定します。

`provider` が `dev` で、`DEV_LOGIN_PASSWORD` があるとき、登録済みのメールアドレスとパスワードでログインできます。値が空なら、デモ利用者のパスワードログインは使えません。デモモードがオンのときだけ、名前を選ぶログインも表示されます。OIDC ではパスワードログインを使いません。

### OIDC

1. `config/auth.yaml` の `provider` を `oidc` にします。
2. `issuer` と `clientId` に IdP の値を書きます。
3. クライアントシークレットを環境変数 `OIDC_CLIENT_SECRET` に設定します。

リダイレクト URL は `/api/auth/oidc/callback` です。`provider` が `oidc` のあいだは、値が空でも開発用の名前ログインには戻りません。OIDC でログインできるのは、あらかじめ登録したメールアドレスだけです。

## 初期管理者

空のデータベースで最初の管理者を作る方法は、次のいずれかです。

| 方法 | 使う値 | 結果 |
| --- | --- | --- |
| 起動時の作成 | `OSPO_BOOTSTRAP_ADMIN_EMAIL` と任意の `OSPO_BOOTSTRAP_ADMIN_NAME` | 利用者がいないときだけ、そのメールの管理者を作ります |
| 公開先のサインイン | `OSPO_ADMIN_EMAILS` または `OSPO_ADMIN_SUBS` | 一致した人に管理者ロールを付けます |

`OSPO_ADMIN_EMAILS` と `OSPO_ADMIN_SUBS` はカンマ区切りです。どちらも空なら、既に管理者ロールを持つ人だけが管理者のままです。

OIDC を使う場合は、管理者のメールアドレスを先に登録しておきます。登録は、起動後に管理者のアカウント管理画面から行えます。

## 機能の切り替え

`config/plugins.yaml` の `features` で、機能ごとに `true` か `false` を書きます。

| 名前 | 機能 | 書かない場合 |
| --- | --- | --- |
| `blog` | ブログとメール配信 | 有効 |
| `library` | ライブラリ | 有効 |
| `cfp` | CFP の下書きと締切のお知らせ | 有効 |
| `community` | コミュニティ | 有効 |
| `mcp` | MCP サーバー | 無効 |

無効にした機能は、メニューと画面から消え、API も 404 を返します。保存済みのデータは残ります。`config/` はコンテナのイメージに含まれるため、変更は「起動」のコマンドでイメージを作り直すと反映されます。

環境変数 `OSPO_FEATURES` は、テストと開発でだけファイルの値を上書きします。例えば `OSPO_FEATURES="mcp=on,blog=off"` と書きます。本番のビルドでは無視されます。

## SMTP メール通知

通知の実装は `config/plugins.yaml` の `notifier` です。`log` は画面のお知らせだけを保存します。`smtp` はお知らせを保存したうえで、メールも送ります。

1. `config/plugins.yaml` の `notifier` を `smtp` にします。
2. `.env` に SMTP の値を設定します。
3. `APP_BASE_URL` を設定します。

| 名前 | 意味 |
| --- | --- |
| `SMTP_HOST` | SMTP サーバーのホスト名 |
| `SMTP_PORT` | ポート。未設定なら `587` |
| `SMTP_SECURE` | `true` なら TLS で接続します |
| `SMTP_USER` | 認証の利用者名。空なら認証しません |
| `SMTP_PASS` | 認証のパスワード |
| `SMTP_FROM` | 送信元アドレス |
| `APP_BASE_URL` | 本文に付ける画面リンクの基底 URL |

`SMTP_PASS` はログにも画面にも表示しません。SMTP が未設定でも、申請と承認と画面のお知らせは止まりません。

ブログのメール配信にも、この設定が必要です。`notifier` が `smtp` で、`SMTP_HOST` と `SMTP_FROM` がある場合だけ送ります。記事と配信停止のリンクは `APP_BASE_URL` から作るため、利用者が開ける公開 URL を設定します。

## MCP サーバー

MCP サーバーは Next.js アプリの `/api/mcp` で動きます。別のサービスは要りません。プロトコルは MCP の Streamable HTTP で、2026-07-28 版と、`initialize` を使う 2025 年版のクライアントの両方に応答します。

1. `config/plugins.yaml` の `features.mcp` を `true` にします。
2. `APP_BASE_URL` にポータルの公開 URL を設定します。アカウント画面の設定例と、Origin の確認に使います。
3. イメージを作り直して、アプリを起動します。

無効のときは、アカウント画面にトークンの欄が出ず、`/api/mcp` とトークンの API は 404 を返します。

| 名前 | 意味 |
| --- | --- |
| `OSPO_MCP_ALLOWED_ORIGINS` | Origin ヘッダーを付けてくるブラウザー上のクライアントを追加で許可する場合の、カンマ区切りの URL。`APP_BASE_URL` の Origin はつねに許可します |
| `OSPO_MCP_RATE_LIMIT` | トークン 1 個あたり 1 分間のリクエスト数。未設定なら `120` |
| `OSPO_MCP_WRITE_RATE_LIMIT` | トークン 1 個あたり 1 分間の書き込み回数。未設定なら `20` |
| `OSPO_MCP_AUTH_FAILURE_LIMIT` | 接続元 1 つあたり 1 分間の認証失敗の回数。未設定なら `30` |

`docker-compose.yml` は、これらの変数をアプリに渡しません。値を変える場合は、`app` の `environment` にも追加します。

認証は、利用者が自分で作る個人アクセストークンです。トークンごとに、使える権限を分野別に選びます。`Authorization: Bearer <トークン>` で送ります。OAuth の認可サーバーは含めていません。

動作確認には、公式の MCP クライアントを使う `scripts/mcp-e2e.mjs` があります。`MCP_TOKEN` にトークンを設定して実行します。トークンは表示されません。

## Litestream の複製先

1. 外部へ複製する場合は、`LITESTREAM_BUCKET`、`LITESTREAM_ACCESS_KEY_ID`、`LITESTREAM_SECRET_ACCESS_KEY` を設定します。
2. S3 以外では `LITESTREAM_ENDPOINT` を設定します。
3. path-style が必要な保管先では `LITESTREAM_FORCE_PATH_STYLE=true` にします。

`LITESTREAM_BUCKET` が空のとき、Litestream は `./data/litestream` へ複製します。

## 起動

本番は次のコマンドで起動します。

```bash
docker compose -f docker-compose.yml -f compose.prod.yml up -d --build
```

`compose.prod.yml` はデモを切り、ホストの 3000 番を閉じます。外部へ公開するのは Caddy の 80 番と 443 番です。

ローカル確認だけなら `docker compose up --build` で足ります。デモを使う場合は `make demo` です。

## 確認

起動後に、次を確認します。

1. `https://<OSPO_SITE>/api/health` が 200 を返すことを確認します。
2. ログイン画面が開くことを確認します。
3. OIDC を設定した場合は、開発用の名前ログインが表示されないことを確認します。
4. 管理者で入り、設定画面にアカウント管理が表示されることを確認します。

ヘルスチェックが 200 以外の場合は、`docker compose logs app` を確認します。データディレクトリを消してやり直す場合は、先に Litestream の複製があることを確認してください。
