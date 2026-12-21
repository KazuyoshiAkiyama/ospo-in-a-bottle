.PHONY: demo

# ローカルのデモ。データベースは ./data/ospo.sqlite。
demo:
	OSPO_DEMO_MODE=true OSPO_SEED_DEMO=true docker compose up --build
