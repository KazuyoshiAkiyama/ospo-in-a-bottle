#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0
# Puts the drafts of "not affected" into a pull request. Nothing merges it but the owner, and the merge is the approval.
set -euo pipefail

branch=triage/not-affected
file=security/not-affected.json
[ "$(node scripts/vulnerability-triage.mjs drafts "$1")" -gt 0 ] || exit 0

keys() { jq -r '.[] | "\(.id) \(.name) \(.version)"' "$1" | sort; }
if git fetch --quiet origin "$branch" 2> /dev/null; then
  git show "FETCH_HEAD:$file" > "$RUNNER_TEMP/proposed.json"
  # The owner has already seen these, and may have closed the pull request.
  if [ -z "$(comm -23 <(keys "$file") <(keys "$RUNNER_TEMP/proposed.json"))" ]; then exit 0; fi
  cp "$file" "$RUNNER_TEMP/drafts.json"
  git checkout --quiet -- "$file"
  git switch --quiet --create "$branch" FETCH_HEAD
  cp "$RUNNER_TEMP/drafts.json" "$file"
else
  git switch --quiet --create "$branch"
fi
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git commit --quiet --message "Draft: vulnerabilities that do not affect the app" -- "$file"
git push --quiet origin "$branch"
if [ "$(gh pr list --state open --head "$branch" --json number --jq length)" = 0 ]; then
  gh pr create --draft --base main --head "$branch" --title "Draft: vulnerabilities that do not affect the app" \
    --body "Claude Haiku wrote these drafts. Check each entry of \`$file\` against the code, and remove the ones that you do not agree with. When you merge, the SBOM says \"not affected\" for the rest. A judgment counts only for the version that it names."
fi
