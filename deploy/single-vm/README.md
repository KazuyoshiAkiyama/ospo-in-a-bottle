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

Data lives in `./data` on the host. `ospo.sqlite`, its WAL and SHM files, fiscal-year archives, and the copies made before updates stay there.

## Start

1. Install Docker and Compose on the VM.
2. Put the repository on the VM and copy `.env.example` to `.env`.
3. Set `OSPO_SITE` to the public host name, for example `ospo.example.com`. Set `APP_BASE_URL` to the public address, for example `https://ospo.example.com`. Point the DNS A record at this VM and open ports 80 and 443.
4. Set the replication target: `OSPO_BACKUP_DIR` for a folder on another disk, or `LITESTREAM_BUCKET`, `LITESTREAM_ACCESS_KEY_ID`, and `LITESTREAM_SECRET_ACCESS_KEY`. For storage other than S3, set `LITESTREAM_ENDPOINT` and, if needed, `LITESTREAM_FORCE_PATH_STYLE=true`.
5. Start the stack.

```bash
docker compose -f docker-compose.yml -f compose.prod.yml up -d --build
```

`compose.prod.yml` turns off the demo, and closes port 3000 on the host. Check the deployment at `https://<OSPO_SITE>/api/health`.

For a local check, `docker compose up --build` is enough.

When `LITESTREAM_BUCKET` and `OSPO_BACKUP_DIR` are empty, Litestream replicates to `./data/litestream`, on the same disk as the database. The `litestream` log and the settings page then show a warning.

## Environment variables

| Name | Meaning |
| --- | --- |
| `OSPO_SITE` | Caddy site name. Caddy gets a certificate automatically for a host name |
| `CADDY_EMAIL` | Contact address for certificates. Works when empty |
| `OSPO_DB_PATH` | `/data/ospo.sqlite` inside the container |
| `OSPO_BACKUP_DIR` | Folder on another disk for the replica, used when `LITESTREAM_BUCKET` is empty |
| `LITESTREAM_BUCKET` | Replication bucket |
| `LITESTREAM_PATH` | Prefix inside the bucket. Defaults to `ospo` |
| `LITESTREAM_ENDPOINT` | S3-compatible endpoint. Empty for AWS S3 |
| `LITESTREAM_REGION` | Region |
| `LITESTREAM_ACCESS_KEY_ID` | Access key |
| `LITESTREAM_SECRET_ACCESS_KEY` | Secret key |
| `LITESTREAM_FORCE_PATH_STYLE` | `true` when the storage needs path-style access, such as MinIO |
| `OSPO_DEMO_MODE` | `false` in production |
| `OSPO_SEED_DEMO` | `false` in production |
| `APP_BASE_URL` | Public URL, used for the sign-in redirect and for links in emails. Without a slash or a path at the end |
| `SMTP_HOST` | SMTP host, used when `notifier: smtp` |
| `SMTP_PORT` | SMTP port |
| `SMTP_SECURE` | `true` to connect over TLS |
| `SMTP_USER` | SMTP user name |
| `SMTP_PASS` | SMTP password. Never written to logs |
| `SMTP_FROM` | Sender address |
| `OSPO_BOOTSTRAP_ADMIN_EMAIL` | Email of the first administrator created in an empty database |

Put keys only in `.env`. Do not write them in the compose files.

## Backup and restore

See [Backup and restore](../../docs/en/admin-guide.md#backup-and-restore) in the administrator guide.

## Replace containers

Data lives in `./data`, outside the images. Do not delete this directory when you replace containers.

```bash
docker compose -f docker-compose.yml -f compose.prod.yml up -d --build
```

SQLite uses WAL, so restoring from a Litestream replica is safer than copying a running file elsewhere by hand. Before you replace containers, confirm that Litestream is running.
