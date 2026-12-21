<!-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> -->
<!-- SPDX-License-Identifier: CC-BY-4.0 -->

# 1台の VM で動かす

OSPO in a Bottle は、クラウドを選ばない1台構成です。AWS Lightsail、Azure VM、GCP Compute Engine、手元の Linux で同じ compose を使います。

コンテナは次の3つです。

| コンテナ | 役割 |
| --- | --- |
| app | Next.js の standalone。SQLite は `/data/ospo.sqlite` |
| litestream | 同じ `/data` を読み、`ospo.sqlite` を複製する |
| caddy | 自動 HTTPS。転送先は `app:3000` |

データはホストの `./data` に置きます。`ospo.sqlite`、WAL、SHM、年度の写しがここに残ります。

## 起動

1. VM に Docker と Compose を入れます。
2. リポジトリを置き、`.env.example` を `.env` にコピーします。
3. `OSPO_SITE` を公開ホスト名にします。例: `ospo.example.com`。DNS の A レコードをこの VM に向け、80 と 443 を開けます。
4. Litestream を外部へ送るときは、`LITESTREAM_BUCKET`、`LITESTREAM_ACCESS_KEY_ID`、`LITESTREAM_SECRET_ACCESS_KEY` を入れます。S3 以外は `LITESTREAM_ENDPOINT` と、必要なら `LITESTREAM_FORCE_PATH_STYLE=true` を入れます。
5. 起動します。

```bash
docker compose -f docker-compose.yml -f compose.prod.yml up -d --build
```

`compose.prod.yml` はデモを切り、ホストの 3000 番を閉じます。確認は `https://<OSPO_SITE>/api/health` です。

ローカル確認だけなら `docker compose up --build` で足ります。`LITESTREAM_BUCKET` が空のときは、Litestream は `./data/litestream` へ複製します。

## 環境変数

| 名前 | 意味 |
| --- | --- |
| `OSPO_SITE` | Caddy のサイト名。ホスト名なら証明書を自動で取ります |
| `CADDY_EMAIL` | 証明書の連絡先。空でも動きます |
| `OSPO_DB_PATH` | コンテナ内では `/data/ospo.sqlite` |
| `LITESTREAM_BUCKET` | 複製先バケット。空ならローカル複製 |
| `LITESTREAM_PATH` | バケット内の接頭辞。既定は `ospo` |
| `LITESTREAM_ENDPOINT` | S3 互換のエンドポイント。AWS S3 なら空 |
| `LITESTREAM_REGION` | リージョン |
| `LITESTREAM_ACCESS_KEY_ID` | アクセスキー |
| `LITESTREAM_SECRET_ACCESS_KEY` | シークレット |
| `LITESTREAM_FORCE_PATH_STYLE` | MinIO など path-style が必要なとき `true` |
| `OSPO_DEMO_MODE` | 本番は `false` |
| `OSPO_SEED_DEMO` | 本番は `false` |
| `APP_BASE_URL` | 公開 URL。メール本文のリンクに使います |
| `SMTP_HOST` | SMTP のホスト。`notifier: smtp` のとき使います |
| `SMTP_PORT` | SMTP のポート |
| `SMTP_SECURE` | TLS でつなぐとき `true` |
| `SMTP_USER` | SMTP の利用者名 |
| `SMTP_PASS` | SMTP のパスワード。ログには出しません |
| `SMTP_FROM` | 送信元アドレス |
| `OSPO_ADMIN_EMAILS` | 公開先のサインインで管理者にするメール |
| `OSPO_ADMIN_SUBS` | 公開先のサインインで管理者にする subject |
| `OSPO_BOOTSTRAP_ADMIN_EMAIL` | 空のデータベースで最初の管理者を作るメール |

鍵は `.env` にだけ置きます。compose ファイルには書きません。

## バックアップ

Litestream は起動中ずっと WAL を送ります。`LITESTREAM_BUCKET` があるときの設定は `deploy/litestream/litestream.yml` です。

状態の確認:

```bash
docker compose exec litestream litestream snapshots -config /etc/litestream/litestream.yml /data/ospo.sqlite
```

## 災害時の戻し方

1. アプリと Litestream を止めます。`./data` は残します。

```bash
docker compose -f docker-compose.yml -f compose.prod.yml stop app litestream
```

2. 壊れたファイルを退避します。

```bash
mkdir -p ./data/broken
mv ./data/ospo.sqlite ./data/ospo.sqlite-wal ./data/ospo.sqlite-shm ./data/broken/ 2>/dev/null || true
```

3. 複製から戻します。環境変数は `.env` と同じ値です。

```bash
docker compose -f docker-compose.yml -f compose.prod.yml run --rm --no-deps --entrypoint litestream litestream restore -o /data/ospo.sqlite s3://$LITESTREAM_BUCKET/$LITESTREAM_PATH
```

エンドポイントが必要な保管先では、同じコマンドに `-endpoint` を足します。

4. アプリを起動し、`/api/health` が 200 になることを見ます。

```bash
docker compose -f docker-compose.yml -f compose.prod.yml up -d app litestream caddy
```

## コンテナの入れ替え

データはイメージの外の `./data` にあります。入れ替えでこのディレクトリを消さないでください。

```bash
docker compose -f docker-compose.yml -f compose.prod.yml up -d --build
```

SQLite は WAL なので、起動中のファイルを別の場所へ手でコピーするより、Litestream の複製から戻す方が安全です。入れ替えの直前に、Litestream が動いていることを確認します。
