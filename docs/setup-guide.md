<!-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> -->
<!-- SPDX-License-Identifier: CC-BY-4.0 -->

# セットアップガイド

この文書は、OSPO in a Bottle を1台の VM に導入する手順です。構成は Docker の `node:22-alpine`、SQLite の WAL、Litestream、Caddy です。

扱わない範囲は、画面の操作と、管理者の日常運用です。操作は利用者ガイド、運用は管理者ガイドを参照してください。

## 前提

導入には、Linux の VM、Docker、Docker Compose が必要です。OSPO in a Bottle は特定のクラウドに依存せず、任意の Linux VM（オンプレミス、社内サーバー、各種クラウドの VPS など）で同じ手順を使えます。AWS Lightsail は、そうした VM の一例にすぎません。公開する場合は、ホスト名の DNS と、80 番および 443 番の到達も必要です。

データはホストの `./data` に保存します。SQLite のファイルは `./data/ospo.sqlite` です。アプリのコンテナ内では `/data/ospo.sqlite` を使います。

本番ではデモモードを切ります。`OSPO_DEMO_MODE` と `OSPO_SEED_DEMO` は `false` にします。

## 組織のファイルを作る

イメージの `init` コマンドが、compose ファイル、初期値と違う設定、README を出力します。このファイルを組織のリポジトリで管理します。ソースコードの写しは必要ありません。

1. VM に Docker と Compose を入れます。Compose は 2.24 以上が必要です。
2. [リリースの一覧](https://github.com/KazuyoshiAkiyama/ospo-in-a-bottle/releases)から最新の版を選びます。このページのコマンドにある `0.1.0` は、選んだ版の番号に置き換えます。最初の版が公開されるまでは、このリポジトリで `docker build -t ospo:local .` を実行してイメージを作り、次の手順で `ospo:local` を使います。
3. 空のフォルダーで、ファイルを作ります。

   ```bash
   image=ghcr.io/kazuyoshiakiyama/ospo-in-a-bottle:0.1.0
   docker run --rm "$image" init --preset intake --image "$image" | tar -x
   ```

4. 出力された `README.md` の手順に従います。

| 指定 | 意味 |
| --- | --- |
| `--preset intake` | 案内、問い合わせ、コミュニティ |
| `--preset requests` | `intake` に、申請、プロジェクト、資格、研修を加えます |
| `--with`、`--without` | 使うモジュールを足す、または外します。例: `--with events,blog` |
| `--tls auto` | Caddy が公開の認証局から証明書を取得します。初期値です |
| `--tls files` | Caddy が `certs/cert.pem` と `certs/key.pem` を使います |
| `--tls proxy` | Caddy を使いません。組織のリバースプロキシから `127.0.0.1:3000` へ転送します |

データベースの複製先を設定しないと、起動した後に警告が出ます。設定方法は [Litestream の複製先](#litestream-の複製先) にあります。

ファイルを変えたら、`docker compose run --rm --no-deps app check` で確かめます。起動時と同じ方法で設定を読み、誤りをファイル名とともに表示します。綴りの誤りなど、この版にない設定がある場合も失敗します。

## イメージの確認

公開したイメージには、どこで作ったかを示す署名付きの証明と、CPU の種類ごとの SBOM が付いています。SBOM には、イメージに入っている OS パッケージと npm パッケージ、その既知の脆弱性を記載しています。ロックファイルにある npm パッケージも記載しているため、ほかの環境向けで、イメージに入っていないものも含みます。

0.2.0 からは、元のコミットで Git が追跡しているファイルもすべて、ハッシュとともに記載しています。これらは、イメージと同じ名前 `ospo-in-a-bottle` のソースパッケージに属し、そのバージョンはコミットのハッシュです。そのうち、イメージの `/app` の同じ場所にそのまま入っているファイルは、イメージのパッケージにも記載しています。ライセンスは、分かるファイルだけに書いています。

確認には GitHub CLI を使います。

```bash
image=oci://ghcr.io/kazuyoshiakiyama/ospo-in-a-bottle:0.1.0
gh attestation verify "$image" --repo KazuyoshiAkiyama/ospo-in-a-bottle
gh attestation verify "$image" --repo KazuyoshiAkiyama/ospo-in-a-bottle --predicate-type https://spdx.dev/Document/v3.0.1
```

SBOM は SPDX 3 形式で、リリースにも添付しています。深刻度が High か Critical で、修正版がある脆弱性が残っているときは、その版を公開しません。公開した後に見つかる脆弱性もあるため、最新の版は毎日検査し直します。最初のリリースの後は、次のページで結果を確認できます。

- [amd64 の SBOM](https://kazuyoshiakiyama.github.io/ospo-in-a-bottle/sbom/linux-amd64.ja.html)
- [arm64 の SBOM](https://kazuyoshiakiyama.github.io/ospo-in-a-bottle/sbom/linux-arm64.ja.html)

アプリ自身のコードと Node.js 本体は、この検査の対象外です。

## リポジトリから動かす

コードを変える場合などは、このリポジトリの写しから動かすこともできます。

1. リポジトリを VM に置きます。
2. `.env.example` を `.env` にコピーします。

`.env` には秘密の値だけを書きます。`.env` はリポジトリに含めません。

## 設定と案内の変更

設定と案内ページの初期値は、コンテナのイメージに入っています。組織で変える部分だけを `org/` に置きます。イメージを作り直す必要はありません。

| 場所 | 内容 | 初期値との関係 |
| --- | --- | --- |
| `org/config/*.yaml` | 設定 | 書いた値だけが変わります。一覧は全体が置き換わります |
| `org/config/forms/`、`workflows/`、`templates/`、`import-profiles/` | 申請のフォームと承認の経路、書き出しと取り込みの様式 | 同じ名前のファイルの全体が置き換わります。`templates/export.yaml` は、書いた値だけが変わります |
| `org/content/ja/`、`org/content/en/` | 案内ページの Markdown | 同じ名前のページの全体が置き換わります |

使えるファイル名と設定の名前は、リポジトリの `config/` と `content/` で確認できます。

設定を変えたら、アプリを再起動します。再起動するまで、変更は反映されません。誤りや、アプリが読まないファイルがある場合、アプリは起動せず、理由がログに出ます。

文字の値は引用符で囲みます。`#` で始まる色の値は、引用符がないと YAML のコメントになります。

```bash
docker compose restart app
docker compose logs app
```

承認の要否などの値（`settings.yaml`）とロール（`roles.yaml`）は、管理画面で変更します。`org/config/` に置くと、アプリは起動しません。

### 名前と色

`org/config/site.yaml` に書きます。

```yaml
name:
  ja: 例社 OSPO
  en: Example OSPO
accent:
  light: "#7a1fa2"
  dark: "#ffb300"
```

`accent` はリンクとボタンの色です。背景との差が小さく文字を読みにくい色は、エラーになります。

### 案内ページ

案内ページは、申請が必要な条件や会社のポリシーを社員に伝えるページです。初期値は一般的な内容なので、公開する前に、少なくとも次の項目を自社の内容に書き換えます。

- `00-index.md`: OSPO の担当者と、連絡できる時間
- `10-use.md` から `40-events.md`: 申請が必要な条件と、処理にかかる日数の目安
- `50-policy.md`: 会社のオープンソースポリシー
- `70-cla.md`: 締結した CLA の一覧

例えばポリシーを変えるときは、`org/content/ja/50-policy.md` を作ります。最初の行の `# ` に続く文字が、ページの題名になります。ファイルを追加すると、ページが増えます。ファイル名には、`35-patents.md` のように、小文字の英字、数字、ハイフンを使います。並び順は、先頭の数字で決まります。空のファイルを置くと、その初期ページは表示されません。

片方の言語だけを置いた場合は、もう片方の言語でも同じページを表示します。初期値の古い内容が残らないようにするためです。Markdown の変更は、再起動しなくても反映されます。

## 公開名の設定

1. 公開ホスト名の DNS の A レコードをこの VM に向けます。
2. `.env` の `APP_BASE_URL` に、`https://ospo.example.com` のような公開 URL を書きます。末尾にスラッシュやパスを付けません。
3. リポジトリから動かす場合は、`OSPO_SITE` にも公開ホスト名を書きます。`init` が出力したファイルでは使いません。

`APP_BASE_URL` が `https://` のとき、セッション Cookie に Secure が付きます。メール本文のリンクにも、この URL を使います。

## 認証の設定

認証は `auth.yaml` の `provider` で選択します。ローカル確認は `dev`、本番は `oidc` です。

### ローカル認証

1. `provider` を、初期値の `dev` のままにします。
2. パスワードログインを使う場合は、`DEV_LOGIN_PASSWORD` を設定します。

`provider` が `dev` で、`DEV_LOGIN_PASSWORD` があるとき、登録済みのメールアドレスとパスワードでログインできます。値が空なら、デモ利用者のパスワードログインは使えません。デモモードがオンのときだけ、名前を選ぶログインも表示されます。OIDC ではパスワードログインを使いません。

### OIDC

1. `org/config/auth.yaml` を作り、`provider` を `oidc` にします。
2. `oidc` の下の `issuer` と `clientId` に IdP の値を書きます。
3. クライアントシークレットを環境変数 `OIDC_CLIENT_SECRET` に設定します。

リダイレクト URL は `/api/auth/oidc/callback` です。値が空のとき、シークレットがないとき、IdP が続けて3回応答しないとき、アプリは起動しません。理由はログに出ます。開発用のログインには戻りません。`org/config/auth.yaml` を必ず作り、`provider` を書きます。このファイルがないと、デモモードか `DEV_LOGIN_PASSWORD` を使う場合を除いて、コンテナは起動しません。

社員を最初のログインで自動登録する場合は、`allowedDomains` に会社のメールドメインを書きます。例えば `allowedDomains: [example.com]` と書きます。自動登録した利用者が持つのは、基本の権限だけです。一覧が空のときは、登録済みのメールアドレスの利用者だけがログインできます。

メールアドレスは、IdP が確認したものだけを受け付けます。IdP ごとの条件は次のとおりです。

| IdP | 条件 |
| --- | --- |
| Google | Google Workspace のアカウントでログインします。所属ドメインは `hd` クレームで判断します |
| Microsoft Entra ID | アプリの登録で、ID トークンのオプションの要求に `email` と `xms_edov` を追加します。Entra ID は `email_verified` を送りません |
| その他 | ID トークンか userinfo で `email_verified` を `true` にして送ります |

最初にログインしたときに、IdP のアカウントと利用者が結び付きます。その後は、メールアドレスではなく、このアカウントで利用者を識別します。

## 初期管理者

空のデータベースでは、起動の前に `.env` で次の値を設定します。利用者がいないときだけ、そのメールアドレスの管理者を作ります。

| 変数 | 内容 |
| --- | --- |
| `OSPO_BOOTSTRAP_ADMIN_EMAIL` | 最初の管理者のメールアドレス |
| `OSPO_BOOTSTRAP_ADMIN_NAME` | 表示名。省略できます |

OIDC を使う場合は、`OSPO_BOOTSTRAP_ADMIN_EMAIL` に、IdP で使うメールアドレスを設定します。

## 使うモジュールを選ぶ

`org/config/plugins.yaml` の `modules` で、モジュールごとに `true` か `false` を書きます。書かないモジュールは初期値に従います。

| 名前 | 内容 | 初期値 |
| --- | --- | --- |
| `requests` | 申請、プロジェクト、資格、研修 | 有効 |
| `events` | イベント、登壇、協賛。`requests` が必要です | 有効 |
| `cfp` | CFP の下書きと締切のお知らせ。`events` が必要です | 有効 |
| `blog` | ブログとメール配信 | 有効 |
| `library` | ライブラリ | 有効 |
| `community` | コミュニティ | 有効 |
| `amounts` | 金額 | 有効 |
| `mcp` | MCP サーバー | 無効 |

案内、問い合わせ、アカウント、設定は、つねに使えます。

無効にしたモジュールは、メニューと画面から消えます。ページと API は 404 を返し、定期処理と MCP のツールも止まります。保存済みのデータと付与した権限は残り、有効に戻すとまた使えます。変更は、アプリを再起動すると反映されます。

テストと開発では、環境変数 `OSPO_MODULES` がファイルの値を上書きします。例えば `OSPO_MODULES="mcp=on,blog=off"` と書きます。本番のビルドでは無視されます。

## SMTP メール通知

通知の実装は `org/config/plugins.yaml` の `adapters.notifier` です。`log` は画面のお知らせだけを保存します。`smtp` はお知らせを保存したうえで、メールも送ります。

1. `org/config/plugins.yaml` の `adapters.notifier` を `smtp` にします。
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

1. `org/config/plugins.yaml` の `modules.mcp` を `true` にします。
2. `APP_BASE_URL` にポータルの公開 URL を設定します。アカウント画面の設定例と、Origin の確認に使います。
3. アプリを再起動します。

無効のときは、アカウント画面にトークンの欄が出ず、`/api/mcp` とトークンの API は 404 を返します。

| 名前 | 意味 |
| --- | --- |
| `OSPO_MCP_ALLOWED_ORIGINS` | Origin ヘッダーを付けてくるブラウザー上のクライアントを追加で許可する場合の、カンマ区切りの URL。`APP_BASE_URL` の Origin はつねに許可します |
| `OSPO_MCP_RATE_LIMIT` | トークン 1 個あたり 1 分間のリクエスト数。未設定なら `120` |
| `OSPO_MCP_WRITE_RATE_LIMIT` | トークン 1 個あたり 1 分間の書き込み回数。未設定なら `20` |
| `OSPO_MCP_AUTH_FAILURE_LIMIT` | 接続元 1 つあたり 1 分間の認証失敗の回数。未設定なら `30` |

値を変える場合は、`.env` に書きます。

認証は、利用者が自分で作る個人アクセストークンです。トークンごとに、使える権限を分野別に選びます。`Authorization: Bearer <トークン>` で送ります。OAuth の認可サーバーは含めていません。

動作確認には、公式の MCP クライアントを使う `scripts/mcp-e2e.mjs` があります。`MCP_TOKEN` にトークンを設定して実行します。トークンは表示されません。

## Litestream の複製先

次のどちらかを `.env` に設定します。設定がなくても起動しますが、複製先はデータベースと同じディスクの `./data/litestream` になり、ディスクが壊れると両方を失います。このときは、`litestream` コンテナのログと設定画面に警告が出ます。

- オブジェクトストレージ: `LITESTREAM_BUCKET`、`LITESTREAM_ACCESS_KEY_ID`、`LITESTREAM_SECRET_ACCESS_KEY` を設定します。S3 以外では `LITESTREAM_ENDPOINT` も設定します。path-style が必要な保管先では `LITESTREAM_FORCE_PATH_STYLE=true` にします。
- 別のディスクのフォルダー: `OSPO_BACKUP_DIR` に、別のディスクか NAS をマウントしたフォルダーを設定します。同じディスクの別のパーティションでは、ディスクの故障で両方を失います。アプリはこの状態を見分けられず、警告を出しません。

現在の複製先は、設定画面の「バックアップ」に表示されます。

年度の写しと監査ダイジェストは、保管先が `local-dir` のとき、データベースの中にも保存されます。そのため、Litestream の複製に含まれます。

## 通貨と為替レート

自国通貨と、為替レートの取得元を設定します。標準は日本円と Frankfurter です。変更するときは `org/config/exchange.yaml` を作ります。

```yaml
homeCurrency: JPY
rateSource: frankfurter
```

| `rateSource` | レートの取得元 | 接続先 |
| --- | --- | --- |
| `frankfurter` | 各国の中央銀行が公表したレート | `api.frankfurter.dev` |
| `ecb` | 欧州中央銀行の参照レート | `www.ecb.europa.eu` |
| `table` | 自社で用意した表 | `rateTableUrl` に書いた URL |
| `manual` | 自動では取得せず、手で入力する | なし |

外部へ接続するのは、自国通貨以外の支払いを記録するときだけです。`frankfurter` へ送るのは通貨の組み合わせと日付だけで、返るのは1単位あたりのレートです。`ecb` と `table` では、表のファイル全体を取得します。どの取得元にも、支払いの金額は送りません。

`table` を使用する場合は、`date`、`currency`、`rate` の列を持つ CSV を用意します。`rate` には、1単位あたりの自国通貨の額を書きます。

```csv
date,currency,rate
2026-12-30,USD,156.20
```

自国通貨を後から変更しても、記録済みの金額は元の通貨のまま残り、合計には含まれません。

## 申請の資料の上限

申請に付ける資料の上限は、1ファイル 100 MB です。変更する場合は、`.env` の `OSPO_APPLICATION_MAX_FILE_MB` に MB 単位で書きます。資料は研修のファイルと同じ場所に保存され、同じ方法で複製されます。

## 外部サービスの設定

次の値は、使う場合だけ `.env` に設定します。

| 名前 | 意味 |
| --- | --- |
| `GITHUB_TOKEN` | プロジェクトの指標を GitHub から取得するためのトークン。未設定のときは、1 時間に 60 回までに制限されます |
| `AZURE_STORAGE_ACCOUNT` | `archive` が `azure-blob` のときのストレージアカウント |
| `AZURE_CLIENT_ID` | Azure のマネージド ID が複数あるときに使う ID |
| `SHAREPOINT_SITE_ID`、`SHAREPOINT_DRIVE_ID` | `archive` が `sharepoint` のときの保管先 |

`azure-blob` を使う場合は、Azure で次の準備をします。アプリはコンテナを作りません。

1. アプリを動かす VM のマネージド ID に、ストレージアカウントの「ストレージ BLOB データ共同作成者」ロールを割り当てます。
2. 年度ごとに、`archive-fy2026` のような名前のコンテナを作ります。
3. 保管物の変更と削除を防ぐ場合は、コンテナに時間ベースの保持ポリシーを設定します。

## 起動

`init` を使った場合は、`docker compose up -d` を実行します。リポジトリから動かす場合は、本番を次のコマンドで起動します。

```bash
docker compose -f docker-compose.yml -f compose.prod.yml up -d --build
```

`compose.prod.yml` はデモを切り、ホストの 3000 番を閉じます。外部へ公開するのは Caddy の 80 番と 443 番です。

ローカル確認だけなら `docker compose up --build` で足ります。デモを使う場合は `make demo` です。

## 確認

起動後に、次を確認します。

1. `<APP_BASE_URL>/api/health` が 200 を返すことを確認します。
2. ログイン画面が開くことを確認します。
3. OIDC を設定した場合は、開発用の名前ログインが表示されないことを確認します。
4. 管理者で入り、設定画面にアカウント管理が表示されることを確認します。

ヘルスチェックが 200 以外の場合は、`docker compose logs app` を確認します。設定ファイルに誤りがあるとアプリは起動せず、誤りのあるファイルの名前がログに出ます。データディレクトリを消してやり直す場合は、先に Litestream の複製があることを確認してください。
