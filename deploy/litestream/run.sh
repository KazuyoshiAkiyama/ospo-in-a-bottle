#!/bin/sh
set -eu
if [ -n "${LITESTREAM_BUCKET:-}" ]; then
  exec litestream replicate -config /etc/litestream/litestream.yml
fi
mkdir -p /data/litestream
exec litestream replicate -config /etc/litestream/litestream.local.yml
