#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail

base=$(git rev-parse HEAD)
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add package.json package-lock.json Dockerfile .github/actions/sbom-tools/action.yml THIRD_PARTY_NOTICES.md src/generated/third-party-notices.json
git diff --quiet || { echo "An update must not change other files" >&2; git diff --stat >&2; exit 1; }
parents=(-p "$base")
branch=
if [ "$DRY_RUN" != true ]; then branch=$(scripts/update-pulls.sh | sed -n '1s/.* //p'); fi
if [ -n "$branch" ]; then
  # With the old head as a second parent, the open pull request gets the new update without a force push.
  git fetch --quiet origin "refs/heads/$branch"
  parents+=(-p "$(git rev-parse FETCH_HEAD)")
else
  branch="update/dependencies-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
fi
commit=$(git commit-tree "$(git write-tree)" "${parents[@]}" -m "Update the dependencies")
git push --quiet origin "$commit:refs/heads/$branch"
{ echo "branch=$branch"; echo "commit=$commit"; } >> "$GITHUB_OUTPUT"
