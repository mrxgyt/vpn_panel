# VPN-проект: FlClashX + Биллинг (Free / Pro) + Remnawave

Единый монорепозиторий (история исходных репозиториев сохранена через `git subtree`):

- [`app/`](app) — клиентское приложение на Flutter (**FlClashX**, ядро mihomo) для Android, Windows, macOS и Linux с автоматическим Free-тарифом по HWID, входом/регистрацией по email, экраном тарифов и покупкой Pro.
- [`backend/`](backend) — сервис биллинга и авторизации на **NestJS + Prisma + PostgreSQL** (`@remnawave/backend-contract`), который создаёт и обновляет пользователей в панели Remnawave, хранит тарифы и обрабатывает платежи (шаблоны `manual`, `yookassa`, `cryptobot`).
- [`panel/`](panel) — Docker-стек развёртывания (**Remnawave Panel + Postgres + Valkey + Billing + Caddy HTTPS**) и [`panel/Dockerfile`](panel/Dockerfile) для PaaS.
- [`northflank/`](northflank/README.md) — пошаговый деплой **всего в 1 сервис + 1 базу PostgreSQL** напрямую из GitHub на **Northflank** (единый корневой [`Dockerfile`](Dockerfile) с режимом экономии памяти под `512 MB`).
- [`docs/`](docs) — локальная копия документации Remnawave (справочник по установке нод, API и заголовкам).

---

## Как всё работает вместе

1. **Бесплатный тариф (без регистрации):** при первом открытии `app` берёт HWID устройства (`x-hwid`) и вызывает `POST /api/v1/device/register`. `backend` создаёт бесплатного пользователя в Remnawave (с лимитом трафика/устройств и бесплатными серверами) и возвращает ссылку подписки — приложение сразу подключает профиль `VPN Free`.
2. **Вход и регистрация для Pro:** пользователь регистрируется в приложении (`POST /api/v1/auth/register`), при этом текущее устройство привязывается к аккаунту.
3. **Покупка Pro:** пользователь выбирает тариф и способ оплаты (`POST /api/v1/payments`), оплачивает (или получает номер заказа в ручном режиме). После подтверждения оплаты `backend` через API Remnawave переводит пользователя на Pro-тариф (снимает ограничения, открывает Pro-серверы и продлевает срок).
4. **Автообновление профиля:** приложение опрашивает `GET /api/v1/me` (сразу после оплаты, при старте, при возврате из фона и раз в 10 минут) и само подменяет подписку с Free на Pro и обратно при истечении срока или выходе из аккаунта.

---

## Быстрый запуск на сервере

### 1. Запуск панели Remnawave и биллинга

Подробная инструкция находится в [`panel/README.md`](panel/README.md). Кратко:

```bash
cd panel
chmod +x generate-secrets.sh
./generate-secrets.sh
# Укажите PANEL_DOMAIN, BILLING_DOMAIN, SUB_PUBLIC_DOMAIN, PUBLIC_URL в panel/.env
docker compose up -d
```

После первого запуска откройте `https://panel.yourdomain.com`, создайте администратора, подключите серверы (ноды), создайте **Internal Squads** для Free и Pro, скопируйте **API Token** в `panel/.env` (`REMNAWAVE_API_TOKEN=...`), пропишите UUID сквадов в [`backend/config/plans.json`](backend/config/plans.json) и перезапустите биллинг:

```bash
docker compose up -d --build billing
```

### 2. Настройка тарифов и платежей

- Тарифы по умолчанию задаются в [`backend/config/plans.json`](backend/config/plans.json) (`free`, `pro_month`, `pro_year`) или управляются без перезапуска через Админ API (`PUT /api/v1/admin/plans/:code` с заголовком `X-Admin-Token`, описание в [`backend/API.md`](backend/API.md)).
- Подключение платёжных систем (ЮKassa, CryptoBot или ручное подтверждение) настраивается через `PAYMENT_PROVIDERS` и ключи в `panel/.env`.

### 3. Сборка приложения (`app/`)

Подробности в [`app/ACCOUNT_INTEGRATION.md`](app/ACCOUNT_INTEGRATION.md). Перед сборкой скопируйте `app/env.example.json` в `app/env.json` и укажите ваш URL биллинга:

```json
{
  "BACKEND_URL": "https://api.yourdomain.com/api/v1"
}
```

Далее соберите нужную платформу (нужны Flutter, Go и Rust):

```bash
cd app
flutter pub get
dart setup.dart android   # или windows, macos, linux
```
