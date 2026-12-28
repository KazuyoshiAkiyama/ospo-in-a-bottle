<!-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> -->
<!-- SPDX-License-Identifier: CC-BY-4.0 -->

# Admin guide

This guide covers operating procedures that only the administrator role `admin` performs. For ordinary requests and approvals, see the [user guide](user-guide.md).

If a non-administrator opens the settings screen, the controls for making changes do not appear. The account management API returns 403 to anyone who is not an administrator.

## Prerequisites

Before you operate the portal, confirm that you can sign in as an administrator. Turn off demo mode in production. Sign in with OIDC or a registered account.

The settings screen is at `/settings`. Open it from **Settings** in the menu.

## Change system settings

Open `/settings`. Review the retention period, the fiscal year start month, approval requirements, and the training, pre-review, and event values. Change the values you need and save.

Changes apply to new requests from then on. Requests in progress keep the route they had when they were created. The `OSPO_DEMO_MODE` environment variable takes precedence over the demo mode setting.

## Account management

Account management is on the settings screen. The screen shows each user's name, email, department, manager, roles, and whether the account is active.

### Add a user

Enter the name, email address, department, manager, roles, and initial password. Press **Add user**.

You cannot register the same email address twice. Passwords must be at least 8 characters. Only a hash is stored. The plain text is never written to the audit log.

### Edit a user

Open **Edit** for the user. Change the name, department, manager, roles, and active state. Save.

A user can have several roles. A disabled user cannot sign in, and their existing sessions end.

### Reset a password

Open **Edit** for the user. Enter a new password under **Reset password**. Save.

The audit record for a reset does not contain the password itself.

### Prevent self-lockout

Administrators cannot remove their own admin role or disable their own account. The screen blocks these actions, and the API applies the same check.

## SMTP status and test email

Open **Email notifications** on the settings screen. Review the notification implementation, host, port, TLS, sender, and whether authentication is configured. Enter a recipient. Press **Send test email**.

The screen never shows the password. It shows only whether authentication is configured. If SMTP is incomplete, the screen says so. A failed test email does not stop request processing.

## Event organizer view and CFP settings

The OSPO and administrators can see **Organizer view** on an event page. It lists attendance requests, speakers and talk requests, sponsorship requests, and CFP drafts with their status.
Under **Event details and CFP settings**, you can set the format (in person, online, or in person + online), the end date, the CFP site URL, the CFP deadline, and the character limits for the CFP title, abstract, and bio.
The CFP draft feature is switched with `features.cfp` in `config/plugins.yaml`. When it is `false`, CFP entry points disappear and CFP pages and APIs return not found. A missing key means enabled. The event list, attendance requests, and talk requests are not affected.
CFP deadline notices use the existing job processing and notification mechanism. When the notifier is `smtp`, they are also sent by email.

## Create and download a fiscal-year archive

Open the fiscal-year archive section on the settings screen. Select the fiscal year. Create the archive. Download the archive.

The archive centers on Excel and Word files. It is a zip file that also contains CSV, JSON, and `manifest.json`. Creating an archive does not delete requests from the portal. The storage target is `archive` in `config/plugins.yaml`. The default on a single VM is `local-dir`.

## Operate demo mode

Demo mode appears only when `OSPO_DEMO_MODE=true`. Demo users and requests are loaded only when `OSPO_SEED_DEMO=true`.

Only a signed-in administrator can switch to a demo user from the top of the screen. Other roles cannot switch. In production, set both environment variables to `false`.

## Litestream backup and restore

Litestream ships the WAL for as long as it runs. Check its status with this command.

```bash
docker compose exec litestream litestream snapshots -config /etc/litestream/litestream.yml /data/ospo.sqlite
```

To restore:

1. Stop the app and Litestream. Keep `./data`.
2. Move the damaged `ospo.sqlite` and its WAL and SHM files aside.
3. Write `./data/ospo.sqlite` back with `litestream restore`.
4. Start the app. Check that `/api/health` returns 200.

Restoring from a Litestream replica is safer than copying a running SQLite file by hand. The exact commands are in [deploy/single-vm/README.md](https://github.com/KazuyoshiAkiyama/ospo-in-a-bottle/blob/main/deploy/single-vm/README.md).

## Verify

After an administrative operation, check that the added user appears on screen. Check that a disabled user cannot sign in. Check that you still have your own admin role. Check that the test email result appears on screen. Check that you can download the fiscal-year archive.
