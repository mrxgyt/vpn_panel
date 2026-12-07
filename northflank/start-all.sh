#!/bin/bash
set -euo pipefail

export APP_PORT="${APP_PORT:-3000}"
export METRICS_PORT="${METRICS_PORT:-3001}"
export BILLING_PORT="${BILLING_PORT:-4000}"
LOW_MEM="${LOW_MEMORY_MODE:-true}"

echo "[all-in-one] Starting unified VPN stack (Remnawave:${APP_PORT} + Billing:${BILLING_PORT}, LOW_MEMORY_MODE=${LOW_MEM})"

# 1. Встроенный Valkey/Redis (если внешний REDIS_HOST не задан пользователем)
# Важно: Remnawave запрещает одновременно задавать REDIS_SOCKET и REDIS_HOST/REDIS_PORT!
if [ -z "${REDIS_HOST:-}" ] || [ "${REDIS_HOST}" = "127.0.0.1" ] || [ "${REDIS_HOST}" = "localhost" ]; then
  mkdir -p /var/run/valkey && chmod 777 /var/run/valkey
  export REDIS_SOCKET="${REDIS_SOCKET:-/var/run/valkey/valkey.sock}"
  unset REDIS_HOST
  unset REDIS_PORT
  unset REDIS_PASSWORD
  unset REDIS_DB
  CACHE_BIN=$(command -v valkey-server || command -v redis-server)

  if [ "${LOW_MEM}" = "true" ]; then
    "$CACHE_BIN" \
      --daemonize yes \
      --save "" \
      --appendonly no \
      --maxmemory 24mb \
      --maxmemory-policy allkeys-lru \
      --loglevel warning \
      --port 0 \
      --unixsocket "${REDIS_SOCKET}" \
      --unixsocketperm 777
  else
    "$CACHE_BIN" \
      --daemonize yes \
      --save "" \
      --appendonly no \
      --maxmemory-policy noeviction \
      --loglevel warning \
      --port 0 \
      --unixsocket "${REDIS_SOCKET}" \
      --unixsocketperm 777
  fi
  echo "[all-in-one] Embedded Valkey/Redis started on socket ${REDIS_SOCKET}"
fi

# 2. Миграции запускаются СТРОГО ПО ОЧЕРЕДИ до старта серверов, чтобы не создавать пик RAM на 512 МБ
echo "[all-in-one] Running Remnawave migrations & seed (schema=public)..."
cd /opt/app
NODE_OPTIONS="--max-old-space-size=224" /opt/app/node_modules/.bin/prisma migrate deploy
NODE_OPTIONS="--max-old-space-size=224" /opt/app/node_modules/.bin/prisma db seed

echo "[all-in-one] Running Billing migrations (schema=${DB_SCHEMA:-billing})..."
cd /opt/billing
NODE_OPTIONS="--max-old-space-size=192" node /opt/billing/scripts/migrate-only.js

# 3. Лимиты памяти V8 (без тяжёлого демона pm2-runtime экономится ~70 МБ RAM)
if [ "${LOW_MEM}" = "true" ]; then
  API_V8="--optimize-for-size --max-semi-space-size=2 --max-old-space-size=144"
  JOBS_V8="--optimize-for-size --max-semi-space-size=2 --max-old-space-size=80"
  SCHED_V8="--optimize-for-size --max-semi-space-size=2 --max-old-space-size=64"
  BILLING_V8="--optimize-for-size --max-semi-space-size=2 --max-old-space-size=80"
else
  API_V8="--max-old-space-size=512"
  JOBS_V8="--max-old-space-size=256"
  SCHED_V8="--max-old-space-size=192"
  BILLING_V8="--max-old-space-size=256"
fi

PIDS=()
cleanup() {
  echo "[all-in-one] Stopping child processes..."
  for pid in "${PIDS[@]}"; do
    kill -TERM "$pid" 2>/dev/null || true
  done
  wait 2>/dev/null || true
}
trap cleanup TERM INT

# Плавный старт с паузой 1.5с, чтобы не перегружать 0.5 vCPU одновременным JIT-стартом 4 процессов
cd /opt/app
NODE_ENV=production INSTANCE_TYPE=api INSTANCE_ID=0 NODE_OPTIONS="${API_V8}" node dist/app.js &
PIDS+=($!)

sleep 1.5

cd /opt/billing
NODE_ENV=production \
  PORT="${BILLING_PORT}" \
  BILLING_PORT="${BILLING_PORT}" \
  REMNAWAVE_PANEL_URL="${REMNAWAVE_PANEL_URL:-http://127.0.0.1:${APP_PORT}}" \
  NODE_OPTIONS="${BILLING_V8}" \
  node scripts/run-with-schema.js &
PIDS+=($!)

sleep 1.5

cd /opt/app
NODE_ENV=production INSTANCE_TYPE=processor INSTANCE_ID=0 NODE_OPTIONS="${JOBS_V8}" node dist/processors.js &
PIDS+=($!)

NODE_ENV=production INSTANCE_TYPE=scheduler INSTANCE_ID=0 NODE_OPTIONS="${SCHED_V8}" node dist/scheduler.js &
PIDS+=($!)

echo "[all-in-one] All processes running (PIDs: ${PIDS[*]})"

set +e
wait -n "${PIDS[@]}"
EXIT_CODE=$?
set -e

echo "[all-in-one] A process exited with code ${EXIT_CODE}; shutting down container for clean restart"
cleanup
exit "${EXIT_CODE}"
