.PHONY: demo

# ローカルのデモ。パスワードは .env にだけ置き、compose ファイルには書かない。
demo:
	@if [ ! -f .env ]; then \
	  pw=$$(openssl rand -hex 16); \
	  printf 'POSTGRES_PASSWORD=%s\nOSPO_DEMO_MODE=false\nOSPO_SEED_DEMO=false\n' "$$pw" > .env; \
	  echo "Wrote .env with a generated POSTGRES_PASSWORD"; \
	fi
	OSPO_DEMO_MODE=true OSPO_SEED_DEMO=true docker compose up --build
