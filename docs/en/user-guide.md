<!-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> -->
<!-- SPDX-License-Identifier: CC-BY-4.0 -->

# User guide

This guide explains how applicants and approvers use OSPO in a Bottle. Every active user can act as an applicant, whatever their role. An approver is a user who has permission to decide requests. Among the standard roles, `manager`, `ospo`, `legal`, and `admin` have that permission.

It does not cover administrator-only operations. For settings and account management, see the [admin guide](admin-guide.md).

## Prerequisites

You need a registered account. Depending on your organization's settings, you sign in with a password, OIDC, or hosted sign-in.

Switch the display language with `JA / EN` in the top right of the screen. The portal remembers your choice the next time you open it.

The menu shows projects, qualifications, training, events, inquiries, and contribution notes to everyone. Amounts and settings appear only for users who have permission. With the standard roles, the OSPO and administrators can see amounts, and administrators can see settings. Where this guide names a role, such as "the OSPO and administrators", it describes the standard roles.

## Sign in

Open the login screen and sign in with your organization's method. For password login, enter your email address and password. Then check that the home screen opens.

Disabled accounts cannot sign in. If you cannot sign in, ask an administrator.

## Change your own password

Only accounts that sign in with a password can change their own password. Open **Account** at the top of the screen. Enter your current password, the new password, and the confirmation. Press **Change password**.

When the change succeeds, the screen shows that the password was changed. Accounts that sign in only with OIDC or hosted sign-in see a message that they do not use a password.

## Check your own permissions

Open **Account** at the top of the screen. **My permissions** lists what you can do now and where each permission comes from. The origin is **Baseline** for what everyone has, the name of a role, or **Individual** for a permission given only to you. A permission with an end date shows its last day. If you need a change, ask an administrator.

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

## Event list and your status

Open **Events** in the menu. Upcoming events are listed by date, earliest first. Finished events are grouped under **Past events**.
You can filter by search, month, online or in person, CFP open, and your own requests and drafts.
Each event shows the days left until the CFP deadline and the status of your own attendance and talk requests, such as draft saved, requested, attendance approved, or speaking.

## Request attendance or a talk

Open a registered event that has not finished and select **Request attendance** or **Request to speak**. A draft is created right away with the event name, URL, and date filled in, so you only enter what is missing, such as the purpose of attendance.
If you already have a request for the same event that was not rejected, the existing request opens instead of creating a new one.
You can follow the request on the event page under **Request progress** and in the request list.
The current request flow has no withdrawal action.

## CFP drafts

Select **CFP draft** on an event page to open your draft for that event. You can write the talk title, abstract, intended audience, takeaways, outline, speaker bio, talk length, and talk format.
The title, abstract, and bio show a character count and a limit. The OSPO can set the limits for each event.
Select **Copy** next to a field to copy it for pasting into the external CFP site. **Open CFP site** takes you to the CFP site.
**Before you submit** covers confidential information, manager or employer approval, and the license and copyright of your slides.
Select **Use this bio as the starting point for future events** and save to reuse your bio in drafts for later events.
Select **Save** to save the draft. You can also record the CFP result: preparing, submitted, accepted, or declined.
Use **Share** to pick colleagues. Only those people, the OSPO, and administrators can see the draft and comment on it.
The author of a draft that is not yet submitted receives a notice 7 days, 3 days, and 1 day before the CFP deadline, and on the deadline day.
**Create talk request from this draft** creates a talk request draft with the talk title and abstract filled in. The talk request then follows the usual approval flow.

## Requests, inquiries, and contribution notes

Create a contribution or publication request from **New request**. Approvers can create their own requests too. Save it as a draft or submit it. Send an inquiry from **Inquiries**. Record a contribution that meets the conditions from **Contribution notes**.

You can fix and resubmit a request that was returned. A prohibited project shows the reason and blocks submission.

## Decide approvals

The home screen shows approvers their pending approvals first. On a phone, the tabs are the pending approvals, the list, and home. Open a request from the pending approvals or from the request screen. Review the contents. Choose approve, return, or reject. Write a comment when you return or reject.

Managers decide the requests they supervise. The OSPO decides next. Legal decides requests that reached legal review. Administrators can decide at every stage, whoever is assigned. Except in demo mode, nobody can approve their own request.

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
