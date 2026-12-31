#!/bin/sh
# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0

set -eu
config=/etc/litestream/litestream.local.yml
if [ -n "${LITESTREAM_BUCKET:-}" ]; then
  config=/etc/litestream/litestream.yml
  destination=s3
elif [ "$(stat -c %d /data)" = "$(stat -c %d /backup)" ]; then
  destination=same-disk
  echo "WARNING: the replica is on the same disk as the database. A disk failure loses both. Set LITESTREAM_BUCKET, or set OSPO_BACKUP_DIR to a folder on another disk." >&2
else
  destination=directory
fi

if [ $# -gt 0 ]; then
  command=$1
  shift
  exec litestream "$command" -config "$config" "$@" /data/ospo.sqlite
fi

echo "$destination" > /data/replica-destination
exec litestream replicate -config "$config"
