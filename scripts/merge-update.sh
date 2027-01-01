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
  title="Update the dependencies"
  if [ "$PASSED" != true ]; then title="Action needed: the dependency update failed (CI: $CI_RESULT, image scan: $SCAN_RESULT)"; fi
  if [ -n "$number" ]; then
    gh api --silent --method PATCH "repos/$GITHUB_REPOSITORY/pulls/$number" -f title="$title" -F "body=@$1"
  else
    gh pr create --base main --head "$BRANCH" --title "$title" --body-file "$1"
  fi
  # CI of a pull request of GITHUB_TOKEN waits for an approval that nobody gives, so this shows the result of this run on it.
  gh api --silent "repos/$GITHUB_REPOSITORY/statuses/$COMMIT" -f context="Dependency update" \
    -f state="$([ "$PASSED" = true ] && echo success || echo failure)" -f description="CI and the image scan" \
    -f target_url="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID"
  # GitHub would end that waiting run as failed when the pull request closes.
  gh run list --workflow ci.yml --branch "$BRANCH" --event pull_request --status action_required --json databaseId --jq '.[].databaseId' | while read -r run; do
    gh run delete "$run" || echo "::warning::The waiting CI run $run could not be deleted"
  done
  if [ "$PASSED" != true ]; then
    echo "::error title=The update waits for you::CI: $CI_RESULT, image scan: $SCAN_RESULT. See the pull request of $BRANCH"
    exit 1
  fi
  if [ "$(git ls-remote origin "refs/heads/$BRANCH" | cut -f1)" != "$COMMIT" ]; then
    echo "::error title=The update waits for you::Somebody changed $BRANCH during the test"
    gh pr edit "$BRANCH" --title "Action needed: somebody changed the dependency update during its test"
    exit 1
  fi
  # Git refuses this push unless main is still at BASE, so only the tested commit can go in. GitHub then marks the pull request as merged.
  if ! git push --force-with-lease="refs/heads/main:$BASE" origin "$COMMIT:refs/heads/main"; then
    [ "$(git ls-remote origin refs/heads/main | cut -f1)" != "$BASE" ] || exit 1
    echo "::warning title=main moved during the test::Nothing was merged. A new run tests the update on the new main"
    gh workflow run dependency-update.yml --ref main -f dry-run=false
    gh pr edit "$BRANCH" --title "Testing again, because main moved: update the dependencies"
    exit 0
  fi
fi

for _ in $(seq 30); do
  if [ "$(gh pr list --state merged --head "$BRANCH" --json number --jq 'length > 0')" = true ]; then
    git push --quiet origin --delete "$BRANCH" || true
    break
  fi
  sleep 2
done
# A push with GITHUB_TOKEN starts no workflow.
gh workflow run pages.yml --ref main
