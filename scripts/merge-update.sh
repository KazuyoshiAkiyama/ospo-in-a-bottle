#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail

if [ "$DRY_RUN" = true ]; then
  echo "Dry run. CI and the scan passed: $PASSED"
  [ -z "$BRANCH" ] || git push --quiet origin --delete "$BRANCH"
  exit 0
fi

open=$(scripts/update-pulls.sh)
number=
while read -r pull branch; do
  [ -n "$pull" ] || continue
  if [ "$branch" = "$BRANCH" ]; then number=$pull; continue; fi
  gh pr close "$pull" --delete-branch --comment "A newer check of the dependencies replaces this update."
done <<< "$open"
[ -n "$BRANCH" ] || exit 0

git fetch --quiet origin main
if ! git merge-base --is-ancestor "$COMMIT" FETCH_HEAD; then
  if [ -n "$number" ]; then
    gh api --silent --method PATCH "repos/$GITHUB_REPOSITORY/pulls/$number" -F "body=@$1"
  else
    gh pr create --base main --head "$BRANCH" --title "Update the dependencies" --body-file "$1"
  fi
  # A pull request of GITHUB_TOKEN starts no workflow, so this shows the result of this run on it.
  gh api --silent "repos/$GITHUB_REPOSITORY/statuses/$COMMIT" -f context="Dependency update" \
    -f state="$([ "$PASSED" = true ] && echo success || echo failure)" -f description="CI and the image scan" \
    -f target_url="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID"
  if [ "$PASSED" != true ]; then
    echo "CI or the scan did not pass, so the pull request waits for the owner"
    exit 0
  fi
  # Git refuses this push when main moved, so only the tested commit can go in. GitHub then marks the pull request as merged.
  if ! git push origin "$COMMIT:refs/heads/main"; then
    [ "$(git ls-remote origin refs/heads/main | cut -f1)" != "$BASE" ] || exit 1
    echo "main moved during the test, so a new run tests the update on the new main"
    gh workflow run dependency-update.yml --ref main -f dry-run=false
    exit 0
  fi
fi

for _ in $(seq 30); do
  if [ "$(gh pr list --state merged --head "$BRANCH" --json number --jq length)" != 0 ]; then
    git push --quiet origin --delete "$BRANCH" || true
    break
  fi
  sleep 2
done
# A push with GITHUB_TOKEN starts no workflow.
gh workflow run pages.yml --ref main
