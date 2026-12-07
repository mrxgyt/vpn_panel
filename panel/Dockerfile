# Идентичен корневому /Dockerfile (единый All-in-One образ: Remnawave:3000 + Billing:4000 + Valkey),
# чтобы деплой на Northflank работал одинаково и с "/Dockerfile", и с "/panel/Dockerfile" (при Build Context "/").

FROM node:22-bookworm-slim AS billing-builder
WORKDIR /build
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY backend/package.json backend/package-lock.json* ./
RUN NODE_OPTIONS="--max-old-space-size=1024" npm install --no-audit --no-fund

COPY backend/tsconfig.json backend/tsconfig.build.json backend/nest-cli.json ./
COPY backend/prisma ./prisma
COPY backend/src ./src
RUN NODE_OPTIONS="--max-old-space-size=1024" npm run build \
    && npm prune --omit=dev


FROM remnawave/backend:3

RUN apt-get update \
    && (apt-get install -y --no-install-recommends valkey-server || apt-get install -y --no-install-recommends redis-server) \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /var/run/valkey /opt/billing \
    && chmod 777 /var/run/valkey

COPY --from=billing-builder /build/package.json /opt/billing/package.json
COPY --from=billing-builder /build/node_modules /opt/billing/node_modules
COPY --from=billing-builder /build/dist /opt/billing/dist
COPY backend/prisma /opt/billing/prisma
COPY backend/config /opt/billing/config
COPY backend/scripts /opt/billing/scripts

COPY northflank/start-all.sh /usr/local/bin/start-all.sh
RUN sed -i 's/\r$//' /usr/local/bin/start-all.sh \
    && chmod +x /usr/local/bin/start-all.sh

ENV APP_PORT=3000 \
    METRICS_PORT=3001 \
    BILLING_PORT=4000 \
    DB_SCHEMA=billing \
    LOW_MEMORY_MODE=true \
    REDIS_SOCKET=/var/run/valkey/valkey.sock

EXPOSE 3000 4000
WORKDIR /opt/app
ENTRYPOINT ["/bin/bash", "/usr/local/bin/start-all.sh"]
