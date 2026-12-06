# Деплой панели Remnawave и биллинга на Northflank из GitHub

Репозиторий `mrxgyt/vpn_panel` подготовлен так, чтобы оба сервиса (`remnawave` и `billing`) можно было развернуть в **Northflank** прямо из GitHub без ручной настройки Caddy и SSL.

> **Важно:** на Northflank разворачивается только управляющая часть (панель Remnawave + API биллинга + базы данных). Сами VPN-серверы (`remnawave-node` / Xray), через которые идёт трафик пользователей, нужно ставить на обычные VPS в нужных странах по инструкции `docs/docs/install/remnawave-node.md`.

---

## Шаг 1. Создайте Addons в проекте Northflank

Создайте новый проект в Northflank и добавьте 3 аддона:
1. **PostgreSQL** с именем `remnawave-db` (версия 17 или 18) — база для панели.
2. **Redis** (или Valkey) с именем `remnawave-redis` — кэш для панели.
3. **PostgreSQL** с именем `billing-db` (версия 17 или 18) — база для биллинга.

---

## Шаг 2. Сервис панели Remnawave (`remnawave`)

Создайте **Combined Service** (или Deployment Service):
- **Repository:** `mrxgyt/vpn_panel`, ветка `main`
- **Build Type:** `Dockerfile`
- **Dockerfile path:** `/panel/Dockerfile`
- **Build context:** `/`
- **Ports:** порт `3000`, протокол `HTTP`, включите **Publicly expose this port** (Northflank выдаст домен вида `p01--remnawave--xxxx.code.run`)
- **Secret Group / Environment Variables** (привяжите `DATABASE_URL` от `remnawave-db` и `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` от `remnawave-redis` — в Northflank это делается во вкладке *Link Addon*):

```env
APP_PORT=3000
METRICS_PORT=3001
API_INSTANCES=1
DATABASE_URL=<из аддона remnawave-db>
REDIS_HOST=<из аддона remnawave-redis>
REDIS_PORT=<из аддона remnawave-redis>
REDIS_PASSWORD=<из аддона remnawave-redis, если задан>
APP_SECRET=<случайная строка 64+ hex-символа>
METRICS_USER=admin
METRICS_PASS=<случайный пароль>
FRONT_END_DOMAIN=*
PANEL_DOMAIN=<выданный Northflank домен без https://>
SUB_PUBLIC_DOMAIN=<выданный Northflank домен без https://>/api/sub
SHORT_UUID_METHOD=nanoid
SHORT_UUID_LENGTH=16
SERVICE_SNI_VERIFICATION=true
```

После деплоя откройте выданный URL `https://<домен-панели>`:
1. Создайте первого администратора Remnawave.
2. Зайдите в **Settings → API Tokens** и создайте API-токен (скопируйте его).
3. Подключите ваши VPS-ноды и создайте в **Internal Squads** два сквада (`Free` и `Pro`), скопируйте их UUID.

---

## Шаг 3. Сервис биллинга (`billing`)

Создайте второй **Combined Service**:
- **Repository:** `mrxgyt/vpn_panel`, ветка `main`
- **Build Type:** `Dockerfile`
- **Dockerfile path:** `/Dockerfile` (корневой файл, выбран по умолчанию!)
- **Build context:** `/`
- **Ports:** порт `4000`, протокол `HTTP`, включите **Publicly expose this port** (Northflank выдаст домен вида `p01--billing--xxxx.code.run`)
- **Health check:** HTTP GET `/api/v1/health` на порт `4000`
- **Environment Variables:**

```env
NODE_ENV=production
PORT=4000
CORS_ORIGINS=*
DATABASE_URL=<из аддона billing-db>
JWT_SECRET=<случайная строка от 32 символов>
ADMIN_TOKEN=<случайная строка от 24 символов>
REMNAWAVE_PANEL_URL=https://<выданный-домен-панели>
REMNAWAVE_API_TOKEN=<токен из Settings -> API Tokens панели>
PUBLIC_URL=https://<выданный-домен-биллинга>
PAYMENT_PROVIDERS=manual
PAYMENT_DEFAULT_PROVIDER=manual
FREE_SQUAD_UUIDS=<UUID бесплатного сквада (можно через запятую)>
PRO_SQUAD_UUIDS=<UUID Pro-сквада (можно через запятую)>
```

> Подсказка: `billing` стартует даже с пустым `REMNAWAVE_API_TOKEN` и отвечает `{"ok":true}` на `/api/v1/health`, поэтому можно создать оба сервиса одновременно, а потом вписать токен и перезапустить `billing`.

---

## Шаг 4. Проверка и привязка домена к приложению

1. Откройте `https://<выданный-домен-биллинга>/api/v1/health` → должно вернуть `{"ok":true}`.
2. Откройте `https://<выданный-домен-биллинга>/api/v1/plans` → должны вернуться тарифы `free`, `pro_month`, `pro_year`.
3. В приложении (`app/env.json`) укажите:

```json
{
  "BACKEND_URL": "https://<выданный-домен-биллинга>/api/v1"
}
```
