#!/bin/bash
# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0

# 日次ダンプ、世代の整理、任意の WAL 送信。
set -euo pipefail
umask 077

ROOT=$(unset CDPATH; cd "$(dirname "$0")/.." && pwd)
# shellcheck source-path=SCRIPTDIR
# shellcheck source=lib.sh
source "$ROOT/scripts/lib.sh"
ospo_load_env "$ROOT"

usage() {
  echo "usage: backup.sh daily|prune|wal" >&2
  exit 2
}

encrypt_pair() {
  local src=$1 dest=$2
  if [[ -z ${BACKUP_AGE_RECIPIENT:-} ]]; then
    cp "$src" "$dest"
    return 0
  fi
  if ! command -v age >/dev/null 2>&1; then
    echo "age がありません" >&2
    return 1
  fi
  age -r "$BACKUP_AGE_RECIPIENT" -o "$dest" "$src"
}

daily() {
  local day work dump_name tar_name
  ospo_az_login
  day=$(ospo_today)
  work=$(mktemp -d)
  # shellcheck disable=SC2064
  trap "rm -rf '$work'" RETURN
  mkdir -p /srv/ospo/attachments /srv/ospo/backup
  ospo_compose exec -T -u postgres db pg_dump -U ospo -d ospo -Fc >"$work/dump.raw"
  tar -C /srv/ospo -cf "$work/attachments.raw" attachments
  if [[ -n ${BACKUP_AGE_RECIPIENT:-} ]]; then
    dump_name=dump.dump.age
    tar_name=attachments.tar.age
  else
    dump_name=dump.dump
    tar_name=attachments.tar
  fi
  encrypt_pair "$work/dump.raw" "$work/$dump_name"
  encrypt_pair "$work/attachments.raw" "$work/$tar_name"
  (
    cd "$work"
    sha256sum -- "$dump_name" "$tar_name" >SHA256SUMS
  )
  ospo_upload "$work/$dump_name" "daily/${day}/${dump_name}"
  ospo_upload "$work/$tar_name" "daily/${day}/${tar_name}"
  ospo_upload "$work/SHA256SUMS" "daily/${day}/SHA256SUMS"
  TZ=Asia/Tokyo date --iso-8601=seconds >/srv/ospo/backup/last-success
  printf 'daily/%s\n' "$day" >>/srv/ospo/backup/last-success
  echo "uploaded daily/${day}"
}

prune() {
  local names name day daily weekly monthly
  ospo_az_login
  daily=${BACKUP_DAILY_KEEP:-14}
  weekly=${BACKUP_WEEKLY_KEEP:-8}
  monthly=${BACKUP_MONTHLY_KEEP:-12}
  names=$(az storage blob list \
    --auth-mode login \
    --account-name "$AZURE_STORAGE_ACCOUNT" \
    --container-name backup \
    --prefix daily/ \
    --query "[].name" \
    -o tsv)
  [[ -n $names ]] || return 0
  declare -A dates=()
  while IFS= read -r name; do
    [[ -n $name ]] || continue
    day=$(printf '%s\n' "$name" | cut -d/ -f2)
    case $day in
      [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]) dates[$day]=1 ;;
    esac
  done <<<"$names"
  for day in "${!dates[@]}"; do
    if ospo_keep_day "$day" "$daily" "$weekly" "$monthly"; then
      continue
    fi
    echo "delete daily/${day}"
    while IFS= read -r name; do
      [[ -n $name ]] || continue
      az storage blob delete \
        --auth-mode login \
        --account-name "$AZURE_STORAGE_ACCOUNT" \
        --container-name backup \
        --name "$name" \
        --output none
    done < <(printf '%s\n' "$names" | awk -F/ -v d="$day" '$2 == d { print }')
  done
}

wal() {
  local dir=/srv/ospo/wal missing=0 file base
  [[ -d $dir ]] || return 0
  if [[ -n ${AZURE_CLIENT_ID:-} && -n ${AZURE_STORAGE_ACCOUNT:-} ]]; then
    ospo_az_login
    while IFS= read -r file; do
      [[ -n $file ]] || continue
      base=$(basename "$file")
      ospo_upload "$file" "wal/${base}"
      rm -f "$file"
    done < <(find "$dir" -maxdepth 1 -type f -print)
  else
    echo "Azure の保存先が未設定のため、WAL は送れません" >&2
    missing=1
  fi
  find "$dir" -maxdepth 1 -type f -mtime +7 -delete
  return "$missing"
}

case ${1:-} in
  daily) daily ;;
  prune) prune ;;
  wal) wal ;;
  *) usage ;;
esac
