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
- `Dependency update` updates the npm packages within the ranges of `package.json`, and the base image. It uses npm packages that are at least 3 days old, unless a younger one fixes a vulnerability. It opens a pull request, and merges it when CI and the image scan pass and `main` did not move during the test. Without an update, it scans `main`. When you start it by hand, it only tests the updates, unless you turn off **dry-run**.

Claude Haiku writes a draft for each vulnerability and for each new major version of the npm packages in `package.json`. The drafts are in the pull request and in the summary of the run.

These parts need you:

| Task | Where |
| --- | --- |
| An update whose CI or scan failed | The open pull request |
| A new major version of a package | Change `package.json` |
| A new major version of Node.js. No workflow reports it | Change the `Dockerfile` |
| The judgment that a vulnerability does not affect the app | The draft pull request from `triage/not-affected`. Set `approved` to `true` for each entry that you agree with, and merge. The judgment changes the SBOM. It does not let a release pass the scan |
| Publishing a fix that is on `main` | A new version, as in [Each release](#each-release) |
| Newer versions of Trivy, bomsmith, and spdx3tohtml | `.github/actions/sbom-tools/action.yml` |

The `Dependency update` workflow needs two settings:

1. In **Settings** > **Actions** > **General**, turn on **Allow GitHub Actions to create and approve pull requests**. Without it, the workflow leaves the update on a branch and fails.
2. Create the environment `triage`, limit it to the `main` branch, and add the secret `ANTHROPIC_API_KEY`. Without it, updates still run, and there are no drafts.
