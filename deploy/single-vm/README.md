<!-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> -->
<!-- SPDX-License-Identifier: CC-BY-4.0 -->

# Run on a single VM

OSPO in a Bottle is cloud-agnostic and runs on any Linux VM: on-premises, an internal server, or any cloud or VPS provider. AWS Lightsail, Azure VM, and GCP Compute Engine are examples only. All of them use the same compose files.

The stack has three containers.

| Container | Role |
| --- | --- |
| app | Next.js standalone. SQLite is at `/data/ospo.sqlite` |
| litestream | Reads the same `/data` and replicates `ospo.sqlite` |
| caddy | Automatic HTTPS. Proxies to `app:3000` |

Data lives in `./data` on the host. `ospo.sqlite`, its WAL and SHM files, and fiscal-year archives stay there.

## Start

1. Install Docker and Compose on the VM.
2. Put the repository on the VM and copy `.env.example` to `.env`.
3. Set `OSPO_SITE` to the public host name, for example `ospo.example.com`. Point the DNS A record at this VM and open ports 80 and 443.
4. To replicate off the host with Litestream, set `LITESTREAM_BUCKET`, `LITESTREAM_ACCESS_KEY_ID`, and `LITESTREAM_SECRET_ACCESS_KEY`. For storage other than S3, set `LITESTREAM_ENDPOINT` and, if needed, `LITESTREAM_FORCE_PATH_STYLE=true`.
5. Start the stack.

```bash
docker compose -f docker-compose.yml -f compose.prod.yml up -d --build
```

`compose.prod.yml` turns off the demo and closes port 3000 on the host. Check the deployment at `https://<OSPO_SITE>/api/health`.

For a local check, `docker compose up --build` is enough. When `LITESTREAM_BUCKET` is empty, Litestream replicates to `./data/litestream`.

## Environment variables

| Name | Meaning |
| --- | --- |
| `OSPO_SITE` | Caddy site name. Caddy gets a certificate automatically for a host name |
| `CADDY_EMAIL` | Contact address for certificates. Works when empty |
| `OSPO_DB_PATH` | `/data/ospo.sqlite` inside the container |
| `LITESTREAM_BUCKET` | Replication bucket. Local replication when empty |
| `LITESTREAM_PATH` | Prefix inside the bucket. Defaults to `ospo` |
| `LITESTREAM_ENDPOINT` | S3-compatible endpoint. Empty for AWS S3 |
| `LITESTREAM_REGION` | Region |
| `LITESTREAM_ACCESS_KEY_ID` | Access key |
| `LITESTREAM_SECRET_ACCESS_KEY` | Secret key |
| `LITESTREAM_FORCE_PATH_STYLE` | `true` when the storage needs path-style access, such as MinIO |
| `OSPO_DEMO_MODE` | `false` in production |
| `OSPO_SEED_DEMO` | `false` in production |
| `APP_BASE_URL` | Public URL, used for links in email bodies |
| `SMTP_HOST` | SMTP host, used when `notifier: smtp` |
| `SMTP_PORT` | SMTP port |
| `SMTP_SECURE` | `true` to connect over TLS |
| `SMTP_USER` | SMTP user name |
| `SMTP_PASS` | SMTP password. Never written to logs |
| `SMTP_FROM` | Sender address |
| `OSPO_ADMIN_EMAILS` | Emails that become administrators through hosted sign-in |
| `OSPO_ADMIN_SUBS` | Subjects that become administrators through hosted sign-in |
| `OSPO_BOOTSTRAP_ADMIN_EMAIL` | Email of the first administrator created in an empty database |

Put keys only in `.env`. Do not write them in the compose files.

## Backup

Litestream ships the WAL for as long as it runs. When `LITESTREAM_BUCKET` is set, the configuration is `deploy/litestream/litestream.yml`.

Check the status:

```bash
docker compose exec litestream litestream snapshots -config /etc/litestream/litestream.yml /data/ospo.sqlite
```

## Restore after a disaster

1. Stop the app and Litestream. Keep `./data`.

```bash
docker compose -f docker-compose.yml -f compose.prod.yml stop app litestream
```

2. Move the damaged files aside.

```bash
mkdir -p ./data/broken
mv ./data/ospo.sqlite ./data/ospo.sqlite-wal ./data/ospo.sqlite-shm ./data/broken/ 2>/dev/null || true
```

3. Restore from the replica. Use the same environment variable values as in `.env`.

```bash
docker compose -f docker-compose.yml -f compose.prod.yml run --rm --no-deps --entrypoint litestream litestream restore -o /data/ospo.sqlite s3://$LITESTREAM_BUCKET/$LITESTREAM_PATH
```

For storage that needs an endpoint, add `-endpoint` to the same command.

4. Start the app and check that `/api/health` returns 200.

```bash
docker compose -f docker-compose.yml -f compose.prod.yml up -d app litestream caddy
```

## Replace containers

Data lives in `./data`, outside the images. Do not delete this directory when you replace containers.

```bash
docker compose -f docker-compose.yml -f compose.prod.yml up -d --build
```

SQLite uses WAL, so restoring from a Litestream replica is safer than copying a running file elsewhere by hand. Before you replace containers, confirm that Litestream is running.
