# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0
DOCKER ?= docker
COMPOSE = $(DOCKER) compose -f compose.prod.yml --env-file .env.prod
EXAMPLE = $(DOCKER) compose -f compose.prod.yml --env-file .env.prod.example

.PHONY: up down ps logs backup restore restore-drill validate install-systemd

up:
	@test -f .env.prod || { echo ".env.prod がありません。.env.prod.example をコピーして編集してください" >&2; exit 1; }
	@tag=$$(sed -n 's/^APP_TAG=//p' .env.prod); \
	  if [ -z "$$tag" ] || [ "$$tag" = latest ]; then echo "APP_TAG に latest は使えません" >&2; exit 1; fi
	$(COMPOSE) up -d

down:
	$(COMPOSE) down

ps:
	$(COMPOSE) ps

logs:
	$(COMPOSE) logs -f --tail=200

backup:
	sudo ../../scripts/backup.sh daily

restore:
	@test -n "$(DATE)" || { echo "make restore DATE=YYYY-MM-DD" >&2; exit 1; }
	sudo ../../scripts/restore.sh "$(DATE)"

restore-drill:
	sudo ../../scripts/restore-drill.sh "$(DATE)"

install-systemd:
	sudo cp systemd/*.service systemd/*.timer /etc/systemd/system/
	sudo systemctl daemon-reload
	sudo systemctl enable --now ospo-backup.timer ospo-backup-prune.timer ospo-wal.timer

validate:
	terraform -chdir=terraform fmt -check -recursive
	terraform -chdir=terraform init -backend=false -input=false
	terraform -chdir=terraform validate
	@$(EXAMPLE) config --format json | python3 check-compose.py
	shellcheck -x ../../scripts/*.sh
	$(DOCKER) run --rm -v "$$(pwd)/Caddyfile:/etc/caddy/Caddyfile:ro" "caddy:$$(sed -n 's/^CADDY_TAG=//p' .env.prod.example)" caddy validate --config /etc/caddy/Caddyfile
	systemd-analyze verify systemd/*.service systemd/*.timer
