#!/bin/bash
# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0

# 本番を止めずに、別の PostgreSQL へ戻して件数を比べる。
set -euo pipefail
umask 077

ROOT=$(unset CDPATH; cd "$(dirname "$0")/.." && pwd)
# shellcheck source-path=SCRIPTDIR
# shellcheck source=lib.sh
source "$ROOT/scripts/lib.sh"
ospo_load_env "$ROOT"

day=${1:-}
if [[ -z $day ]]; then
  day=$(ospo_today)
fi
if [[ ! $day =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]]; then
  echo "usage: restore-drill.sh [YYYY-MM-DD]" >&2
  exit 2
fi

tables=(applications application_versions audit_events amounts users)
container=ospo-restore-drill
started=$(date +%s)
work=$(mktemp -d)
cleanup() {
  docker rm -f "$container" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

ospo_az_login
ospo_download_day "$day" "$work"
dump=$(ospo_plaintext "$work" dump.dump) || exit 1

mkdir -p "$work/pg"
chmod 777 "$work/pg"
docker rm -f "$container" >/dev/null 2>&1 || true
docker run -d --name "$container" \
  --label ospo.restore-drill=1 \
  -e POSTGRES_PASSWORD=drill \
  -e POSTGRES_USER=ospo \
  -e POSTGRES_DB=ospo \
  -v "$work/pg:/var/lib/postgresql/data" \
  "postgres:${POSTGRES_TAG:-16-alpine}" >/dev/null

ready=0
for _ in $(seq 1 30); do
  if docker exec "$container" pg_isready -U ospo -d ospo >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 2
done
if [[ $ready != 1 ]]; then
  echo "ドリル用の PostgreSQL が起動しませんでした" >&2
  exit 1
fi
docker exec -i "$container" pg_restore -U ospo -d ospo --no-owner --exit-on-error <"$dump"

match=1
printf 'table\tproduction\tdrill\n'
for table in "${tables[@]}"; do
  case $table in
    applications | application_versions | audit_events | amounts | users) ;;
    *) echo "unknown table" >&2; exit 1 ;;
  esac
  prod=$(ospo_compose exec -T -u postgres db psql -U ospo -d ospo -Atqc "select count(*) from ${table}" | tr -d '[:space:]')
  drill=$(docker exec "$container" psql -U ospo -d ospo -Atqc "select count(*) from ${table}" | tr -d '[:space:]')
  printf '%s\t%s\t%s\n' "$table" "$prod" "$drill"
  if [[ $prod != "$drill" ]]; then
    match=0
  fi
done

elapsed=$(($(date +%s) - started))
mkdir -p /srv/ospo/backup
printf '%s day=%s elapsed_sec=%s match=%s\n' "$(TZ=Asia/Tokyo date --iso-8601=seconds)" "$day" "$elapsed" "$match" \
  | tee -a /srv/ospo/backup/restore-drill.log
if [[ $match != 1 ]]; then
  echo "件数が一致しません" >&2
  exit 1
fi
echo "restore drill ok (${elapsed}s)"
