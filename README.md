<!-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# <img src="public/icon.svg" alt="" width="48" height="48" align="top"> OSPO in a Bottle

[![CI](https://github.com/KazuyoshiAkiyama/ospo-in-a-bottle/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/KazuyoshiAkiyama/ospo-in-a-bottle/actions/workflows/ci.yml?query=branch%3Amain)
[![GitHub Pages](https://img.shields.io/github/actions/workflow/status/KazuyoshiAkiyama/ospo-in-a-bottle/pages.yml?branch=main&label=GitHub%20Pages)](https://kazuyoshiakiyama.github.io/ospo-in-a-bottle/)
[![Latest release](https://img.shields.io/github/v/release/KazuyoshiAkiyama/ospo-in-a-bottle)](https://github.com/KazuyoshiAkiyama/ospo-in-a-bottle/releases/latest)
[![Container image on GHCR](https://img.shields.io/badge/ghcr.io-ospo--in--a--bottle-blue)](https://github.com/KazuyoshiAkiyama/ospo-in-a-bottle/pkgs/container/ospo-in-a-bottle)
[![License: Apache-2.0](https://img.shields.io/github/license/KazuyoshiAkiyama/ospo-in-a-bottle)](LICENSE)

OSPO in a Bottle holds what a company needs to start an open source program office (OSPO), in one container on one server. Employees read the guide of the company, ask questions, and request approval to contribute or to publish code. At first, only the OSPO reviews a request. An organization can also turn on approval by the manager and required training. Requests with a high risk go to legal review.

Every part is a module that you can turn off: requests with projects and qualifications, events with CFP drafts, a blog and article library, a community timeline, sponsor amounts, and an MCP server. The app does not manage budgets.

- An organization keeps only its own settings, texts, and compose file. `ospo init` writes them, and `ospo check` checks them. See [Create the files of your organization](docs/en/setup-guide.md#create-the-files-of-your-organization).
- [CHANGELOG.md](CHANGELOG.md) tells you what to do before an update.

- [Live static demo](https://kazuyoshiakiyama.github.io/ospo-in-a-bottle/demo/)
- [Documentation (English)](https://kazuyoshiakiyama.github.io/ospo-in-a-bottle/)
- [ドキュメント (日本語)](https://kazuyoshiakiyama.github.io/ospo-in-a-bottle/ja/)

## Quick start

```bash
make demo
```

`make demo` starts the stack with demo mode and demo data in `./data/ospo.sqlite`. Open <http://localhost:3000>, or <http://localhost> through Caddy.

To run without demo data, copy `.env.example` to `.env`, set `DEV_LOGIN_PASSWORD`, and run `docker compose up --build`. Run `docker compose down` to stop. Data in `./data` is kept.

### Demo users

With `make demo`, pick a name on the login screen to sign in with that role:

| Name | Role | Email |
| --- | --- | --- |
| Misaki Tanaka | Applicant | tanaka@example.com |
| Sho Suzuki | Manager | suzuki@example.com |
| Ren Sato | OSPO | sato@example.com |
| Aoi Takahashi | Legal | takahashi@example.com |
| Ichiro Yamada | Admin | yamada@example.com |

Password login works only when `DEV_LOGIN_PASSWORD` is set.

Events include a browsable event list with search, filters, CFP deadline countdowns, and your own request status; one-tap attendance and talk requests; CFP drafts with character limits, a submission checklist, sharing, feedback, and deadline reminders; and an organizer view for the OSPO.

## Architecture

| Container | Role |
| --- | --- |
| app | Next.js UI and API in one process, SQLite at `/data/ospo.sqlite` |
| litestream | Continuously replicates `ospo.sqlite` to S3-compatible storage |
| files | Copies the training files to the same storage every 10 minutes |
| caddy | Terminates HTTPS and proxies to `app:3000` |

Sessions, audit logs, amounts, and jobs all live in SQLite. There is no Redis, message broker, separate worker, or separate database server.

## Production on a single VM

OSPO in a Bottle is cloud-agnostic. These steps run the app from the repository, and work on any Linux VM: on-premises, an internal server, or any cloud or VPS provider, such as AWS Lightsail, Azure VM, or GCP Compute Engine. See [deploy/single-vm/README.md](deploy/single-vm/README.md) for the full procedure, environment variables, and restore steps.

1. Install Docker and Compose, and put the repository on the VM.
2. Copy `.env.example` to `.env`. Set `OSPO_SITE` to the public host name, and `APP_BASE_URL` to the public address, for example `https://ospo.example.com`. Add the Litestream bucket and keys, or set `OSPO_BACKUP_DIR` to a folder on another disk.
3. Run `docker compose -f docker-compose.yml -f compose.prod.yml up -d --build`. Only ports 80 and 443 of Caddy are exposed.
4. Keep `./data` when you replace containers. It holds the database.

For authentication, set `provider: oidc` in `org/config/auth.yaml`. Keep `OSPO_DEMO_MODE` and `OSPO_SEED_DEMO` at `false`.

## Configuration

The defaults of the settings, workflows, forms, export templates, and guide pages are in `config/` and `content/`. Put only what your organization changes in `org/`, and restart the app. See [Change the settings and the guide](docs/en/setup-guide.md#change-the-settings-and-the-guide). Change roles and approval settings on the settings page. A request keeps the workflow and form that it was created with.

The UI switches between Japanese and English with the `JA / EN` control. Labels in workflows and forms accept either a plain string or a `ja` and `en` map.

## Development

```bash
npm install
npm test
npx tsc --noEmit
npm run docs:build
```

The tests need Node.js 22 and use an in-memory database. `npm run docs:build` builds the bilingual documentation site and the static demo into `docs-site/`.

To fix a problem or to add a module, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Documentation

| Guide | English | 日本語 |
| --- | --- | --- |
| Overview | [docs/en/index.md](docs/en/index.md) | [docs/index.md](docs/index.md) |
| Setup guide | [docs/en/setup-guide.md](docs/en/setup-guide.md) | [docs/setup-guide.md](docs/setup-guide.md) |
| User guide | [docs/en/user-guide.md](docs/en/user-guide.md) | [docs/user-guide.md](docs/user-guide.md) |
| Admin guide | [docs/en/admin-guide.md](docs/en/admin-guide.md) | [docs/admin-guide.md](docs/admin-guide.md) |

## License

The code is licensed under the Apache License 2.0. The documentation in `docs/` is licensed under CC BY 4.0. Every file carries REUSE 3.3 compliant SPDX metadata.

Copyright 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>

Third-party packages are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and on the app's `/licenses` page. The full license texts are in [`LICENSE`](LICENSE) and [`docs/LICENSE`](docs/LICENSE).
