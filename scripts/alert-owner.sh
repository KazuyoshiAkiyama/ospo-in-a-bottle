#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail

run="repos/$GITHUB_REPOSITORY/actions/runs/$RUN_ID"
jobs=$(gh api --paginate "$run/jobs" --jq '.jobs[] | select(.conclusion | IN("success", "skipped") | not) | "- \(.name): \(.conclusion)"')
body="@$GITHUB_REPOSITORY_OWNER **$WORKFLOW failed.** These jobs did not succeed:

${jobs:-- The run did not start any job}

Run: $GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$RUN_ID"
echo "$body" >> "$GITHUB_STEP_SUMMARY"

open=
if [ "$WORKFLOW" = "Dependency update" ]; then open=$(scripts/update-pulls.sh); fi
if [ -n "$open" ]; then
  gh pr comment "$(sed -n '1s/ .*//p' <<< "$open")" --body "$body"
else
  gh api --silent "repos/$GITHUB_REPOSITORY/commits/$SHA/comments" -f body="$body"
fi
