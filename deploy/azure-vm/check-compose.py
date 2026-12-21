# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0
import json
import sys

doc = json.load(sys.stdin)
services = doc["services"]


def ports(name: str) -> list:
    value = services[name].get("ports") or []
    return list(value)


if ports("app"):
    sys.exit("app publishes ports")
if ports("db"):
    sys.exit("db publishes ports")
if not ports("caddy"):
    sys.exit("caddy publishes no ports")
for name, item in services.items():
    image = item.get("image", "")
    if str(image).endswith(":latest"):
        sys.exit(f"{name} uses latest")
