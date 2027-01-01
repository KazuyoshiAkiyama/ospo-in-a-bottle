#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail

base=$(git rev-parse HEAD)
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add package.json package-lock.json Dockerfile .github/actions/sbom-tools/action.yml THIRD_PARTY_NOTICES.md src/generated/third-party-notices.json
git diff --quiet || { echo "An update must not change other files" >&2; git diff --stat >&2; exit 1; }
branch=
if [ "$DRY_RUN" != true ]; then branch=$(scripts/update-pulls.sh | sed -n '1s/.* //p'); fi
branch=${branch:-update/dependencies-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT}
# main is the only parent, so that nothing else from an open update can reach main.
commit=$(git commit-tree "$(git write-tree)" -p "$base" -m "Update the dependencies")
head=$(git ls-remote origin "refs/heads/$branch" | cut -f1)
git push --quiet --force-with-lease="refs/heads/$branch:$head" origin "$commit:refs/heads/$branch"
{ echo "branch=$branch"; echo "commit=$commit"; } >> "$GITHUB_OUTPUT"
