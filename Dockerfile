# Корневой Dockerfile для деплоя сервиса биллинга (backend/) на PaaS (Northflank, Railway, Render)
# с настройками по умолчанию: Build Context = "/" и Dockerfile = "/Dockerfile".
FROM node:22-alpine AS builder
WORKDIR /app
RUN apk add --no-cache openssl

COPY backend/package.json backend/package-lock.json* ./
RUN npm install --no-audit --no-fund

COPY backend/tsconfig.json backend/tsconfig.build.json backend/nest-cli.json ./
COPY backend/prisma ./prisma
COPY backend/src ./src
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN apk add --no-cache openssl

COPY backend/package.json backend/package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY backend/prisma ./prisma
COPY backend/config ./config
COPY backend/scripts ./scripts

EXPOSE 4000
CMD ["npm", "run", "start:prod"]
