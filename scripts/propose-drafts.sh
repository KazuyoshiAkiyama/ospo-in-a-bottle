#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail

branch=triage/not-affected
file=security/not-affected.json
proposed=()
if git fetch --quiet origin "$branch" 2> /dev/null; then
  git show "FETCH_HEAD:$file" > "$RUNNER_TEMP/proposed.json"
  proposed=("$RUNNER_TEMP/proposed.json")
fi
count=$(node scripts/vulnerability-triage.mjs drafts "$1" "${proposed[@]}")
pulls() { gh pr list --state "$1" --head "$branch" --json number --jq length; }
if [ "$count" = 0 ]; then
  # An earlier run can have pushed the branch and then failed to open the pull request.
  if [ ${#proposed[@]} = 0 ] || [ "$(pulls all)" != 0 ]; then exit 0; fi
else
  if [ ${#proposed[@]} -gt 0 ]; then git switch --quiet --create "$branch" FETCH_HEAD; else git switch --quiet --create "$branch"; fi
  cp "$1/not-affected.json" "$file"
  git config user.name "github-actions[bot]"
  git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
  git commit --quiet --message "Draft: vulnerabilities that do not affect the app" -- "$file"
  git push --quiet origin "$branch"
fi
if [ "$(pulls open)" = 0 ]; then
  gh pr create --draft --base main --head "$branch" --title "Your approval needed: vulnerabilities that do not affect the app" \
    --body "@$GITHUB_REPOSITORY_OWNER Claude Haiku wrote these drafts. Check each entry of \`$file\` against the code. To approve an entry, set \`approved\` to \`true\`. Keep the entries that you reject at \`false\`, so that nobody proposes them again. Then merge. The SBOM says \"not affected\" only for approved entries, and only for the version that they name."
fi
