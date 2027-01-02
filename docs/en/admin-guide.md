<!-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> -->
<!-- SPDX-License-Identifier: CC-BY-4.0 -->

# Admin guide

This guide covers operating procedures for users who have administration permissions. Among the standard roles, the administrator role `admin` has every permission. For ordinary requests and approvals, see the [user guide](user-guide.md).

The settings screen shows only the controls you have permission to use. The account management API returns 403 to anyone who does not have permission to manage accounts.

## Prerequisites

Before you operate the portal, confirm that you can sign in as an administrator. Turn off demo mode in production. Sign in with OIDC or a registered account.

The settings screen is at `/settings`. Open it from **Settings** in the menu.

## Change system settings

Open `/settings`. Review the retention period, the fiscal year start month, approval requirements, and the training, pre-review, and event values. Change the values you need and save.

In a new installation, manager approval and required training are off, and a request needs only the OSPO review. Turn them on here if you use them. When manager approval is on, applicants choose their manager from the users who have permission to approve as a manager.

Changes apply to new requests from then on. Requests in progress keep the route they had when they were created. The `OSPO_DEMO_MODE` environment variable takes precedence over the demo mode setting.

## Roles and permissions

Permissions decide what a user can do. Role names do not. Every active user has the baseline permissions. With them, users create and see their own requests, project candidates, qualifications, contribution notes, and inquiries. The baseline also covers drafts for CFPs, the blog, and the library, community posts, blog email, and MCP tokens.

Roles add permissions to the baseline. A user with several roles has the permissions of all of them.

The standard roles add these permissions.

| Role | Added permissions |
|---|---|
| `developer` (applicant) | None |
| `manager` | View and decide assigned requests, and consent to assigned qualifications |
| `ospo` | View all requests, decide at the OSPO stage, create requests on behalf of others, grant qualifications, manage projects, training, events, contribution notes, inquiries, amounts, and metrics, export, view and comment on all CFP drafts, edit and publish blog and library articles, send blog posts by email, moderate the community, and view community reports |
| `legal` | View all requests and decide at the legal stage |
| `admin` | Every permission, including the manager stage of any request, settings, accounts, and archives |

The image contains the defaults of the standard roles. If an update changes the defaults, they apply at the next start. They do not apply to a role that someone changed on the settings screen. You cannot change the basic permissions that everyone has.

### Create and edit roles

Open **Roles and permissions** on the settings screen. You need permission to edit role definitions. The table **Permissions of each role** shows which role has which permission.

1. Press **Copy** on the role to start from. To start from an empty role, press **Create a role**. To change an existing role, press **Edit**.
2. Enter a Japanese and an English name, and choose the permissions.
3. Check the lists of added and removed permissions. Press **Save**.

The change applies to the users of the role from their next action.

A standard role that you changed shows **Changed**. Press **Return to default** to go back to the defaults of the image. You cannot delete a standard role. You can delete a role that you created when no user has it.

You can put only permissions that you have into a role. An individual permission that you hold with an end date does not count. You cannot change a role that has a permission you do not have. The audit log records the permissions that each change adds and removes.

### Approval steps and notifications

If an update removes a standard role, the role loses its permissions at the next start. If a change would leave no user who can manage permissions, the app does not start, and the log gives the reason.

The files in `config/workflows/` of the repository name the permissions that each approval step needs.

```yaml
- from: manager_review
  action: approve
  to: ospo_review
  anyOf:
    - { capability: application.approve.manager, relation: assigned_manager }
    - { capability: application.approve.manager.any }
  guard: always
```

A user who meets any one entry of `anyOf` can take the action. `relation` is `applicant` for the person who made the request, or `assigned_manager` for the assigned manager. If the relation does not matter, use the short form, such as `capabilities: [application.approve.ospo]`. The earlier form, `roles: [ospo, admin]`, still works. Use only one of `anyOf`, `capabilities`, and `roles` in a transition.

Notifications such as approval requests go to the users who have the permission. They do not go to users who have it only through the administrator role.

### Send a request to legal

At the OSPO stage of an attendance, talk, or sponsorship request, press **Send to legal** to add legal review. It works even when the settings do not require legal review. You need permission to decide at the OSPO stage. Legal then approves, returns, or rejects the request.

## Account management

Account management is on the settings screen. The screen shows each user's name, email, department, manager, roles, and whether the account is active.

### Add a user

Enter the name, email address, department, manager, roles, and initial password. Press **Add user**.

You cannot register the same email address twice. Passwords must be at least 8 characters. Only a hash is stored. The plain text is never written to the audit log.

### Edit a user

Open **Edit** for the user. Change the name, department, manager, roles, and active state. Save.

A user can have several roles. To change roles, you need permission to assign roles in addition to permission to manage accounts. You cannot assign a role that includes a permission you do not have. You cannot change a user who has a permission you do not have. You cannot change accounts, roles, or individual permissions while you are acting as a demo user. A disabled user cannot sign in, and their existing sessions end.

When a person leaves, disable them on this screen too, and not only at the identity provider. Until then, their open session and their MCP tokens work until they expire.

A user who signs in with OIDC is linked to an account at the identity provider. If that account was recreated and the user can no longer sign in, select **Unlink the company account** and save. The next person who signs in with that email address becomes this user. Do not unlink the account if the address of a former employee now belongs to someone else.

### Individual permissions and permissions in force

You can give a permission to one user, apart from roles. You need permission to assign roles.

1. Open **Edit** for the user, then open **Individual permissions and permissions in force**.
2. Choose the permission to add. Choose an end date if you need one. Press **Add**.
3. Press **Save individual permissions**.

A permission with an end date ends at the end of that day in Japan time. You cannot choose a past date. You can give only permissions that you have. If your own permission has an end date, you cannot give it for longer.

**Permissions in force** lists what the user can do now and where each permission comes from. The origin is **Baseline** for what everyone has, the name of a role, or **Individual**. You cannot change anything in this list.

### Reset a password

Open **Edit** for the user. Enter a new password under **Reset password**. Save.

The audit record for a reset does not contain the password itself.

### Prevent self-lockout

You cannot make a change that removes your own administration permissions, and you cannot disable your own account. You also cannot make a change that leaves no active user who can manage permissions. The screen blocks these actions, and the API applies the same check.

## SMTP status and test email

Open **Email notifications** on the settings screen. Review the notification implementation, host, port, TLS, sender, and whether authentication is configured. Enter a recipient. Press **Send test email**.

The screen never shows the password. It shows only whether authentication is configured. If SMTP is incomplete, the screen says so. A failed test email does not stop request processing.

## Event organizer view and CFP settings

The OSPO and administrators can see **Organizer view** on an event page. It lists attendance requests, speakers and talk requests, sponsorship requests, and CFP drafts with their status.
Under **Event details and CFP settings**, you can set the format (in person, online, or in person + online), the end date, the CFP site URL, the CFP deadline, and the character limits for the CFP title, abstract, and bio.
CFP deadline notices use the existing job processing and notification mechanism. When the notifier is `smtp`, they are also sent by email.

## Publish articles and send them by email

Users who have permission to publish see the requests under **Article publication requests** on the home screen. The blog and the library have separate permissions.

1. Open the requested article.
2. To publish it, press **Publish**. For a blog post, press **Publish and email** to send it by email too, or **Publish without email**.
3. If the article needs changes, enter the reason and press **Return**.

If the article changed after the author asked for publication, a message appears above it. When you publish it, you must confirm that you checked the current content. If the article changed after you opened the page, you cannot publish it. Reload the page and check the content.

To turn a published article back into a draft, press **Unpublish**.

Sending email needs its own permission and a working SMTP configuration. Each email goes to one active user who turned the emails on and has permission to read the blog. To send a post that is already published, press **Send by email**.

Each person gets a post once. **Email delivery** on the post shows the counts. **Not delivered** means that the mailing ended without sending, for example because email is not set up. It also appears if you unpublish the post before a resend. Fix the cause and press **Send by email** to send it again.

If some recipients failed, the post shows **Some failed**. To send the post to them, press **Resend to failed recipients**. If a delivery stopped before it was complete, press **Resume sending** to send the post to the remaining people. In both cases, the app does not send the post to people who already got it, or to people who turned the emails on after the first delivery.

If the app stopped while it sent an email, it cannot tell whether that email arrived, so a resend leaves that person out. If the connection to the mail server breaks, the app counts the email as failed. In rare cases, that person gets the same email twice.

## Moderate the community

Users who have permission to moderate can take these actions.

| Action | Result |
| --- | --- |
| **Pin** | Shows the thread at the top of the list |
| **Hide** | Only moderators can read the post. **Restore** shows it again |
| **Lock thread** | Stops replies. **Unlock thread** allows them again |
| **Delete** | Deletes the post. You cannot undo it |

The audit log records these actions.

A report about a post becomes an inquiry. It quotes the post, so only the person who reported it and the users who have permission to view community reports can read it. To answer or close it, you need that permission and permission to handle all inquiries. Users who have only permission to handle all inquiries see that a report exists, but not its content.

Users who have permission to view community reports get a notice about each new report. With the standard roles, these are the OSPO and administrators. The notice does not quote the post.

## Create and download a fiscal-year archive

Open the fiscal-year archive section on the settings screen. Select the fiscal year. Create the archive. Download the archive.

The archive centers on Excel and Word files. It is a zip file that also contains CSV, JSON, and `manifest.json`. Creating an archive does not delete requests from the portal. The archive holds the requests of the year even while the `requests` module is off, so that you can keep the records. The storage target is `adapters.archive` in `org/config/plugins.yaml`. The default on a single VM is `local-dir`.

## Operate the MCP server

MCP is off by default. The setup guide explains how to enable it.

Users create and revoke their own tokens on their account page. A token can use only the permissions chosen for it that the user still has. Administrators cannot see other people's tokens on screen. The token value is never stored; only a hash is stored.

Token creation, revocation, and writes through MCP (creating and updating drafts, and creating inquiries) are recorded in the audit log. The audit `entity_type` is `mcp_token`, and the `action` is `mcp_token_create`, `mcp_token_revoke`, or `mcp_write`. The token value is never written to the audit log.

The OSPO and administrators can give a token permission to read all inquiries. Existing tokens do not get this permission, so create a new token to use it. Tokens cannot read community reports from other people.

When a user is disabled, that person's tokens stop working, just like their sessions. A user who loses permission to create MCP tokens cannot use existing tokens either.

A token from a version without permissions per area works only for requests, projects, training, inquiries, and events. To use CFP drafts, the blog, the library, or the community, the user creates a new token.

## Operate demo mode

Demo mode appears only when `OSPO_DEMO_MODE=true`. Demo users and requests are loaded only when `OSPO_SEED_DEMO=true`.

Users who have permission to act as demo users can switch from the top of the screen. Among the standard roles, only administrators have it. While you act as a demo user, only the permissions of that user apply. You cannot switch where users sign in with OIDC. In production, set both environment variables to `false`.

## Check notices

A contribution request that meets the conditions completes as a notice, without approval. The app notifies the users who have permission to process notices. With the standard roles, these are the OSPO and administrators. To send every request to approval, clear **Complete contribution requests that meet the conditions as notices, without approval** in the settings.

- **List.** In the request list, set **Status** to **Completed as a notice**. The app selects a share of the notices, which you set in the settings, and marks them **Selected for a spot check**.
- **Reasons.** Open a request to see the conditions that it met. The audit log also records the conditions that a request did not meet.
- **Blanket approval.** A notice completes only if the applicant has a valid blanket approval for the project.
- **Send back.** If a notice needs another review, write a reason and send it back. When the applicant submits it again, it goes to the normal approval. Until that review ends with a completion or a rejection, new contribution requests from the same person for the same repository also go to approval.
- **Earlier notices.** To open the notices that were recorded separately from requests, select **See earlier notices** in the request list.

## Handle blanket approvals

With a blanket approval, one member can contribute to one project for one year. It takes two requests, and you decide both. In the standard flow, the manager decides first, then the OSPO.

1. **Project registration.** When the OSPO approves it, the project becomes approved. If the request limits the contributions, the project becomes conditionally approved. A registration does not change a project that you excluded, prohibited, or marked for individual review. Change it on the project screen. You can review a contribution to a project without an approved registration, but you cannot give the last approval. Approve the registration first. If the project is excluded, or if its URL is not accepted in a registration, add and decide the project on the project screen.
2. **Blanket approval.** For one year from the approval, the applicant only files a notice for each contribution to that project. Decide a renewal in the same way.

To withdraw a blanket approval, open the completed request, write a reason, and send it back. With the standard roles, the OSPO and administrators can do this. When you prohibit a project, its blanket approvals stop working too.

After you update the portal, people who used notices before need approval for each contribution until they get a blanket approval.

## Record a membership payment

After a community membership is completed, pay in your accounting system and record the result in the portal. The portal makes no payments.

1. Open the completed membership request and press **Record the payment**.
2. Enter the amount, the currency, the payment date, and the number from the accounting system.
3. If you paid in a foreign currency, press **Get the rate of the payment date**. Check the rate and the converted amount.
4. Press **Record**.

The portal converts the amount with the rate of the payment date. If that day is a holiday, it uses the last rate before the day, but never a rate more than 10 days old. The record keeps the original amount and currency, the rate, its date, and its source. If the portal cannot get a rate, it records nothing. Select **Enter the rate by hand**, and enter the rate and its basis, for example the bank statement.

The payment appears under **Amounts** as **Membership fee**. With the standard roles, the OSPO and administrators can record payments.

## Forward and discuss inquiries

On an inquiry, you can forward it to the people you need for the answer, and discuss it internally. You need permission to handle inquiries. Choose a person under **Forward to**, and press **Forward**.

| Section | Who can read and write |
|---|---|
| Messages with recipients | The OSPO, administrators, and the recipients |
| Discussion between the OSPO and Legal | The OSPO and Legal |
| OSPO discussion | The OSPO |

The table shows the standard roles. The person who made the inquiry sees none of these sections. A recipient sees only the inquiry and **Messages with recipients**. When you press **Stop forwarding**, that person can no longer open the inquiry.

Legal can open an inquiry after the OSPO writes the first message in the discussion with Legal. A person who has only the administrator role sees neither discussion. The text of the discussions is not in the audit log or in notifications. The database file and its backups do contain it.

You can forward a community report only to people who can read reports.

## Manage training

Add and edit courses under **Manage training** on the training screen. You need permission to manage training. With the standard roles, the OSPO and administrators have it.

| Type | What you add |
|---|---|
| External course | A link |
| In-house material | At least one of these: text in Markdown, documents, videos, or a link |
| In person | The time, place, and number of places of each date. You can add documents too |

- **Publication.** Users see a course when you set it to **Published**. Each time you save, the app creates a new version, and users see the latest one. Earlier training records stay valid.
- **Required courses.** For the requests that need training in the settings, only people who completed every published required course can submit. Before you add a required course, the app shows how many people it blocks.
- **Files.** You can add pptx, docx, xlsx, pdf, mp4, webm, png, and jpg files. The limit is 1 GB for each file. To change it, set `OSPO_TRAINING_MAX_FILE_MB` in `.env`. Use mp4 videos in H.264 format. Put larger videos on a video site, and add the link. A file that you remove from a course stays on the server for the earlier versions, and still uses disk space.
- **Attendance.** On the screen of an in-person course, select **Confirm attendance** after the start. The app records the completion. If the person already reported it, the confirmation is added to the same record.
- **Roster.** Under **Everyone's training**, choose a course to see the status of everyone. You can also enter completion dates, and import and export CSV files. An imported CSV file is recorded for the course that you chose.
- **Revoking.** Select **Revoke** in the roster and enter a reason. The person cannot report the course again until you record it for them. If the person then lacks a required course, their valid contributor qualification is suspended at the same time, and they are notified. If they have another valid record of the same course, the qualification stays valid. A new record does not restore a suspended qualification. The person applies for it again.

## Backup and restore

Litestream replicates the database for as long as it runs. Every 10 minutes, the `files` container copies the training files and the files of requests to `training` in the same destination. **Backup** on the settings screen shows the target. This command lists the replica's snapshots.

```bash
docker compose exec litestream sh /etc/litestream/run.sh snapshots
```

In production, replace `docker compose` in the following commands with `docker compose -f docker-compose.yml -f compose.prod.yml`.

### Restore from the replica

Use this procedure when you have lost the database, for example after a disk failure. On a new server, first put your files and `.env` there, and begin at step 3. Do not start the app before the restore, because it would create an empty database.

1. Stop the app, Litestream, and `files`.

   ```bash
   docker compose stop app litestream files
   ```

2. If a damaged database remains, move it aside.

   ```bash
   sudo mkdir -p ./data/broken
   sudo mv ./data/ospo.sqlite* ./data/broken/
   ```

3. Create the database from the replica.

   ```bash
   docker compose run --rm data-init
   docker compose run --rm --no-deps litestream restore
   docker compose run --rm --no-deps files restore
   ```

   The copy may not contain a training file that was added just before the failure. The app lists missing files in its log when it starts, and marks them on the edit screen of the course.

4. Start the stack. Check that `/api/health` returns 200.

   ```bash
   docker compose up -d
   ```

### Return to an earlier version

Before an update changes the structure of the database, the app makes a copy in `data/backups`. If it cannot make the copy, it stops without updating. The app keeps the five most recent copies.

When you return to an earlier version, you lose everything that users entered after the update.

1. Stop the app and Litestream.

   ```bash
   docker compose stop app litestream
   ```

2. List the copies.

   ```bash
   docker compose run --rm --no-deps app restore
   ```

3. Name the copy to restore. The current database stays in `data/backups` under a name that starts with `replaced-`.

   ```bash
   docker compose run --rm --no-deps app restore before-029_user_identities.sqlite
   ```

4. Install the earlier version of the app and start it.

Versions from before the permission system write role changes only to the old table. If you run such a version on the upgraded database, a role that you remove there comes back at the next upgrade.

## Verify

After an administrative operation, check that the added user appears on screen. Check that a disabled user cannot sign in. Check that you still have your own admin role. Check that the test email result appears on screen. Check that you can download the fiscal-year archive.
