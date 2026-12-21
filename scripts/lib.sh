#!/bin/bash
# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0

# バックアップスクリプトから source する共通処理。

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  echo "source して使ってください" >&2
  exit 1
fi

ospo_load_env() {
  local root=$1
  local file=$root/deploy/azure-vm/.env.prod
  local line key val
  if [[ ! -f $file ]]; then
    echo ".env.prod がありません。deploy/azure-vm/.env.prod.example をコピーしてください" >&2
    return 1
  fi
  while IFS= read -r line || [[ -n $line ]]; do
    line=${line%$'\r'}
    case $line in
      '' | \#*) continue ;;
    esac
    key=${line%%=*}
    val=${line#*=}
    case $key in
      '' | *[!A-Za-z0-9_]*) continue ;;
    esac
    if [[ $val == \"*\" ]]; then
      val=${val#\"}
      val=${val%\"}
    fi
    export "$key=$val"
  done <"$file"
  ENV_FILE=$file
  COMPOSE_FILE=$root/deploy/azure-vm/compose.prod.yml
}

ospo_compose() {
  docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"
}

ospo_require_azure() {
  if [[ -z ${AZURE_CLIENT_ID:-} || -z ${AZURE_STORAGE_ACCOUNT:-} ]]; then
    echo "AZURE_CLIENT_ID と AZURE_STORAGE_ACCOUNT が必要です" >&2
    return 1
  fi
}

ospo_az_login() {
  ospo_require_azure
  if ! az login --identity --client-id "$AZURE_CLIENT_ID" --allow-no-subscriptions --output none; then
    az login --identity --client-id "$AZURE_CLIENT_ID" --output none
  fi
}

ospo_today() {
  TZ=Asia/Tokyo date +%F
}

ospo_keep_day() {
  local day=$1 daily=$2 weekly=$3 monthly=$4
  local epoch today age dow dom y m now_y now_m months
  epoch=$(TZ=Asia/Tokyo date -d "$day" +%s)
  today=$(TZ=Asia/Tokyo date +%s)
  age=$(((today - epoch) / 86400))
  if ((age < daily)); then
    return 0
  fi
  dow=$(TZ=Asia/Tokyo date -d "$day" +%u)
  if [[ $dow == 7 ]] && ((age < weekly * 7)); then
    return 0
  fi
  dom=$(TZ=Asia/Tokyo date -d "$day" +%d)
  y=${day%%-*}
  m=${day#*-}
  m=${m%%-*}
  now_y=$(TZ=Asia/Tokyo date +%Y)
  now_m=$(TZ=Asia/Tokyo date +%m)
  months=$(((10#$now_y - 10#$y) * 12 + (10#$now_m - 10#$m)))
  if [[ $dom == 01 && $months -ge 0 && $months -lt $monthly ]]; then
    return 0
  fi
  return 1
}

ospo_upload() {
  local file=$1 name=$2
  az storage blob upload \
    --auth-mode login \
    --account-name "$AZURE_STORAGE_ACCOUNT" \
    --container-name backup \
    --file "$file" \
    --name "$name" \
    --overwrite true \
    --output none
}

ospo_download_day() {
  local day=$1 dest=$2
  local names name base
  mkdir -p "$dest"
  names=$(az storage blob list \
    --auth-mode login \
    --account-name "$AZURE_STORAGE_ACCOUNT" \
    --container-name backup \
    --prefix "daily/${day}/" \
    --query "[].name" \
    -o tsv)
  if [[ -z $names ]]; then
    echo "daily/${day}/ にファイルがありません" >&2
    return 1
  fi
  while IFS= read -r name; do
    [[ -n $name ]] || continue
    base=$(basename "$name")
    az storage blob download \
      --auth-mode login \
      --account-name "$AZURE_STORAGE_ACCOUNT" \
      --container-name backup \
      --name "$name" \
      --file "$dest/$base" \
      --overwrite true \
      --output none
  done <<<"$names"
  if [[ -f $dest/SHA256SUMS ]]; then
    (cd "$dest" && sha256sum -c SHA256SUMS)
  fi
}

ospo_plaintext() {
  local dest=$1 stem=$2
  if [[ -f $dest/$stem ]]; then
    printf '%s\n' "$dest/$stem"
    return 0
  fi
  if [[ -f $dest/$stem.age ]]; then
    if [[ -z ${BACKUP_AGE_IDENTITY:-} ]]; then
      echo "BACKUP_AGE_IDENTITY が必要です" >&2
      return 1
    fi
    age -d -i "$BACKUP_AGE_IDENTITY" -o "$dest/$stem" "$dest/$stem.age"
    printf '%s\n' "$dest/$stem"
    return 0
  fi
  echo "${stem} がありません" >&2
  return 1
}

ospo_wait_app() {
  for _ in $(seq 1 30); do
    if ospo_compose exec -T app node -e "fetch('http://127.0.0.1:3000/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then
      return 0
    fi
    sleep 2
  done
  echo "アプリの /api/health が返りませんでした" >&2
  return 1
}
