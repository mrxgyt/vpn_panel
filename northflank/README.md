# Деплой на Northflank: ВСЕГО 1 Сервис + 1 PostgreSQL Addon

Корневой `/Dockerfile` объединяет в **один контейнер**:
1. **Панель Remnawave** (порт `3000`) — админка и выдача VPN-подписок `/api/sub/*`.
2. **Биллинг приложения** (порт `4000`) — бесплатный тариф по HWID, регистрация, тарифы и оплата Pro `/api/v1/*`.
3. **Встроенный Valkey/Redis** — работает внутри контейнера в оперативной памяти.

### Хватит ли `0.5 vCPU / 512 MB`?
По умолчанию включён `LOW_MEMORY_MODE=true`:
- убран тяжёлый `pm2-runtime` (экономия ~70 МБ RAM);
- миграции БД запускаются строго по очереди до старта серверов (нет пика памяти при старте);
- кэш Valkey ограничен `24 MB` (`allkeys-lru`), а процессы Node.js запущены с `--optimize-for-size` и ужатыми лимитами кучи V8 (`144 / 80 / 64 / 80 MB`), плюс старт разнесён по времени под `0.5 vCPU`.

Благодаря этому стек потребляет около **360–460 МБ RAM** и запускается на **0.5 vCPU / 512 MB** (подойдёт для старта, тестов и первых десятков/сотен пользователей, так как сам VPN-трафик идёт через отдельные VPS-ноды, а не через панель). Когда пользователей и нод станет много, для запаса без риска OOM-рестартов рекомендуется поднять план до **1 GB RAM** и поставить `LOW_MEMORY_MODE=false`.

---

## Шаг 1. Создайте 1 Addon PostgreSQL

В проекте Northflank создайте **1 аддон PostgreSQL** (например, `vpn-db`, версия 17 или 18).

---

## Шаг 2. Создайте 1 Combined Service

- **Repository:** `mrxgyt/vpn_panel`, ветка `main`
- **Build options** (оставьте значения по умолчанию!):
  - **Build type:** `Dockerfile`
  - **Build context:** `/`
  - **Dockerfile location:** `/Dockerfile`
- **Networking (откройте 2 порта в этом одном сервисе):**
  1. Порт **`3000`** → протокол `HTTP` → включите **Publicly expose this port** *(это будет домен вашей админ-панели Remnawave)*
  2. Нажмите **Add port**: порт **`4000`** → протокол `HTTP` → включите **Publicly expose this port** *(это будет домен API для мобильного приложения)*
- **Environment Variables:**
  Привяжите `POSTGRES_URI_ADMIN` (или `POSTGRES_URI`) из вашего PostgreSQL-аддона в переменную **`DATABASE_URL`**, а ниже вставьте:

```env
APP_PORT=3000
BILLING_PORT=4000
LOW_MEMORY_MODE=true
DB_SCHEMA=billing
CORS_ORIGINS=*

APP_SECRET=a7f39c1e5b82d4069e3a7c1f5b8d2046a9c3e7f1b5d82046c9e3a7f1b5d80246
METRICS_USER=admin
METRICS_PASS=MetricsPass94827163
FRONT_END_DOMAIN=*
SUB_PUBLIC_DOMAIN=temp.domain.com/api/sub
SHORT_UUID_METHOD=nanoid
SHORT_UUID_LENGTH=16
SERVICE_SNI_VERIFICATION=true

JWT_SECRET=d4918c72a6e30b5f19c84d27e6a30b5f91c84d27e6a30b5f
ADMIN_TOKEN=VpnAdminToken_938472615049
PAYMENT_PROVIDERS=manual
PAYMENT_DEFAULT_PROVIDER=manual
```

*(Переменную `REMNAWAVE_PANEL_URL` указывать не нужно — внутри одного контейнера биллинг сам обращается к панели по `http://127.0.0.1:3000`.)*

---

## Шаг 3. Первичная настройка после запуска (2 минуты)

Когда сервис соберётся, Northflank покажет **два публичных домена** — для порта `3000` (панель) и для порта `4000` (биллинг):

1. В переменных окружения сервиса замените `temp.domain.com` в `SUB_PUBLIC_DOMAIN` на `<домен-порта-3000>/api/sub` (без `https://`).
2. Откройте `https://<домен-порта-3000>`, создайте администратора панели и в **Settings → API Tokens** выпустите токен.
3. Добавьте этот токен в переменные окружения того же сервиса:
   ```env
   REMNAWAVE_API_TOKEN=<ваш_токен_из_панели>
   ```
   *(Туда же позже можно добавить `FREE_SQUAD_UUIDS` и `PRO_SQUAD_UUIDS` после подключения VPS-нод.)*
4. Проверьте `https://<домен-порта-4000>/api/v1/health` → `{"ok":true}` и пришлите `<домен-порта-4000>` для добавления в приложение `app/`.
