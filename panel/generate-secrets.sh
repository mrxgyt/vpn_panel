#!/usr/bin/env bash
set -euo pipefail

if [ -f .env ]; then
  echo ".env уже существует. Удалите его или редактируйте вручную."
  exit 1
fi

cp .env.example .env

rand_hex() { openssl rand -hex "$1"; }

PG_PW=$(rand_hex 24)
BILLING_PW=$(rand_hex 24)
APP_SEC=$(rand_hex 64)
METRICS_PW=$(rand_hex 32)
WH_SEC=$(rand_hex 32)
JWT_SEC=$(rand_hex 32)
ADMIN_TOK=$(rand_hex 24)

sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$PG_PW|" .env
sed -i "s|^DATABASE_URL=.*|DATABASE_URL=\"postgresql://postgres:${PG_PW}@remnawave-db:5432/postgres\"|" .env
sed -i "s|^BILLING_DB_PASSWORD=.*|BILLING_DB_PASSWORD=$BILLING_PW|" .env
sed -i "s|^APP_SECRET=.*|APP_SECRET=$APP_SEC|" .env
sed -i "s|^METRICS_PASS=.*|METRICS_PASS=$METRICS_PW|" .env
sed -i "s|^WEBHOOK_SECRET_HEADER=.*|WEBHOOK_SECRET_HEADER=$WH_SEC|" .env
sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$JWT_SEC|" .env
sed -i "s|^ADMIN_TOKEN=.*|ADMIN_TOKEN=$ADMIN_TOK|" .env

echo "Создан panel/.env со случайными секретами."
echo "Дальше укажите PANEL_DOMAIN, BILLING_DOMAIN, SUB_PUBLIC_DOMAIN и (после запуска панели) REMNAWAVE_API_TOKEN."
