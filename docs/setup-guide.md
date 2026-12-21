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
