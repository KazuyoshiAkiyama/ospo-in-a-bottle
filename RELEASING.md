<!-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> -->
<!-- SPDX-License-Identifier: CC-BY-4.0 -->

# Release a version

The `Release` workflow builds the image and publishes it to the GitHub container registry when you push a version tag.

## Before the first release

1. In the repository settings, create the environment `release`, and add yourself as a required reviewer. The workflow then waits for your approval before it publishes. Without a reviewer, it stops. On a private repository, GitHub offers reviewers only with some plans.
2. In **Settings** > **Advanced Security**, turn on private vulnerability reporting. `SECURITY.md` sends reporters there.

## Each release

1. In `CHANGELOG.md`, replace `not released` in the heading of the version with the date, for example `## 0.1.0 (2027-01-15)`. The first version is 0.1.0. For later versions, raise the second number when **Before you update** has a step. Otherwise, raise the third number.
2. Try the update from the previous version, and the way back:
   1. Start the previous image with a test database.
   2. Start the new image with the same database, and check that the data is there.
   3. Stop the app and Litestream, and run `ospo restore` with the copy that the update made.
   4. Start the previous image again.
3. Merge the change to `main`, and wait until CI succeeds.
4. Push the tag: `git tag v0.1.0 && git push origin v0.1.0`.
5. Approve the `release` environment in the workflow run.
6. After the first release, open the package on GitHub and make it public.

After the release, add a heading for the next version to `CHANGELOG.md`, for example `## 0.1.1 (not released)`.

To fix an older version, create a branch from its tag, for example `feat/fix-0.1`. Add the fix and the changelog entry there. When CI succeeds on the branch, push the new tag from it. Then make the same fix and changelog entry on `main`.

Never move a published tag. If a release is wrong, publish a new version. If a step fails after the image was pushed, publish a new version too.
