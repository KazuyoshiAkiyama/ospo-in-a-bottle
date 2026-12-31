#!/bin/sh
# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0

set -eu
if [ -n "${LITESTREAM_BUCKET:-}" ]; then
  export RCLONE_CONFIG_REPLICA_TYPE=s3 RCLONE_CONFIG_REPLICA_PROVIDER=Other
  export RCLONE_CONFIG_REPLICA_ACCESS_KEY_ID="${LITESTREAM_ACCESS_KEY_ID:-}"
  export RCLONE_CONFIG_REPLICA_SECRET_ACCESS_KEY="${LITESTREAM_SECRET_ACCESS_KEY:-}"
  export RCLONE_CONFIG_REPLICA_REGION="${LITESTREAM_REGION:-us-east-1}"
  export RCLONE_CONFIG_REPLICA_ENDPOINT="${LITESTREAM_ENDPOINT:-}"
  export RCLONE_CONFIG_REPLICA_FORCE_PATH_STYLE="${LITESTREAM_FORCE_PATH_STYLE:-false}"
  export RCLONE_S3_NO_CHECK_BUCKET=true
  copy="replica:$LITESTREAM_BUCKET/${LITESTREAM_PATH:-ospo}/training"
else
  copy=/backup/training
fi

mkdir -p /data/training
if [ "${1:-}" = restore ]; then
  exec rclone copy "$copy" /data/training
fi

trap 'exit 0' TERM INT
while :; do
  rclone copy --immutable --exclude '/.incoming/**' /data/training "$copy" || echo "WARNING: the training files were not copied. The next try is in 10 minutes." >&2
  sleep 600 &
  wait $!
done
