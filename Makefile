# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0
.PHONY: demo

# ローカルのデモ。データベースは ./data/ospo.sqlite。
demo:
	OSPO_DEMO_MODE=true OSPO_SEED_DEMO=true docker compose up --build
