<!-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> -->
<!-- SPDX-License-Identifier: CC-BY-4.0 -->

# User guide

This guide explains how applicants and approvers use OSPO in a Bottle. Every active user can act as an applicant, whatever their role. An approver is a user who has permission to decide requests. Among the standard roles, `manager`, `ospo`, `legal`, and `admin` have that permission.

It does not cover administrator-only operations. For settings and account management, see the [admin guide](admin-guide.md).

## Prerequisites

You need a registered account. Depending on your organization's settings, you sign in with a password or OIDC.

Switch the display language with `JA / EN` in the top right of the screen. The portal remembers your choice the next time you open it.

The menu shows projects, training, events, and inquiries to everyone. Community, Blog, and Library appear when your organization has turned the feature on and you have permission to read it. The list of qualifications, amounts, and settings appear only for users who have permission. With the standard roles, the OSPO and administrators can see the list of qualifications and amounts, and administrators can see settings. Where this guide names a role, such as "the OSPO and administrators", it describes the standard roles.

## Sign in

Open the login screen and sign in with your organization's method. For password login, enter your email address and password. Then check that the home screen opens.

Disabled accounts cannot sign in. If you cannot sign in, ask an administrator.

## Change your own password

Only accounts that sign in with a password can change their own password. Open **Account** at the top of the screen. Enter your current password, the new password, and the confirmation. Press **Change password**.

When the change succeeds, the screen shows that the password was changed. Accounts that sign in only with OIDC see a message that they do not use a password.

## Check your own permissions

Open **Account** at the top of the screen. **My permissions** lists what you can do now and where each permission comes from. The origin is **Baseline** for what everyone has, the name of a role, or **Individual** for a permission given only to you. A permission with an end date shows its last day. If you need a change, ask an administrator.

## Take training

Open **Training** in the menu. It lists the published courses, and your status for each one: not completed, completed, or expired.

1. Select **Take this course**. An external course opens in a new tab. For in-house material, you read the text and open the documents and videos on the same screen.
2. When you finish, select **I completed this**. The app records it at once, and the status changes to **Completed**.

For an in-person course, first select **See dates and sign up**, and choose a date. You can select **I completed this** once that date has started. The app also records your completion when the OSPO confirms your attendance.

If your organization requires training for a request, you cannot submit the request until you have completed every required course. If the OSPO revokes a record, you cannot report that course again yourself. Contact the OSPO.

**Training history** shows your past records. People with permission to manage training also see **Manage training** and **Everyone's training** below it. The [admin guide](admin-guide.md#manage-training) explains them.

## Get approval to contribute

You can get approval for contributions in two ways.

- **Approval for each contribution.** You submit a request for every contribution and wait for its approval. You can start at once.
- **Blanket approval.** You get approval for your contributions to one project for one year. During that year, you only file a notice for each contribution, and you do not wait for approval.

### Get a blanket approval

1. Open **Account** and apply for a contributor qualification. Skip this step if you have a valid one.
2. Open **Projects** in the menu and check whether the project is approved.
3. If the project is not in the list, press **Request a project registration** and submit the request. The OSPO checks that the project is suitable for contributions.
4. In a new request, select **Blanket approval**. Enter the project, your role in the project, the scope of your contributions, and the purpose.

A project registration and a blanket approval always need approval. On GitHub, Codeberg, and Bitbucket, the URL of an organization includes every repository under it. A blanket approval covers only the URLs of the project that you select. To get approval for a whole organization, select the project that is registered with the URL of the organization.

### Renew a blanket approval

A blanket approval is valid for one year. The approved request shows the last day. To renew it, submit it again from that screen. The renewal needs approval too.

A blanket approval has no effect in these cases, and each contribution needs approval again:

- The year has ended.
- The project approval has ended, or the project is prohibited or needs a new review.
- Your contributor qualification has ended or is suspended.
- The OSPO sent the blanket approval back.

## Apply for a qualification

A contributor qualification confirms in advance who may contribute to open source at work, and what work it covers.

Open **Account** at the top of the screen. Check the status of your qualification under **Contributor qualification**. If you can apply, open **Apply for a qualification**, enter the scope and your accounts, then submit.

You can register accounts for several services. The OSPO and administrators review, return, and grant qualifications, and edit other people's qualifications. A qualification that waits for consent or a grant appears on the home screen of the people who decide it. The OSPO and administrators see everyone's qualifications under **Qualifications** in the menu.

The name of a person with a valid qualification has a badge. Everyone sees the badge. A pending, expired, or suspended qualification has none, and posts in Community do not show it. If the record of a required course is revoked, your qualification is suspended too. Complete the course again and ask the OSPO to record it. After that, you can apply for the qualification again.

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

### Files for talks and exhibits

A talk request needs the slides or documents for approval. After you submit the request, add the files that you present and the files from after the talk. Use **Files added after the request** on the request screen. You can add several files of each kind.

In a sponsorship or exhibit request, you can add a file about the exhibit, the equipment, the items that you rent at the venue, and the staff shifts. The form has a spreadsheet for you to download and fill in. You can also add this file after you submit the request.

People who can see the request can open its files.

### Report after approval

After an attendance, talk, or sponsorship request is approved, the applicant reports the result to complete it.

1. Open the approved request.
2. Under **What you report**, enter the result, such as what you learned or presented.
3. Press **Report and complete**.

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

## Requests and inquiries

Open **New request**. Under **Type**, select a contribution, a publication, a project registration, a blanket approval, a community membership, event attendance, a talk, or a sponsorship. Approvers can create their own requests too. Save the request as a draft or submit it.

### Enter projects, URLs, and licenses

- **Project.** In a contribution or a blanket approval, select a registered project from the list. If the project is not there, select **Not in the list (request registration)**. The registration form opens in a new tab. After you submit it and return to the first tab, the list shows the project as **provisional: registration not approved yet**. You can request a contribution to a provisional project, but that request needs approval. The review can go on, but the last approval is possible only after the project registration is approved. In a blanket approval, you can select only approved projects.
- **URLs.** Select **Add a URL** to enter several URLs. A contribution completes without approval only when every repository meets the conditions.
- **License.** Select a license from the SPDX License List. Join the next one with `OR`, `AND`, or `WITH`, for example `MIT OR Apache-2.0`. If a license is not in the list, you can describe it in your own words.

### When a contribution needs approval

While you type, **Is approval needed?** shows whether the request needs approval, and why. A contribution request completes at once as a notice, without approval, when it meets all of these conditions:

- Every upstream repository is registered as a pre-approved or conditionally approved project.
- The change is within the approved scope.
- You have a valid contributor qualification.
- You have a valid blanket approval for the project.
- You completed every required course.
- You confirmed that you checked the CLA or DCO, and that the change contains no confidential information.

If a condition is missing, you can still submit from the same form, and the request goes to the normal approval. A request that was sent back also goes to approval, even when it meets the conditions. Until the review of that request ends, your new contribution requests for the same repository go to approval too. Your organization can also require approval for every request.

You can fix and resubmit a request that was returned. A prohibited project shows the reason and blocks submission.

### Copy and export requests

- **Copy.** On a request, select **Create a new request from this one** to get a draft with the same contents. Files and confirmations are not copied.
- **Export.** You can export from the request list and from a request, for example to Excel. You can export the requests that you can see. The Excel file has one sheet for each type of request.

### Inquiries

Open **Inquiries** to see the list, and select **Create an inquiry** to send one. You can filter the list by status, category, and keyword.

The OSPO can forward another person's inquiry to you. The list then marks it as **Forwarded to me**. Open it and write under **Messages with recipients**. You can see only the inquiries that are forwarded to you. The OSPO and the recipients see these messages. The person who made the inquiry does not.

### Community membership

To join a foundation or community as a member, request a community membership. Enter the fee and its currency, the membership period, and whether the company signs a contract. A free membership needs approval too. Unless you answer **No** for the contract, the legal team also reviews the request.

Approval of a membership does not approve contributions. To contribute, you still need approval for each contribution or a blanket approval.

## Blog and library

**Blog** has posts from your organization. **Library** has contribution case studies, articles on OSS licenses, and guides. In both, you can filter by search text, language, and tag.

### Write an article

1. Open **Blog** or **Library** and press **Write**.
2. Enter the title, summary, and body. In the library, also choose a category.
3. To continue later, press **Save draft**. When the article is ready, press **Ask to publish**.

Only you and the users who have permission to edit or publish articles can see your draft. With the standard roles, those users are the OSPO and administrators. Your drafts are under **My articles**. If an article is returned, fix it and ask again. If you edit an article after you asked to publish it, press **Ask to publish** again. Only users who have permission to edit articles by others can edit a published article.

### Receive blog posts by email

Open **Account** at the top of the screen and turn on **Email me new blog posts**. It is off by default. To stop the emails, turn it off on the same screen. You can also open the **Unsubscribe** link in an email and press **Unsubscribe**. The emails do not stop until you press the button. You do not need to sign in.

## Community

In **Community**, users talk to each other in short posts and replies.

- To post, enter the text, choose tags such as **Question** if you need them, and press **Post**.
- To reply, open the thread of the post.
- To notify someone, write `@` and the part of their email address before the `@`. Suggestions appear while you type.
- To react, press an icon below the post. Press it again to remove the reaction.
- To change your own post, use **Edit** or **Delete**.

You receive a notice when someone replies to your thread or your reply. Press **Mute notifications** to stop the notices for one thread. You cannot reply to a locked thread.

To report an inappropriate post, press **Report** and enter the reason. The report is added to **Inquiries**. Only you and the users who have permission to view community reports can read it.

## Decide approvals

Everyone uses the same screens. If you have permission to approve, these items are added:

- **Waiting for your review** is at the top of the home screen.
- **To review** is in the menu and in the tabs on a phone.
- The request list lets you switch between **All** and **To review**.

Approvers create their own requests, join events, and send inquiries from the same screens.

Open a request from the pending approvals or from the request screen. Review the contents. Choose approve, return, or reject. Write a comment when you return or reject.

If your organization requires manager approval, you choose a manager when you make the request. That manager decides first, and then the OSPO. Otherwise, the OSPO decides first. Legal decides requests that reached legal review. Administrators can decide at every stage, whoever is assigned. Except in demo mode, nobody can approve their own request.

## Use the portal from an MCP client

When an administrator enables MCP, the account page shows **MCP access tokens**. MCP lets an MCP client, such as an AI assistant, use the portal. A token acts as you. It can use only the permissions that you chose for it and that you still have.

1. Open **Account** at the top of the screen.
2. Press **Create token**. Enter a name, and choose the access for each area and the expiry.
3. Press **Create token**. The token is shown only once, so store it somewhere safe.
4. Open **Client setup**. Copy the endpoint and the example configuration into your MCP client. Replace `YOUR_TOKEN` with the token you created.

For each area, choose **Read**, **Create**, or both. The form offers only the permissions that you have, for the features that are on. At first, every **Read** is selected.

| Area | Read | Create |
| --- | --- | --- |
| Requests | Search your own requests, and open the requests you may see | Request drafts |
| Projects | Projects you may see | None |
| Training | Your training | None |
| Inquiries | Your inquiries. With permission to view all inquiries, everyone's inquiries, except community reports from other people | Inquiries |
| Events | Events | None |
| CFP | None | Read, create, and update your CFP drafts |
| Blog | Published posts | Post drafts |
| Library | Published articles | Article drafts |
| Community | Posts and replies | None |

**Create** for CFP includes **Read** for events. Review each draft, then submit it or ask for publication in the portal. A token cannot approve, submit, publish, post in the community, change roles or settings, or delete.

The list shows each token's name, its first characters, access, expiry, and last use. You can have up to 10 active tokens.

Press **Revoke** to disable a token you no longer use. Expired and revoked tokens stop working. A person's tokens also stop working when the account is disabled or the person loses permission to create tokens.

Use an MCP client that can send an `Authorization: Bearer <token>` header. Clients that can only connect with OAuth are not supported yet.

## Verify

After an operation, check that the item you submitted appears on your screen. Then check that the number of pending approvals appears on the approver's home screen. Also check that action buttons you have no permission for do not appear.
