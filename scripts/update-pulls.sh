#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0
# Prints the number and the branch of each open update that this workflow made, the newest first.
set -euo pipefail

gh pr list --state open --base main --limit 100 --json number,author,headRefName,isCrossRepository \
  --jq 'sort_by(-.number)[] | select(.author.login == "app/github-actions" and (.headRefName | startswith("update/dependencies-")) and (.isCrossRepository | not)) | "\(.number) \(.headRefName)"'
