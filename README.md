<!-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# OSPO in a Bottle

オープンソース窓口（OSPO）の申請ポータルです。貢献申請と公開申請を、上長・OSPO・法務の順に処理します。事前審査、資格、研修、問い合わせ、イベント、金額の取込、年度の写し、プロジェクト指標までを、1台のアプリと SQLite で扱います。予算の管理はしません。

導入、利用、運用の手順は次の文書にあります。

- [セットアップガイド](docs/setup-guide.md)
- [利用者ガイド](docs/user-guide.md)
- [管理者ガイド](docs/admin-guide.md)
- [文書サイトの入口](docs/index.md)

## ローカルですぐ動かす

Docker と Make があれば、デモはこれだけです。

```bash
make demo
```

`make demo` はデモモードとデモデータの投入を明示して起動します。データは `./data/ospo.sqlite` です。ブラウザで <http://localhost:3000> を開きます。Caddy を通すときは <http://localhost> です。

デモを使わない起動は、`.env.example` を `.env` にコピーして `docker compose up --build` です。この起動ではデモモードはオフで、空のデータベースにデモの利用者は入りません。

止めるときは `docker compose down` です。`./data` は残ります。最初からやり直すときは、止めたあと `./data` の中身を消します。

公開デモのディスクは再起動で消えます。アプリの置き場に書けないときは `/tmp/ospo/ospo.sqlite` を使います。デモモードがオンなら、起動時にデモデータを入れ直します。`DATABASE_URL` は使いません。

## デモの入り方

`make demo` のときだけ、画面に「デモモード」と出ます。ログイン画面で名前を選ぶと、そのロールで入れます。管理者として入ったときだけ、画面上部でデモの利用者へ切り替え、自分の管理者に戻れます。管理者以外は切り替えられません。自分の申請を自分で判断したときは、止めずに警告だけ出します。

| 名前 | ロール | メール |
| --- | --- | --- |
| Misaki Tanaka | 申請者 | tanaka@example.com |
| Sho Suzuki | 上長 | suzuki@example.com |
| Ren Sato | OSPO | sato@example.com |
| Aoi Takahashi | 法務 | takahashi@example.com |
| Ichiro Yamada | 管理者 | yamada@example.com |

パスワードログインを使うときは、`DEV_LOGIN_PASSWORD` を設定します。空のときは、デモ利用者のパスワードログインは使えません。名前を選ぶログインは、デモモードのときだけ使えます。

この名前ログインは開発用です。`config/auth.yaml` の `provider` はローカルでは `dev` のままです。本番の単一 VM では `provider: oidc` にします。`issuer` と `clientId` は IdP の値です。クライアントシークレットは環境変数 `OIDC_CLIENT_SECRET` だけに置きます。`provider` が `oidc` のあいだは、値が空でも開発用の名前ログインには戻りません。リダイレクトURLは `/api/auth/oidc/callback` で、公開時の基底URLは `APP_BASE_URL` です。登録済みのメールアドレスだけが入れます。

出荷時の `config/settings.yaml` は `demoMode: false` です。デモモードを出すのは `OSPO_DEMO_MODE=true` のときだけです。デモの利用者と申請を入れるのは `OSPO_SEED_DEMO=true` のときだけです。既に利用者がいるデータベースは、投入処理が書き換えません。

## 申請の流れ

1. 申請者として「新しい申請」から貢献申請か公開申請を作り、下書き保存または申請します。
2. 上長が承認、差戻し、却下のいずれかをします。
3. OSPO が同じように判断します。
4. 公開申請は法務審査のあと完了します。貢献申請は初期設定では OSPO の承認で完了します。

差戻しは同じ申請の新しい版を作ります。申請者が直して再申請すると、変更点が詳細画面に出ます。古いロックのまま二重に承認することはできません。

デモデータには、下書き・各審査中・差戻し・完了・参照のみの旧年度が入っています。公開申請と、初めての貢献申請は、OSPO が登録した必須研修の受講記録がないと提出できません。有効な貢献者資格がある初回の貢献は、研修を免除します。

事前承認のプロジェクトと有効な資格があれば、範囲内の貢献は申請ではなく届け出です。条件を満たさないときは、内容を引き継いだ貢献申請の下書きに切り替わります。貢献禁止のプロジェクトは、禁止の理由を出して提出を止めます。問い合わせは OSPO が申請の下書きに変換できます。下書きの申請者は依頼者で、変換した人は監査ログに残ります。参加・登壇・スポンサーも同じ窓口です。開発者がイベントの登録を申請し、OSPO が公開します。法務へ回すかは OSPO が申請ごとに決めます。スポンサーと展示だけ、設定で最初から法務必須にもできます。承認のあと、申請者が事後報告を書くと完了します。

## 金額

OSPO が手入力するか、CSV で取り込みます。画面の「サンプル」が `samples/sponsor-amounts.csv` です。列名は `config/import-profiles/default.yaml` で対応づけます。日本語の列名でも英語の列名でも読めます。

1行でもエラーがあると、ファイル全体を取り込みません。同じ内容のファイルは警告になり、理由を書いたうえで「置き換え」か「追加」を選びます。その理由は履歴に残ります。各金額には出典と取込日時が付きます。

`samples/sponsor-amounts-errors.csv` は、エラーで全体が拒否される例です。

## 年度

初期値は4月始まり、保持5年、デモモードはオフです。いまの年度から5年分は更新でき、それより前は消さずに参照のみになります。変更は管理者の設定画面から行い、以降の新しい申請に反映されます。初期値のファイルは `config/settings.yaml` です。初回起動のときだけデータベースにコピーされます。

## 設定で変える

コードを変えずに `config/` を差し替えます。

- `config/workflows/*.yaml` … 状態と遷移。`guard` は名前付きで、`managerRequired`、`managerSkipped`、`legalRequired`、`legalSkipped`、`always` です。式は書きません。`label` は申請種別の表示名です。
- `config/forms/*.json` … JSON Schema と画面のラベル。`label`、`placeholder`、`help`、選択肢の `label` を置けます。
- `config/settings.yaml` … 保持年数、年度の開始月、承認の要否、研修、事前審査、イベント。
- `config/import-profiles/default.yaml` … CSVの列名。
- `config/templates/` … 書き出しの Excel と Word。列と見出しは `export.yaml` です。
- `config/project-insight.yaml` … 指標の取得先、しきい値、キャッシュ、上限、再試行。
- `config/project-review.yaml` … 注意を再審査にするかどうか。
- `config/plugins.yaml` … 通知は `log` または `smtp`。年度の写しの保管先は `archive` です。
- `config/auth.yaml` … 開発は `dev`。本番は `oidc` です。

申請を作った時点の経路とフォームは、その申請に写して保存します。あとからファイルを変えても、進行中の申請は変わりません。

## 表示言語

画面右上の `JA / EN` で日本語と英語を切り替えます。選んだ言語は Cookie `ospo_lang` とブラウザの localStorage に残り、再読み込みしても続きます。初期値は日本語です。

ワークフローの `label` と、フォームの `label` / `placeholder` / `help` / 選択肢の `label` は、次のどちらかで書けます。

```yaml
label: 公開申請
```

```yaml
label:
  ja: 公開申請
  en: Publication request
```

片方だけのマップも読めます。その言語が空なら、もう一方を出します。文字列だけの組織設定も、これまでどおり動きます。画面の固定文言はアプリ側の辞書です。書き出しとサーバーの検証メッセージは日本語のままです。

## 差し替え口

通知、保管先、指標、リポジトリ参照の差し込み口は `src/plugins/types.ts` にあります。

- 通知は `config/plugins.yaml` の `notifier` です。同梱は `log` と `smtp` です。`smtp` でも画面のお知らせは残ります。Slack / Teams は入っていません。
- 年度の写しの保管先は `ArchiveTarget` です。`local-dir`（既定）、`azure-blob`、`sharepoint` から選びます。
- プロジェクト指標は読み取り専用の `ProjectInsightProvider` です。リポジトリ参照とは別です。取得先のオンとオフは `config/project-insight.yaml` です。
- 認証は開発の名前ログイン、本番の OIDC、公開先のサインインを分けています。公開先のサインインでは、データベースで既に管理者の人か、`OSPO_ADMIN_EMAILS` または `OSPO_ADMIN_SUBS` に書いた人だけが管理者になります。それ以外の人は申請者のままです。デモモードがオンでも、デモの利用者へ切り替えられるのは、サインインした本人が管理者のときだけです。

## 書き出しと年度アーカイブ

OSPO と管理者は、申請の一覧と詳細から Excel、CSV、JSON を書き出せます。詳細からは、`config/templates/application.docx` を使った Word も出せます。一覧の Excel は `config/templates/applications.xlsx` の見出しを使います。書き出しに入れる個人の情報は、氏名、部署、ロールだけです。メールアドレスは入れません。

管理者は設定画面から、その年度の写しを作れます。写しは Excel と Word を主にし、CSV、JSON、各ファイルの SHA-256 を書いた `manifest.json` を入れた zip です。ジョブは SQLite の `BEGIN IMMEDIATE` で1件ずつ取ります。別のワーカーは置きません。写しを作っても、ポータルの申請は消えません。保持期間を過ぎた年度は、これまでどおり参照のみです。

保管先は `config/plugins.yaml` の `archive` です。単一 VM の既定は `local-dir` で、未設定なら一時ディレクトリの `ospo-archive` に置きます。`OSPO_ARCHIVE_DIR` で場所を変えられます。`azure-blob` と `sharepoint` も選べます。`sharepoint` はサイトとドライブが未設定なら保存しません。

監査の正本はデータベースのハッシュ連鎖です。毎日の監査ダイジェストは、その写しとして同じ保管先へ `audit-digest` の目的で送ります。ダイジェストにもメールアドレスは入れません。

## プロジェクトの指標

事前審査のプロジェクトは、Scorecard、deps.dev、GitHub、OSV、licensee から読み取り専用で指標を集めます。GitLab は既定では切り、ScanCode は `license.detector` を `scancode` にしたときだけ使います。licensee が入っていない環境では、ライセンスを空のまま残して収集自体は続けます。

結果は SQLite にキャッシュし、期限が切れたものは既存のジョブで取り直します。OSPO と管理者はプロジェクト画面の「指標を更新」でも取り直せます。取得先ごとの同時実行数と 1 日の上限、失敗時の待ち時間は `config/project-insight.yaml` です。

Scorecard が 2.0 以上下がったとき、CVSS 9.0 以上または critical の脆弱性があるとき、最終更新から 365 日以上たっているときは、スナップショットの `warnings` に残り、同じトランザクションで `ProjectInsightDegraded` を記録します。画面の一覧、詳細、ホームの「プロジェクトの注意」に出ます。再審査にするかは `config/project-review.yaml` の `rereview.*.enabled` だけが決めます。既定ではどれも注意の表示だけで、再審査にはしません。取得が 5 回続くか 60 分失敗し続けると `ProjectInsightFetchFailed` を記録します。

デモデータでは、健全なプロジェクトと、注意のあるプロジェクトの両方を出します。Scorecard、deps.dev、GitHub、OSV、licensee の確認はモックです。

## テスト

Node.js 22 です。テストはメモリ上のデータベースを使います。

```bash
npm install
npm test
npx tsc --noEmit
```

ワークフローの遷移、差戻しと再申請、権限、古いロックでの二重承認、デモモードを切ったときのロールと自己承認の拒否、CSVのエラーと重複、出荷時のデモモードとデモ投入がオフであること、明示したデモの投入、Cookie の Secure、Excel / Word の書き出し、年度の写しと監査ダイジェスト、プロジェクト指標のしきい値と再審査の切り替え、表示言語と設定ファイルの ja/en マップを見ています。Azure Blob、SharePoint、Scorecard、deps.dev、GitHub、OSV、licensee はモックです。

## 構成

| コンテナ | 役割 |
| --- | --- |
| app | 画面とAPIを一つのプロセスで配信。SQLite は `/data/ospo.sqlite` |
| litestream | `ospo.sqlite` を S3 互換の保管先へ連続複製 |
| caddy | HTTPS を終端し、`app:3000` へ転送 |

Redis、メッセージブローカー、Keycloak、別プロセスのワーカー、別のデータベースサーバーは使いません。セッションも監査ログも金額もジョブも SQLite にあります。年度の写しのファイルだけ、設定した保管先へ出します。

## 1台の VM への本番デプロイ

AWS Lightsail、Azure VM、GCP Compute Engine、手元の Linux で同じ手順です。詳細は `deploy/single-vm/README.md` です。

1. Docker と Compose を入れ、リポジトリを置きます。
2. `.env.example` を `.env` にコピーし、`OSPO_SITE` を公開ホスト名にし、Litestream のバケットと鍵を入れます。
3. `docker compose -f docker-compose.yml -f compose.prod.yml up -d --build` で起動します。外に出るのは Caddy の 80 と 443 です。
4. データはホストの `./data` に残ります。コンテナを入れ替えても、このディレクトリは消しません。

Litestream は `ospo.sqlite` を送り続けます。戻すときはアプリを止め、`litestream restore` で `./data/ospo.sqlite` を書き戻します。

## ライセンス

コードは Apache License 2.0 です。ドキュメント（`docs/`）は CC BY 4.0 です。著作権表示は次のとおりです。

Copyright 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>

依存パッケージの一覧は `THIRD_PARTY_NOTICES.md` と、アプリの `/licenses` にあります。全文はルートの `LICENSE` と `docs/LICENSE` です。

## 以前の Azure VM profile

`deploy/azure-vm/` は、PostgreSQL を載せていた以前の profile です。新しい本番は上の1台構成です。
