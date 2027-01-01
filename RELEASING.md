<!-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> -->
<!-- SPDX-License-Identifier: CC-BY-4.0 -->

# Release a version

When you push a version tag, the `Release` workflow builds the image, writes its SBOM, and scans it. It stops on a high or critical vulnerability that has a fix. After your approval, it scans the image again and publishes it to the GitHub container registry.

## Before the first release

1. In the repository settings, create the environment `release`, and add yourself as a required reviewer. The workflow then waits for your approval before it publishes. Without a reviewer, it stops. On a private repository, GitHub offers reviewers only with some plans.
2. In **Settings** > **Advanced Security**, turn on private vulnerability reporting. `SECURITY.md` sends reporters there.

## Each release

1. In `CHANGELOG.md`, replace `not released` in the heading of the version with the date, for example `## 0.1.0 (2027-01-15)`. The first version is 0.1.0. For later versions, raise the second number when **Before you update** has a step. Otherwise, raise the third number.
2. Try the update from the previous version, and the way back. For the first version, build the previous image from an older commit of `main`.
   1. Start the previous image with a test database.
   2. Start the new image with the same database, and check that the data is there.
   3. Stop the app and Litestream, and run `ospo restore` with the copy that the update made.
   4. Start the previous image again.
3. Merge the change to `main`, and wait until CI succeeds.
4. Push the tag: `git tag v0.1.0 && git push origin v0.1.0`.
5. When the jobs `checks` and `image` have succeeded, read the scan in the summary of the workflow run, and approve the `release` environment.
6. After the first release, open the package on GitHub and make it public.

After the release, add a heading for the next version to `CHANGELOG.md`, for example `## 0.1.1 (not released)`.

To fix an older version, create a branch from its tag, for example `feat/fix-0.1`. Add the fix and the changelog entry there. When CI succeeds on the branch, push the new tag from it. Then make the same fix and changelog entry on `main`.

Never move a published tag. If a release is wrong, publish a new version. If a step fails after the image was pushed, publish a new version too.

## Between releases

Two workflows run every day. GitHub stops scheduled workflows after 60 days without activity in the repository. Turn them on again under **Actions**.

- `Deploy documentation` scans the latest published image again, and updates the SBOM pages.
- `Dependency update` updates the npm packages within the ranges of `package.json`, the base image, and spdx3tohtml, which makes the SBOM pages. It uses npm packages that are at least 3 days old, unless a younger one fixes a vulnerability. It takes the spdx3tohtml that npm marks as `latest` at once, also a new major version. It opens a pull request, or renews the open one. It counts a vulnerability as fixed only after a new scan of the lock file, which includes development packages. When CI and the image scan pass, and the image scan does not find it again, it merges without your approval. If `main` moved during the test, a new run tests the update again on the new `main`. Do not push to the branch of the update, because the next run replaces it. Without an update, it scans `main`. When you start it by hand, it only tests the updates, unless you turn off **dry-run**.

No step up to the tag of a patch version uses Claude Haiku. The workflow asks it only about vulnerabilities that no update fixed, after the merge. Its drafts say whether the app reaches them, and are in the summary of the run. Such a run ends as failed in the job "Vulnerabilities wait for you", every day until an update fixes them or `security/not-affected.json` on `main` has an entry for each.

These parts need you:

| Task | Where |
| --- | --- |
| An update whose CI or scan failed | The open pull request. Its title starts with "Action needed" |
| A vulnerability that no update fixed | The summary of the failed run |
| A new major version of a package. The summary of the run lists it | Change `package.json` |
| A new major version of Node.js. No workflow reports it | Change the `Dockerfile` |
| The judgment that a vulnerability does not affect the app | The draft pull request from `triage/not-affected`. Set `approved` to `true` for each entry that you agree with, and merge. The judgment changes the SBOM. It does not let a release pass the scan |
| Publishing the fix of a vulnerability | The waiting `Release` run. See [Automatic patch versions](#automatic-patch-versions) |
| Publishing any other change | A new version, as in [Each release](#each-release) |
| Newer versions of Trivy, bomsmith, and reuse. No workflow reports them | Change `.github/actions/sbom-tools/action.yml` |

## Automatic patch versions

After each daily update, the `Patch release` workflow compares the published image with `main`. When `main` fixes a known vulnerability of the published image, the workflow does these steps:

1. It adds the notes of the next patch version to `CHANGELOG.md`. The notes list the fixed vulnerabilities, the updated dependencies, the other commits, the scan, and the parts that nobody verified.
2. It pushes that commit and the version tag together. If the tag exists or `main` moved, neither goes in.
3. It starts the `Release` workflow, which waits for your approval of the `release` environment. Nothing is published without it.

Read the notes and the scan in the summary of the `Release` run. Then approve it, or reject it. When you do nothing, GitHub ends the run after 30 days. After a rejection, the workflow prepares the next version once the newest tag is 3 days old. `CHANGELOG.md` keeps the rejected version. To stop this, disable the `Patch release` workflow under **Actions**.

The statement under **Not verified** goes into each automatic version. It stays until you release a version by hand without it.

The workflow makes no version in these cases:

- An earlier version still waits for its approval.
- The newest version tag points to a commit that is less than 3 days old.
- No version is published yet.
- A version that is not published has steps under **Before you update**, or `CHANGELOG.md` prepares another version number. The run fails, and you release that version yourself.
- The image of `main` still has a high or critical vulnerability that has a fix. The run fails.

When a run on a schedule, or a run that another workflow started, fails or runs out of time, its last job mentions you in a comment. The comment is on the open update, or else on the commit. No workflow opens an issue. A release that you reject also ends as failed, so it can bring such a comment.

To try the steps, start `Patch release` by hand. **rehearsal** is on by default. The run then pushes only a tag such as `rehearsal-v0.1.1`, and `main` stays as it is. A `Release` run on such a tag waits for the approval, but it has no job that publishes. Afterwards, cancel the run and delete the tag: `git push origin :refs/tags/rehearsal-v0.1.1`.

## Settings for the daily update

The `Dependency update` workflow needs two settings:

1. In **Settings** > **Actions** > **General**, turn on **Allow GitHub Actions to create and approve pull requests**. Without it, the workflow leaves the update on a branch and fails.
2. Create the environment `triage`, limit it to the `main` branch, and add the secret `ANTHROPIC_API_KEY`. Without it, updates still go in, but vulnerabilities that wait for you have no drafts.
