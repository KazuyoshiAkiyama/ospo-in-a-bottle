<!-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> -->
<!-- SPDX-License-Identifier: CC-BY-4.0 -->

# Changelog

Each version lists what you must do before you update, and then what changed. The version numbers follow [Semantic Versioning](https://semver.org/). Before 1.0.0, a change that needs action from you raises the second number, for example from 0.1.0 to 0.2.0. Every other change raises the third number.

## 0.3.0 (not released)

### Before you update

1. Decide where exchange rates come from. When someone records a payment in a foreign currency, the portal now connects to `api.frankfurter.dev`. It sends the two currencies and the date, never the amount. To use another source or none, set `rateSource` in `org/config/exchange.yaml`. See [Set the currency and the exchange rates](docs/en/setup-guide.md#set-the-currency-and-the-exchange-rates).
2. If your organization has its own copy of a request form in `org/config/forms`, compare it with the new form. Your copy keeps working, but it does not get the new fields.
3. If a script or an MCP client submits requests, add the new required fields. A talk needs `materialsReview`. A blanket approval needs `projectName` and `projectRole`. A membership needs `fee` and `feeCurrency` in place of `feeJpy`. `POST /api/amounts` takes `amount` in place of `amountJpy`.
4. Check the contribution requests that are under review. The last approval now needs an approved project registration. If a project is not registered, register it first. If the registration does not accept its URL, the OSPO adds the project on the project screen.

### Added

- Requests have remarks. Registrations, contributions, publications, and memberships take several URLs.
- In a contribution or a blanket approval, you select the project from a list. You can request a contribution to a project whose registration is not approved yet. The last approval of that request waits for the registration.
- You select licenses from the SPDX License List and join them with `AND`, `OR`, and `WITH`. Free text still works.
- Membership fees can be in any currency. The portal converts a payment at the rate of the payment date.
- Talk requests take files for approval, for the talk, and for after the talk. Sponsorship requests take a file about the exhibit, and a spreadsheet to fill in is available in Japanese and English.
- You can copy a request to a new draft.
- Inquiries have their own list. The OSPO can forward an inquiry, discuss it with Legal, and discuss it among themselves.

### Changed

- Everyone can export the requests that they can see. Before, only people with the permission `export.run` could. The Excel file has a sheet with all fields for each type of request.

### Not verified

Nobody has signed in with a real Google or Microsoft Entra ID account in this version. The tests use a stand-in for the identity provider. They cover a verified and an unverified email address, the claims `hd` and `xms_edov`, allowed and other domains, and the automatic registration. Try the sign-in with a test user before you open the app to your organization.

These parts were also tried only with a replacement: the database copy to Amazon S3, with another S3-compatible server, and the delivery of email, with a local mail server.

## 0.2.0 (2027-01-01)

### Before you update

1. Tell the people who contribute to open source that they now need a blanket approval for each project. Until the OSPO approves it, each of their contributions goes to the normal approval. To get one, they submit **Blanket approval** in the request form. See [Get a blanket approval](https://github.com/KazuyoshiAkiyama/ospo-in-a-bottle/blob/v0.2.0/docs/en/user-guide.md#get-a-blanket-approval).
2. If a script adds projects with `POST /api/projects`, run it as someone who has the permission `project.manage`. The permission `project.create` is no longer enough there. It now lets a person submit a project registration in the request form.

### Not verified

Nobody has signed in with a real Google or Microsoft Entra ID account in this version. The tests use a stand-in for the identity provider. They cover a verified and an unverified email address, the claims `hd` and `xms_edov`, allowed and other domains, and the automatic registration. Try the sign-in with a test user before you open the app to your organization.

These parts were also tried only with a replacement: the database copy to Amazon S3, with another S3-compatible server, and the delivery of email, with a local mail server.

### Changed

- A contribution completes as a notice only when the applicant has a blanket approval for that project.
- Members register a project with a request in the shared form. The form on the project screen is now only for people who manage projects.
- On GitHub, Codeberg, and Bitbucket, a project with the URL of an organization now includes every repository under it. Check the organizations that you already registered.
- The app treats every spelling of a repository URL as one project, and refuses a second registration.
- API and MCP clients can receive three new request types: `project_registration`, `blanket_contribution`, and `community_membership`. The amounts have the new category `membership`.
- The dependencies are updated.
- The SBOM lists every file that Git tracks in the source commit, with its hashes, and with its license if the license is known. The files belong to a source package with the name of the product, and the package view shows the two as one package. The SBOM shows which of these files the image has unchanged at the same path.

### Added

- **Blanket approval.** A member can get approval for contributions to one registered project for one year. Registration, the blanket request, and its yearly renewal always need approval.
- **Community membership.** A request covers the fee, the period, and the contract. After completion, the payment and the number from the accounting system are recorded with the amounts.
- The database update makes the tables of requests and amounts again, and keeps every row. Before that, the app copies the database to `backups/before-034_request_types.sqlite`.

## 0.1.0 (2026-12-31)

The first version with a published image. If you run an older state of the `main` branch, do these steps before you update.

### Before you update

1. If you changed `config/roles.yaml`, make the same changes on the settings page of the version that you run now, before you update. The update keeps a role that was changed there, and resets the others to the defaults. A change to `baseline` is not kept.
2. If you changed other files in `config/`, move only the values that you changed to `org/config/`. See [Change the settings and the guide](https://github.com/KazuyoshiAkiyama/ospo-in-a-bottle/blob/v0.1.0/docs/en/setup-guide.md#change-the-settings-and-the-guide). Do not move `settings.yaml` or `roles.yaml`. Settings that you changed on the settings page stay in the database.
3. Check where Litestream copies the database. If neither `LITESTREAM_BUCKET` nor `OSPO_BACKUP_DIR` is set, the copy is on the same disk as the database, and a disk failure loses both. The app still starts. The log of the `litestream` container and the settings page show a warning until you set one of them.
4. If you use Microsoft Entra ID, add the optional claims `email` and `xms_edov` to the ID token. The app now refuses an email address that the provider did not verify.
5. If you use Google, make sure that everyone signs in with a Google Workspace account. The app now refuses personal Google accounts.
6. If you use another OIDC provider, make sure that it sends `email_verified` as `true` in the ID token or from userinfo. Otherwise nobody can sign in, administrators included.
7. Move the values under `features` in `config/plugins.yaml` to `modules` in `org/config/plugins.yaml`, and move `notifier` and `archive` to `adapters` there. The names `blog`, `library`, `cfp`, `community`, and `mcp` stay the same, so a module that you turned off stays off. Write each value as `true` or `false`. The app no longer accepts other forms, such as `off` or `no`. The app does not start while the old keys are there.
8. Remove `OSPO_ADMIN_EMAILS`, `OSPO_ADMIN_SUBS`, and `CURSOR_APP_ID`. The app no longer reads them. To make someone an administrator, use the settings page.
9. If `APP_BASE_URL` ends with a slash or a path, remove that part. The app does not start with it.
10. If you wrote your own compose file, add the `files` service from `docker-compose.yml`. Without it, the documents and videos of training courses are not backed up.
11. The training course in your settings becomes the first required course. People can now report completion themselves, and it counts at once. To check the records, open **Everyone's training**. In API calls, `education.courseId`, `education.validityMonths`, and `education.guideUrl` no longer change anything.
12. If you have your own `workflows/contribution.yaml` or `forms/contribution.json`, add the two transitions with `guard: noticeAllowed` and `guard: noticeFiled`, and the form field `withinScope`, from the files in `config/`. Without them, every contribution request needs approval. `ospo check` and the log show a warning.
13. Remove calls to `POST /api/contribution-notes`. Contributions now go through `POST /api/applications`. The notices that you already have stay readable. The new requests have no separate contribution date, and the app no longer emits the `ContributionNoteSubmitted` event.

14. Always write `org/config/auth.yaml` with `provider`. The app does not start when it is missing, when the client secret is missing, when the issuer does not start with `https`, or when the identity provider does not answer. After a restart, the app also needs the identity provider once.

### Not verified

Nobody has signed in with a real Google or Microsoft Entra ID account in this version. The tests use a stand-in for the identity provider. They cover a verified and an unverified email address, the claims `hd` and `xms_edov`, allowed and other domains, and the automatic registration. Try the sign-in with a test user before you open the app to your organization.

These parts were also tried only with a replacement: the database copy to Amazon S3, with another S3-compatible server, and the delivery of email, with a local mail server.

### Added

- One form takes every type of request. While a person types, it shows whether approval is needed, why, and what is missing. A contribution request that meets the conditions completes at once as a notice. The OSPO is notified and can send it back. While a request that was sent back is open, new requests from the same person for the same repository go to approval.
- Training has several courses. A course is an external link, in-house material with text, documents, and videos, or an in-person course with dates and sign-up.
- People report completion themselves. The OSPO can check, correct, and revoke the records, and confirm attendance. If a person lacks a required course after a record is revoked, their contributor qualification is suspended too.
- Everyone uses the same screens. A role only adds items, for example the requests to review. Approvers also see their own training, and the phone tabs start with the same items for everyone.
- People apply for a contributor qualification on their account page. The home screen shows the ones that wait for you, and a badge next to a name shows a valid one.
- The first sign-in registers an employee whose email domain is in `allowedDomains`, with the basic permissions only.
- The applicant chooses the manager when manager approval is on.
- The app copies the database before an update changes it. `ospo restore` puts a copy back.
- The settings page shows where the database is copied, and warns when the copy is on the same disk.
- An organization can change settings, the name, the colors, and the guide pages without a rebuild.
- A guide tells employees when they need approval.
- Requests, events, and amounts also have a switch. A module that is off also returns 404 for its pages.
- Other people can contribute modules, with cards on the home page, notifications, and scheduled jobs. `CONTRIBUTING.md` and `modules/_template/` show how. A contributed module is off until you turn it on.
- `ospo init` writes the files for an organization, and `ospo check` checks them.
- Each image has a signed statement of its origin and an SBOM in SPDX 3 format for each processor type, with the known vulnerabilities. See [Check the image](https://github.com/KazuyoshiAkiyama/ospo-in-a-bottle/blob/v0.1.0/docs/en/setup-guide.md#check-the-image).

### Changed

- In a new installation, manager approval and required training are off. Existing installations keep their settings.
- The container runs `ospo start`. A wrong value in a settings file stops the start, and the log names the file.
- The image no longer contains npm. The app starts with Node.js alone.
- Yearly archives and audit digests in local storage are also stored in the database, so the Litestream copy includes them.

### Removed

- Sign-in through Cursor app hosting, and its preview mode.
- The backup scripts for PostgreSQL and the Azure VM setup in `deploy/azure-vm/`. The Azure Blob archive target stays.

### Fixed

- With the development sign-in and without demo mode, a request with a user ID could open a session without a password. The app now refuses it.
- The audit digest covers whole days, and the app makes the digest of a missed day later.
