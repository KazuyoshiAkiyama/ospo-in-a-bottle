#!/bin/bash
# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0

# 指定した日のダンプで本番データベースを作り直す。
set -euo pipefail
umask 077

ROOT=$(unset CDPATH; cd "$(dirname "$0")/.." && pwd)
# shellcheck source-path=SCRIPTDIR
# shellcheck source=lib.sh
source "$ROOT/scripts/lib.sh"
ospo_load_env "$ROOT"

day=${1:-}
if [[ ! $day =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]]; then
  echo "usage: restore.sh YYYY-MM-DD" >&2
  exit 2
fi

printf '本番のデータベースを %s のダンプで置き換えます。続けるなら日付を入力してください: ' "$day"
read -r answer
if [[ $answer != "$day" ]]; then
  echo "中止しました" >&2
  exit 1
fi

ospo_az_login
work=$(mktemp -d)
# shellcheck disable=SC2064
trap "rm -rf '$work'" EXIT
ospo_download_day "$day" "$work"
dump=$(ospo_plaintext "$work" dump.dump) || exit 1
tarfile=$(ospo_plaintext "$work" attachments.tar) || exit 1

ospo_compose stop app
ospo_compose exec -T -u postgres db psql -U ospo -d postgres -v ON_ERROR_STOP=1 \
  -c "select pg_terminate_backend(pid) from pg_stat_activity where datname = 'ospo' and pid <> pg_backend_pid();"
ospo_compose exec -T -u postgres db dropdb -U ospo --if-exists ospo
ospo_compose exec -T -u postgres db createdb -U ospo --owner=ospo ospo
ospo_compose exec -T -u postgres db pg_restore -U ospo -d ospo --no-owner --exit-on-error <"$dump"

if [[ -d /srv/ospo/attachments ]]; then
  mv /srv/ospo/attachments "/srv/ospo/attachments.bak.$(date +%Y%m%d%H%M%S)"
fi
mkdir -p /srv/ospo
tar -C /srv/ospo -xf "$tarfile"
chown -R 1000:1000 /srv/ospo/attachments

ospo_compose up -d app
ospo_wait_app
echo "restored daily/${day}"
