# Образ панели Remnawave со встроенным локальным Valkey/Redis,
# чтобы на Northflank не требовался отдельный Redis-аддон (достаточно 1 PostgreSQL-аддона).
FROM remnawave/backend:3

RUN apt-get update \
    && (apt-get install -y --no-install-recommends valkey-server || apt-get install -y --no-install-recommends redis-server) \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /var/run/valkey && chmod 777 /var/run/valkey \
    && printf '%s\n' \
       '#!/bin/sh' \
       'set -e' \
       'if [ -z "${REDIS_HOST}" ] || [ "${REDIS_HOST}" = "127.0.0.1" ] || [ "${REDIS_HOST}" = "localhost" ]; then' \
       '  mkdir -p /var/run/valkey && chmod 777 /var/run/valkey' \
       '  CACHE_BIN=$(command -v valkey-server || command -v redis-server)' \
       '  "$CACHE_BIN" --daemonize yes --save "" --appendonly no --maxmemory-policy noeviction --loglevel warning --bind 127.0.0.1 --port "${REDIS_PORT:-6379}" --unixsocket "${REDIS_SOCKET:-/var/run/valkey/valkey.sock}" --unixsocketperm 777' \
       'fi' \
       'cd /opt/app' \
       'if [ -f /opt/app/docker-entrypoint.sh ]; then' \
       '  exec /bin/sh /opt/app/docker-entrypoint.sh "$@"' \
       'elif command -v docker-entrypoint.sh >/dev/null 2>&1; then' \
       '  exec docker-entrypoint.sh "$@"' \
       'else' \
       '  exec "$@"' \
       'fi' \
       > /usr/local/bin/start-with-redis.sh \
    && chmod +x /usr/local/bin/start-with-redis.sh

ENV REDIS_SOCKET=/var/run/valkey/valkey.sock \
    REDIS_HOST=127.0.0.1 \
    REDIS_PORT=6379 \
    NODE_OPTIONS=--max-old-space-size=512

EXPOSE 3000 3001
WORKDIR /opt/app
ENTRYPOINT ["/bin/sh", "/usr/local/bin/start-with-redis.sh"]
CMD ["pm2-runtime", "start", "ecosystem.config.js", "--env", "production"]
