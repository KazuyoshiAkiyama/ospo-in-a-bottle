<!-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> -->
<!-- SPDX-License-Identifier: CC-BY-4.0 -->

# User guide

This guide explains how applicants and approvers use OSPO in a Bottle. In the implementation, an applicant is the general user role `developer`. Approvers are `manager`, `ospo`, and `legal`.

It does not cover administrator-only operations. For settings and account management, see the [admin guide](admin-guide.md).

## Prerequisites

You need a registered account. Depending on your organization's settings, you sign in with a password, OIDC, or hosted sign-in.

Switch the display language with `JA / EN` in the top right of the screen. The portal remembers your choice the next time you open it.

The general user menu shows projects, qualifications, training, events, inquiries, and contribution notes. Only the OSPO and administrators can see amounts. Only administrators can see settings.

## Sign in

Open the login screen and sign in with your organization's method. For password login, enter your email address and password. Then check that the home screen opens.

Disabled accounts cannot sign in. If you cannot sign in, ask an administrator.

## Change your own password

Only accounts that sign in with a password can change their own password. Open **Account** at the top of the screen. Enter your current password, the new password, and the confirmation. Press **Change password**.

When the change succeeds, the screen shows that the password was changed. Accounts that sign in only with OIDC or hosted sign-in see a message that they do not use a password.

## Training status

Open **Training** in the menu. Check the courses you can take, your status, deadlines, and guidance. Check your training history too.

General users see only their own status. The OSPO and administrators register completion records, manage the company-wide roster, and import and export CSV files. You cannot submit a publication request, or your first contribution request, without a record for the required training.

## Request project registration

Open **Projects** in the menu. Review the projects that have been reviewed. Enter a name and a repository URL. Register the project as a candidate.

Requested projects are saved as candidates. Candidates you requested appear on your own screen. The OSPO and administrators decide whether a project is allowed, conditionally allowed, or prohibited.

## Apply for a qualification

Open **Qualifications** in the menu. Check the status of your qualification. If you can apply, enter the scope and your accounts, then submit.

You can register accounts for several services. The OSPO and administrators review, return, and grant qualifications, and edit other people's qualifications. Managers can see pending consent for the applicants they supervise.

## Request event registration and attendance

Open **Events** in the menu. Enter the event name and URL. Request registration. Open a registered event. Start a request to attend, speak, or sponsor.

Registration requests from general users are saved as candidates. The OSPO and administrators publish, formally register, or reject them.

## Requests, inquiries, and contribution notes

Create a contribution or publication request from **New request**. Save it as a draft or submit it. Send an inquiry from **Inquiries**. Record a contribution that meets the conditions from **Contribution notes**.

You can fix and resubmit a request that was returned. A prohibited project shows the reason and blocks submission.

## Decide approvals

Approvers open a request from the pending approvals on the home screen or from the request screen. Review the contents. Choose approve, return, or reject. Write a comment when you return or reject.

Managers decide the requests they supervise. The OSPO decides next. Legal decides requests that reached legal review. General users cannot approve their own requests.

## Use the portal from an MCP client

When an administrator enables MCP, the account page shows "MCP access tokens". MCP lets an MCP client, such as an AI assistant, use the portal. A token acts as you, with the same permissions as your current roles.

1. Open "Account" at the top of the screen.
2. Select "Create token". Enter a name, and choose the access and the expiry.
3. Select "Create token". The token is shown only once, so store it somewhere safe.
4. Open "Client setup". Copy the endpoint and the example configuration into your MCP client. Replace `YOUR_TOKEN` with the token you created.

Access is either "Read only" or "Read and create drafts". Read only lets you search and read your applications, projects, events, your training, and the inquiries you may see. Read and create drafts also creates application drafts and inquiries. MCP never submits a draft. Review it and submit it from the portal. Approvals, submissions, role changes, settings changes, and deletions are not available through MCP.

The list shows each token's name, its first characters, access, expiry, and last use. Select "Revoke" to disable a token you no longer use. Expired and revoked tokens stop working. When an account is disabled, that person's tokens stop working too.

Use an MCP client that can send an `Authorization: Bearer <token>` header. Clients that can only connect with OAuth are not supported yet.

## Verify

After an operation, check that the item you submitted appears on your screen. Then check that the number of pending approvals appears on the approver's home screen. Also check that action buttons you have no permission for do not appear.
