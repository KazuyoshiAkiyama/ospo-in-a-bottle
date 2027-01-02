<!-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> -->
<!-- SPDX-License-Identifier: CC-BY-4.0 -->

# Setup guide

This guide explains how to install OSPO in a Bottle on a single VM. The stack is Docker `node:22-alpine`, SQLite in WAL mode, Litestream, and Caddy.

It does not cover screen operations or day-to-day administration. For operations, see the [user guide](user-guide.md). For administration, see the [admin guide](admin-guide.md).

## Prerequisites

You need a Linux VM, Docker, and Docker Compose. OSPO in a Bottle is cloud-agnostic and runs the same way on any Linux VM: on-premises, an internal server, or any cloud or VPS provider. AWS Lightsail is one example only. To publish the portal, you also need DNS for the host name and inbound access on ports 80 and 443.

Data is stored in `./data` on the host. The SQLite file is `./data/ospo.sqlite`. Inside the app container, the path is `/data/ospo.sqlite`.

Turn off demo mode in production. Set `OSPO_DEMO_MODE` and `OSPO_SEED_DEMO` to `false`.

## Create the files of your organization

The `init` command of the image writes a compose file, the settings that differ from the defaults, and a README. Keep these files in a repository of your organization. You do not need a copy of the source code.

1. Install Docker and Compose on the VM. Compose must be version 2.24 or later.
2. Choose the newest version from the [releases](https://github.com/KazuyoshiAkiyama/ospo-in-a-bottle/releases). In the commands on this page, replace `0.1.0` with its number. Until the first version is published, build the image from this repository with `docker build -t ospo:local .`, and use `ospo:local` in the next step.
3. Create the files in an empty folder.

   ```bash
   image=ghcr.io/kazuyoshiakiyama/ospo-in-a-bottle:0.1.0
   docker run --rm "$image" init --preset intake --image "$image" | tar -x
   ```

4. Follow the steps in the `README.md` that the command wrote.

| Option | Meaning |
| --- | --- |
| `--preset intake` | The guide, inquiries, and the community |
| `--preset requests` | `intake`, and requests, projects, qualifications, and training |
| `--with`, `--without` | Turn more modules on or off, for example `--with events,blog` |
| `--tls auto` | Caddy gets a certificate from a public authority. This is the default |
| `--tls files` | Caddy uses `certs/cert.pem` and `certs/key.pem` |
| `--tls proxy` | No Caddy. Your reverse proxy sends requests to `127.0.0.1:3000` |

If you do not set a destination for the database copy, the app starts with a warning. To set it, see [Litestream replication target](#litestream-replication-target).

To check the files after a change, run `docker compose run --rm --no-deps app check`. It reads the settings in the same way as the start, and lists the mistakes with the file names. A setting that this version does not know, such as a misspelled name, also makes the check fail.

## Check the image

Each published image has a signed statement of where it was built, and one SBOM for each processor type. An SBOM lists the operating system packages and npm packages of the image, and the known vulnerabilities in them. It also lists the npm packages of the lock file, and some of those are for other platforms.

From version 0.2.0, the SBOM also lists every file that Git tracks in the source commit, with its hashes, and with its license if the license is known. These files belong to a source package that has the same name as the image, `ospo-in-a-bottle`, and the commit hash as its version. The image package lists the ones that the image has unchanged at the same path in `/app`.

To check an image, use the GitHub CLI.

```bash
image=oci://ghcr.io/kazuyoshiakiyama/ospo-in-a-bottle:0.1.0
gh attestation verify "$image" --repo KazuyoshiAkiyama/ospo-in-a-bottle
gh attestation verify "$image" --repo KazuyoshiAkiyama/ospo-in-a-bottle --predicate-type https://spdx.dev/Document/v3.0.1
```

The SBOM files are in SPDX 3 format, and are also attached to the release. A version is published only when it has no high or critical vulnerability with a fix. New vulnerabilities become known later, so the latest version is scanned again every day. After the first release, these pages show the result:

- [SBOM for amd64](https://kazuyoshiakiyama.github.io/ospo-in-a-bottle/sbom/linux-amd64.en.html)
- [SBOM for arm64](https://kazuyoshiakiyama.github.io/ospo-in-a-bottle/sbom/linux-arm64.en.html)

The scan does not cover the code of the app itself or the Node.js runtime.

## Run from the repository

You can also run the app from a copy of this repository, for example to change the code.

1. Put the repository on the VM.
2. Copy `.env.example` to `.env`.

Put only secret values in `.env`. Do not commit `.env` to the repository.

## Change the settings and the guide

The container image contains the default settings and guide pages. Put only what your organization changes in `org/`. You do not need to rebuild the image.

| Place | Content | How it combines with the defaults |
| --- | --- | --- |
| `org/config/*.yaml` | Settings | Only the values that you write change. A list is replaced as a whole |
| `org/config/forms/`, `workflows/`, `templates/`, `import-profiles/` | Request forms, approval routes, and export and import formats | A file with the same name replaces the whole default file. In `templates/export.yaml`, only the values that you write change |
| `org/content/ja/`, `org/content/en/` | Guide pages in Markdown | A page with the same name replaces the whole default page |

See `config/` and `content/` in the repository for the file names and the settings that you can use.

After you change a setting, restart the app. The change does not apply before that. If a file has a mistake, or the app does not read a file, the app does not start, and the log gives the reason.

Put text values in quotes. Without quotes, YAML reads a color that starts with `#` as a comment.

```bash
docker compose restart app
docker compose logs app
```

Change the approval settings (`settings.yaml`) and the roles (`roles.yaml`) on the settings screen. If you put these files in `org/config/`, the app does not start.

### Name and color

Write them in `org/config/site.yaml`.

```yaml
name:
  ja: 例社 OSPO
  en: Example OSPO
accent:
  light: "#7a1fa2"
  dark: "#ffb300"
```

`accent` is the color of links and buttons. The app rejects a color that is too close to the background to read.

### Guide pages

The guide tells employees when they need approval and what the company's policy is. The default text is general. Before you open the portal to employees, replace at least these parts.

- `00-index.md`: who works in the OSPO and when they are available
- `10-use.md` to `40-events.md`: when approval is needed and how many days it usually takes
- `50-policy.md`: your company's open source policy
- `70-cla.md`: the CLAs that the company has signed

For example, to change the policy, create `org/content/en/50-policy.md`. The text after `# ` on the first line becomes the page title. A new file adds a page. Use lowercase letters, digits, and hyphens in the file name, for example `35-patents.md`. The number at the start of the file name sets the order. An empty file hides the default page.

If you provide a page in only one language, the app shows it in the other language too, so that the outdated default does not remain. Markdown changes appear without a restart.

## Set the public name

1. Point the DNS A record for the public host name at this VM.
2. Set `APP_BASE_URL` in `.env` to the public URL, for example `https://ospo.example.com`. Do not add a slash or a path at the end.
3. If you run the app from the repository, set `OSPO_SITE` to the public host name too. The files from `init` do not use it.

When `APP_BASE_URL` starts with `https://`, the session cookie gets the Secure attribute. Links in notification emails also use this URL.

## Configure authentication

Choose authentication with `provider` in `auth.yaml`. Use `dev` for local checks and `oidc` for production.

### Local authentication

1. Leave `provider` as `dev`, the default.
2. To use password login, set `DEV_LOGIN_PASSWORD`.

When `provider` is `dev` and `DEV_LOGIN_PASSWORD` is set, users can sign in with a registered email address and password. When the value is empty, password login for demo users is unavailable. The name-picker login appears only when demo mode is on. OIDC does not use password login.

### OIDC

1. Create `org/config/auth.yaml` and set `provider` to `oidc`.
2. Under `oidc`, set `issuer` and `clientId` to the values from your identity provider.
3. Set the client secret in the `OIDC_CLIENT_SECRET` environment variable.

The redirect URL is `/api/auth/oidc/callback`. The app does not start when a value is empty, when the client secret is missing, or when the identity provider does not answer three times in a row. The log gives the reason. The app never falls back to the development login. Always write `org/config/auth.yaml` with `provider`. The container does not start without it, unless demo mode or `DEV_LOGIN_PASSWORD` is on.

To register employees automatically at their first sign-in, set `allowedDomains` to your company email domains, for example `allowedDomains: [example.com]`. Users registered this way have only the baseline permissions. When the list is empty, only users whose email addresses are already registered can sign in.

The app accepts only email addresses that the identity provider has verified. The condition depends on the provider.

| Provider | Condition |
| --- | --- |
| Google | The user signs in with a Google Workspace account. The app reads the domain from the `hd` claim |
| Microsoft Entra ID | In the app registration, add `email` and `xms_edov` to the optional claims of the ID token. Entra ID does not send `email_verified` |
| Others | The provider sends `email_verified` as `true` in the ID token or from userinfo |

The first sign-in links the provider account to the user. After that, the app identifies the user by that account and not by the email address.

## First administrator

For an empty database, set these values in `.env` before the first start. The app creates this administrator only when the database has no users.

| Variable | Content |
| --- | --- |
| `OSPO_BOOTSTRAP_ADMIN_EMAIL` | Email address of the first administrator |
| `OSPO_BOOTSTRAP_ADMIN_NAME` | Display name. Optional |

If you use OIDC, set `OSPO_BOOTSTRAP_ADMIN_EMAIL` to the email address that the administrator uses at the identity provider.

## Choose the modules

Under `modules` in `org/config/plugins.yaml`, set each module to `true` or `false`. A module that you do not write follows the default.

| Name | Content | Default |
| --- | --- | --- |
| `requests` | Requests, projects, qualifications, and training | On |
| `events` | Events, talks, and sponsorship. Needs `requests` | On |
| `cfp` | CFP drafts and deadline reminders. Needs `events` | On |
| `blog` | Blog and its email | On |
| `library` | Library | On |
| `community` | Community | On |
| `amounts` | Amounts | On |
| `mcp` | MCP server | Off |

The guide, inquiries, accounts, and settings are always on.

A module that is off disappears from the menu and the screens. Its pages and API return 404, and its scheduled jobs and MCP tools stop. Its data and the permissions that you gave remain, and they work again when you turn the module on. Restart the app to apply a change.

In tests and development, the `OSPO_MODULES` environment variable overrides the file, for example `OSPO_MODULES="mcp=on,blog=off"`. Production builds ignore it.

## SMTP email notifications

Choose the notification implementation with `adapters.notifier` in `org/config/plugins.yaml`. `log` only stores in-app notices. `smtp` stores the notices and also sends email.

1. Set `adapters.notifier` in `org/config/plugins.yaml` to `smtp`.
2. Set the SMTP values in `.env`.
3. Set `APP_BASE_URL`.

| Name | Meaning |
| --- | --- |
| `SMTP_HOST` | SMTP server host name |
| `SMTP_PORT` | Port. Defaults to `587` |
| `SMTP_SECURE` | Connect over TLS when `true` |
| `SMTP_USER` | Authentication user name. No authentication when empty |
| `SMTP_PASS` | Authentication password |
| `SMTP_FROM` | Sender address |
| `APP_BASE_URL` | Base URL for screen links in the message body |

`SMTP_PASS` never appears in logs or on screen. If SMTP is not configured, requests, approvals, and in-app notices still work.

Blog email needs these settings too. The app sends it only when `adapters.notifier` is `smtp` and both `SMTP_HOST` and `SMTP_FROM` are set. The links to the post and to unsubscribe start with `APP_BASE_URL`, so set it to a public URL that users can open.

## MCP server

The MCP server runs inside the Next.js app at `/api/mcp`. It needs no separate service. It speaks MCP Streamable HTTP and answers both the 2026-07-28 revision and clients that use the 2025-era `initialize` handshake.

1. Set `modules.mcp` to `true` in `org/config/plugins.yaml`.
2. Set `APP_BASE_URL` to the portal's public URL. The client setup on the account page and the Origin check use it.
3. Restart the app.

While MCP is off, the account page shows no token section, and `/api/mcp` and the token API return 404.

| Name | Meaning |
| --- | --- |
| `OSPO_MCP_ALLOWED_ORIGINS` | Comma-separated URLs of browser-based clients that send an Origin header and should also be allowed. The origin of `APP_BASE_URL` is always allowed |
| `OSPO_MCP_RATE_LIMIT` | Requests per token per minute. Defaults to `120` |
| `OSPO_MCP_WRITE_RATE_LIMIT` | Write calls per token per minute. Defaults to `20` |
| `OSPO_MCP_AUTH_FAILURE_LIMIT` | Failed authentication attempts per client address per minute. Defaults to `30` |

To change a value, set it in `.env`.

Authentication uses personal access tokens that each user creates. The user chooses the permissions of each token by area. Clients send `Authorization: Bearer <token>`. No OAuth authorization server is included.

`scripts/mcp-e2e.mjs` checks a running server with the official MCP client. Set `MCP_TOKEN` to a token and run it. The token is not printed.

## Litestream replication target

Set one of these in `.env`. The app also starts without them. The replica is then in `./data/litestream`, on the same disk as the database, and a disk failure loses both. In that case, the log of the `litestream` container and the settings page show a warning.

- Object storage: set `LITESTREAM_BUCKET`, `LITESTREAM_ACCESS_KEY_ID`, and `LITESTREAM_SECRET_ACCESS_KEY`. For storage other than S3, also set `LITESTREAM_ENDPOINT`. For storage that needs path-style access, set `LITESTREAM_FORCE_PATH_STYLE=true`.
- A folder on another disk: set `OSPO_BACKUP_DIR` to a folder where another disk or a NAS is mounted. With another partition of the same disk, a disk failure loses both. The app cannot detect this case, and shows no warning.

**Backup** on the settings page shows the current target.

When the archive target is `local-dir`, fiscal-year archives and audit digests are also stored in the database. The Litestream replica therefore includes them.

## Set the currency and the exchange rates

Set your home currency and the source of exchange rates. The defaults are Japanese yen and Frankfurter. To change them, create `org/config/exchange.yaml`.

```yaml
homeCurrency: JPY
rateSource: frankfurter
```

| `rateSource` | Source of the rates | Connects to |
| --- | --- | --- |
| `frankfurter` | Rates that central banks publish | `api.frankfurter.dev` |
| `ecb` | Reference rates of the European Central Bank | `www.ecb.europa.eu` |
| `table` | Your own table | The URL in `rateTableUrl` |
| `manual` | No automatic rates. People enter them by hand | None |

The portal connects to the source only when someone records a payment in a foreign currency. It sends `frankfurter` only the two currencies and the date, and the answer is the rate for one unit. With `ecb` and `table`, it downloads the whole table. It never sends the amount of the payment.

For `table`, prepare a CSV file with the columns `date`, `currency`, and `rate`. The rate is the amount of your home currency for one unit.

```csv
date,currency,rate
2026-12-30,USD,156.20
```

If you change the home currency later, recorded amounts stay in their old currency, and the totals leave them out.

## Limit the size of request files

A file of a request can have up to 100 MB. To change the limit, set `OSPO_APPLICATION_MAX_FILE_MB` in `.env`, in MB. The files are stored with the training files and are copied in the same way.

## Configure external services

Set these values in `.env` only if you use the service.

| Name | Meaning |
| --- | --- |
| `GITHUB_TOKEN` | Token for reading project metrics from GitHub. Without it, GitHub allows 60 requests per hour |
| `AZURE_STORAGE_ACCOUNT` | Storage account, when `archive` is `azure-blob` |
| `AZURE_CLIENT_ID` | Client ID to use when the VM has several managed identities |
| `SHAREPOINT_SITE_ID`, `SHAREPOINT_DRIVE_ID` | Target, when `archive` is `sharepoint` |

If you use `azure-blob`, prepare Azure first. The app does not create the containers.

1. Give the managed identity of the VM that runs the app the **Storage Blob Data Contributor** role on the storage account.
2. Create one container for each fiscal year, with a name such as `archive-fy2026`.
3. To prevent changes and deletion, set a time-based retention policy on each container.

## Start

If you used `init`, run `docker compose up -d`. To run production from the repository, use this command.

```bash
docker compose -f docker-compose.yml -f compose.prod.yml up -d --build
```

`compose.prod.yml` turns off the demo and closes port 3000 on the host. Only ports 80 and 443 of Caddy are exposed.

For a local check, `docker compose up --build` is enough. To use the demo, run `make demo`.

## Verify

After startup, check the following.

1. Check that `<APP_BASE_URL>/api/health` returns 200.
2. Check that the login screen opens.
3. If you configured OIDC, check that the development name-picker login does not appear.
4. Sign in as an administrator and check that account management appears on the settings screen.

If the health check does not return 200, check `docker compose logs app`. The app does not start when a configuration file has a mistake, and the log names the file. Before you delete the data directory to start over, confirm that a Litestream replica exists.
