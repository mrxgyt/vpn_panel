# Деплой на Northflank с 1 аддоном (Free Tier: 2 Services + 1 PostgreSQL Addon)

Проект настроен так, чтобы уложиться в **1 аддон** (и бесплатный тариф Northflank Sandbox — 2 сервиса + 1 аддон):

- **Redis-аддон больше не нужен:** локальный `valkey-server` уже встроен прямо внутрь контейнера панели (`/panel/Dockerfile`) и запускается автоматически.
- **Второй PostgreSQL-аддон не нужен:** оба сервиса подключаются к **одной и той же базе PostgreSQL**. Панель Remnawave работает в схеме `public`, а сервис `billing` автоматически создаёт и использует отдельную схему `billing` (`DB_SCHEMA=billing`), поэтому таблицы и миграции не пересекаются.

> **Важно:** на Northflank разворачивается управляющая часть (панель Remnawave + API биллинга + PostgreSQL). Сами VPN-ноды (`remnawave-node` / Xray) ставятся на обычные VPS в нужных странах (`docs/docs/install/remnawave-node.md`).

---

## Шаг 1. Создайте всего 1 Addon в проекте Northflank

1. Создайте проект в Northflank.
2. Добавьте **1 аддон PostgreSQL** (например, `vpn-db`, версия 17 или 18).

---

## Шаг 2. Сервис 1 — Панель Remnawave (`remnawave`)

Создайте **Combined Service**:
- **Repository:** `mrxgyt/vpn_panel`, ветка `main`
- **Build Type:** `Dockerfile`
- **Dockerfile path:** `/panel/Dockerfile`
- **Build context:** `/`
- **Ports:** порт `3000`, протокол `HTTP`, включите **Publicly expose this port** (Northflank выдаст домен вида `p01--remnawave--xxxx.code.run`)
- **Link Addon / Environment Variables:** привяжите `POSTGRES_URI_ADMIN` (или `POSTGRES_URI`) из аддона `vpn-db` в переменную `DATABASE_URL` и задайте:

```env
APP_PORT=3000
METRICS_PORT=3001
API_INSTANCES=1
DATABASE_URL=<POSTGRES_URI_ADMIN из аддона vpn-db>
APP_SECRET=<случайная строка 64+ hex-символа>
METRICS_USER=admin
METRICS_PASS=<случайный пароль>
FRONT_END_DOMAIN=*
PANEL_DOMAIN=<выданный Northflank домен панели без https://>
SUB_PUBLIC_DOMAIN=<выданный Northflank домен панели без https://>/api/sub
SHORT_UUID_METHOD=nanoid
SHORT_UUID_LENGTH=16
SERVICE_SNI_VERIFICATION=true
```

*(Переменные `REDIS_*` указывать не нужно — встроенный Valkey уже настроен внутри образа.)*

После запуска откройте `https://<домен-панели>`:
1. Зарегистрируйте первого администратора.
2. В **Settings → API Tokens** создайте API-токен.
3. Подключите VPS-ноды и создайте в **Internal Squads** сквады `Free` и `Pro` (скопируйте их UUID).

---

## Шаг 3. Сервис 2 — Биллинг (`billing`)

Создайте второй **Combined Service**:
- **Repository:** `mrxgyt/vpn_panel`, ветка `main`
- **Build Type:** `Dockerfile`
- **Dockerfile path:** `/Dockerfile` (выбран по умолчанию)
- **Build context:** `/`
- **Ports:** порт `4000`, протокол `HTTP`, включите **Publicly expose this port**
- **Health check:** HTTP GET `/api/v1/health` на порт `4000`
- **Link Addon / Environment Variables:** привяжите **тот же самый** `POSTGRES_URI_ADMIN` из аддона `vpn-db` в `DATABASE_URL` (скрипт старта сам добавит `&schema=billing`):

```env
NODE_ENV=production
PORT=4000
CORS_ORIGINS=*
DATABASE_URL=<тот же POSTGRES_URI_ADMIN из аддона vpn-db>
DB_SCHEMA=billing
JWT_SECRET=<случайная строка от 32 символов>
ADMIN_TOKEN=<случайная строка от 24 символов>
REMNAWAVE_PANEL_URL=https://<выданный-домен-панели>
REMNAWAVE_API_TOKEN=<токен из Settings -> API Tokens панели>
PUBLIC_URL=https://<выданный-домен-биллинга>
PAYMENT_PROVIDERS=manual
PAYMENT_DEFAULT_PROVIDER=manual
FREE_SQUAD_UUIDS=<UUID бесплатного сквада>
PRO_SQUAD_UUIDS=<UUID Pro-сквада>
```

---

## Шаг 4. Привязка домена к приложению

Проверьте `https://<выданный-домен-биллинга>/api/v1/health` (`{"ok":true}`) и пришлите выданный домен сервиса `billing` — мы пропишем `https://<выданный-домен-биллинга>/api/v1` в приложении `app/`.
