#!/bin/sh
# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0

set -eu
if [ -n "${LITESTREAM_BUCKET:-}" ]; then
  exec litestream replicate -config /etc/litestream/litestream.yml
fi
mkdir -p /data/litestream
exec litestream replicate -config /etc/litestream/litestream.local.yml
