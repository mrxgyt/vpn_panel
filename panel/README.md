# Развёртывание панели Remnawave и биллинга

Стек запускает 6 контейнеров:
- `remnawave`, `remnawave-db`, `remnawave-redis` — панель управления Remnawave;
- `billing`, `billing-db` — API регистрации, тарифов Free/Pro и оплаты;
- `caddy` — HTTPS-прокси для панели и API.

## 1. Подготовка DNS и `.env`

Создайте две A-записи на IP сервера, например:
- `panel.yourdomain.com` — панель Remnawave и ссылки подписки;
- `api.yourdomain.com` — backend биллинга для приложения.

На сервере в папке `panel/`:

```bash
chmod +x generate-secrets.sh
./generate-secrets.sh
```

Откройте `.env` и пропишите домены (`PANEL_DOMAIN`, `BILLING_DOMAIN`, `SUB_PUBLIC_DOMAIN=panel.yourdomain.com/api/sub`, `PUBLIC_URL=https://api.yourdomain.com`).

## 2. Первый запуск и получение API-токена панели

```bash
docker compose up -d
```

1. Откройте `https://panel.yourdomain.com` и создайте первого администратора Remnawave.
2. Подключите серверы (ноды) по инструкции из `../docs/docs/install/remnawave-node.md`.
3. В **Internal Squads** создайте два сквада (например, `Free` с бесплатными серверами и `Pro` со всеми серверами) и скопируйте их UUID.
4. В **Settings → API Tokens** создайте API-токен панели и вставьте его в `panel/.env` в переменную `REMNAWAVE_API_TOKEN`.
5. Пропишите скопированные UUID в `../backend/config/plans.json` в поле `internalSquadUuids` у тарифов `free`, `pro_month`, `pro_year` (или обновите тарифы позже через `PUT /api/v1/admin/plans/:code`).
6. Перезапустите биллинг:

```bash
docker compose up -d --build billing
```

Проверка: `curl https://api.yourdomain.com/api/v1/health` должен вернуть `{"ok":true}`.

## 3. Платежи

По умолчанию включён ручной режим (`PAYMENT_PROVIDERS=manual`): пользователь видит ID платежа и инструкцию, а вы подтверждаете оплату через админ-API:

```bash
curl -X POST https://api.yourdomain.com/api/v1/admin/payments/<PAYMENT_ID>/confirm \
  -H "X-Admin-Token: <ADMIN_TOKEN из .env>"
```

Для автоматической оплаты через ЮKassa или CryptoBot раскомментируйте ключи в `panel/.env`, добавьте провайдер в `PAYMENT_PROVIDERS=yookassa,cryptobot,manual` и укажите webhook URL:
- ЮKassa: `https://api.yourdomain.com/api/v1/payments/webhook/yookassa`
- CryptoBot: `https://api.yourdomain.com/api/v1/payments/webhook/cryptobot`
