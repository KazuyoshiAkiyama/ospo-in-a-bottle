#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail

run="repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID"
jobs=$(gh api --paginate "$run/jobs" --jq '.jobs[] | select(.conclusion | IN(null, "success", "skipped") | not) | "- \(.name): \(.conclusion)"')
body="@$GITHUB_REPOSITORY_OWNER **$GITHUB_WORKFLOW failed.** These jobs failed, ran out of time, or were cancelled:

$jobs

Run: $GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID"
echo "$body" >> "$GITHUB_STEP_SUMMARY"

open=
if [ "$GITHUB_WORKFLOW" = "Dependency update" ]; then open=$(scripts/update-pulls.sh); fi
if [ -n "$open" ]; then
  gh pr comment "$(sed -n '1s/ .*//p' <<< "$open")" --body "$body"
else
  gh api --silent "repos/$GITHUB_REPOSITORY/commits/$GITHUB_SHA/comments" -f body="$body"
fi
