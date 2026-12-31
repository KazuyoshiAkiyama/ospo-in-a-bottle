#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0
# patch-release.sh check           decides whether a patch version may be prepared
# patch-release.sh tag SCAN PUBLISHED-SCAN   writes its notes, tags it, and starts the Release workflow
set -euo pipefail

DAYS_BETWEEN_TAGS=3

say() { echo "$1" | tee -a "$GITHUB_STEP_SUMMARY"; }
stop_unless_rehearsal() {
  if [ "$REHEARSAL" = true ]; then say "Rehearsal. A real run stops here: $1"; else say "No new version: $1"; exit 0; fi
}

check() {
  newest=$(git tag --list 'v*' --sort=-version:refname | grep -Em1 '^v[0-9]+\.[0-9]+\.[0-9]+$' || true)
  [ -n "$newest" ] || { say "No new version: the first version needs a person"; exit 0; }
  published=$(gh release list --exclude-drafts --json tagName --jq '.[].tagName' | sort --version-sort | tail -1)
  if [ "$newest" != "$published" ]; then
    runs=$(gh run list --workflow release.yml --branch "$newest" --json status)
    if [ "$(jq length <<< "$runs")" = 0 ]; then
      [ "$REHEARSAL" = true ] || gh workflow run release.yml --ref "$newest"
      stop_unless_rehearsal "$newest had a tag and no Release run, so the run starts now"
    fi
    if jq -e 'any(.status != "completed")' <<< "$runs" > /dev/null; then stop_unless_rehearsal "$newest waits for the approval of its release"; fi
  fi
  [ -n "$published" ] || stop_unless_rehearsal "no version is published yet"
  age=$(( ($(date +%s) - $(git log -1 --format=%ct "$newest")) / 86400 ))
  [ "$age" -ge "$DAYS_BETWEEN_TAGS" ] || stop_unless_rehearsal "$newest is younger than $DAYS_BETWEEN_TAGS days"
  base=${published:-$newest}
  version=$(node scripts/patch-release.mjs next "$newest" "$base")
  image="ghcr.io/${GITHUB_REPOSITORY,,}"
  if skopeo inspect --raw "docker://$image:$version" > /dev/null 2> "$RUNNER_TEMP/error.txt"; then echo "$image:$version exists already" >&2; exit 1; fi
  grep -qE "(manifest|name) unknown" "$RUNNER_TEMP/error.txt" || { cat "$RUNNER_TEMP/error.txt" >&2; exit 1; }
  { echo "version=$version"; echo "base=$base"; echo "published=$published"; echo "commit=$(git rev-parse HEAD)"; } >> "$GITHUB_OUTPUT"
}

tag() {
  fixed=$(node scripts/patch-release.mjs notes "${VERSION:?}" "${BASE:?}" "$1" "$2")
  [ "$fixed" -gt 0 ] || stop_unless_rehearsal "main fixes no vulnerability of the published image"
  git diff CHANGELOG.md | sed -n 's/^+\([^+]\|$\)/\1/p' >> "$GITHUB_STEP_SUMMARY"
  git config user.name "github-actions[bot]"
  git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
  git commit --quiet --message "Prepare $VERSION" -- CHANGELOG.md
  if [ "$REHEARSAL" = true ]; then
    name="rehearsal-v$VERSION"
    git push --quiet origin "HEAD:refs/tags/$name"
  else
    name="v$VERSION"
    git push --quiet --atomic origin HEAD:refs/heads/main "HEAD:refs/tags/$name"
  fi
  gh workflow run release.yml --ref "$name"
  say "Started the Release workflow for $name. It waits for the approval of the owner."
}

"$@"
