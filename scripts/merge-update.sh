#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail

if [ "$DRY_RUN" = true ]; then
  echo "Dry run. CI and the scan passed: $PASSED"
  git push --quiet origin --delete "$BRANCH"
  exit 0
fi

if [ "$(gh pr list --state merged --head "$BRANCH" --json number --jq length)" != 0 ]; then
  gh workflow run pages.yml --ref main
  exit 0
fi

gh pr list --state open --limit 100 --json number,headRefName --jq '.[] | select((.headRefName | startswith("update/dependencies-")) and .headRefName != env.BRANCH) | .number' | while read -r number; do
  gh pr close "$number" --delete-branch --comment "A newer update replaces this one."
done

if [ "$(gh pr list --state open --head "$BRANCH" --json number --jq length)" = 0 ]; then
  gh pr create --base main --head "$BRANCH" --title "Update the dependencies" --body-file "$1"
fi
if [ "$PASSED" != true ]; then
  echo "CI or the scan did not pass, so the pull request waits for the owner"
  exit 0
fi
# CI tested the update on top of this commit of main only.
if [ "$(git ls-remote origin refs/heads/main | cut -f1)" != "$BASE" ]; then
  echo "main moved during the test. The next run makes a new update"
  exit 0
fi
gh pr merge "$BRANCH" --merge --match-head-commit "$COMMIT" --delete-branch
# A push that a workflow makes starts no other workflow.
gh workflow run pages.yml --ref main
