# Billing API — контракт между приложением и backend

Базовый URL: `https://api.example.com/api/v1` (в приложении задаётся через `--dart-define=BACKEND_URL=...`).
Все ответы — JSON. Ошибки: HTTP 4xx/5xx с телом `{ "statusCode": 400, "message": "текст" | ["текст", ...], "error": "Bad Request" }`.

## Авторизация

Два типа токенов (JWT, заголовок `Authorization: Bearer <token>`):

| Токен | Откуда | Срок | Что даёт |
| --- | --- | --- | --- |
| `deviceToken` | `POST /device/register` | 365 дней | доступ к `/me` для бесплатного устройства |
| `accessToken` | `POST /auth/register` или `/auth/login` | 30 дней | доступ к `/me`, `/payments`, привязка устройства к аккаунту |

Приложение хранит оба. Для `/me` шлёт `accessToken`, если он есть, иначе `deviceToken`.

## Модели

```jsonc
// Plan
{
  "code": "pro_month",          // уникальный код
  "name": "Pro — 1 месяц",
  "tier": "PRO",                // "FREE" | "PRO"
  "price": 19900,               // в минимальных единицах (копейки/центы); 0 для FREE
  "currency": "RUB",
  "durationDays": 30,           // 0 = бессрочно (для FREE)
  "trafficLimitGb": 0,          // 0 = безлимит
  "trafficResetStrategy": "NO_RESET", // NO_RESET | DAY | WEEK | MONTH | MONTH_ROLLING
  "deviceLimit": 5,             // 0 = без ограничения
  "features": ["Все серверы", "Безлимитный трафик"]
}

// Subscription state (ответ /me)
{
  "tier": "FREE",               // "FREE" | "PRO" — что действует СЕЙЧАС
  "planCode": "free",
  "planName": "Бесплатный",
  "status": "ACTIVE",           // статус пользователя в Remnawave: ACTIVE | LIMITED | EXPIRED | DISABLED
  "expiresAt": null,            // ISO-8601 или null (бессрочно)
  "trafficUsedBytes": 123456,
  "trafficLimitBytes": 10737418240, // 0 = безлимит
  "deviceLimit": 1,
  "subscriptionUrl": "https://panel.example.com/api/sub/AbCdEf...",
  "account": null               // или { "id": "...", "email": "user@mail.com" } если вошли
}
```

## Эндпоинты

### `POST /device/register` — первое открытие приложения (без логина)
Тело: `{ "hwid": "A1B2C3D4E5F60718", "os": "Android", "osVersion": "14", "model": "Pixel 8" }`
(`hwid` — то же значение, что приложение шлёт в заголовке `x-hwid`; 10–64 символа `[a-zA-Z0-9=-]`.)

Идемпотентно: повторный вызов с тем же `hwid` возвращает тот же бесплатный аккаунт.
Ответ `200`: `{ "deviceToken": "...", "subscription": <Subscription state> }`

### `GET /plans` — публичный список тарифов
Ответ `200`: `{ "plans": [<Plan>, ...] }` (только активные, отсортированы по цене).

### `POST /auth/register` — регистрация для Pro
Тело: `{ "email": "user@mail.com", "password": "min 8 символов", "deviceToken": "..." }` (`deviceToken` опционален — привязывает текущее устройство).
Ответ `201`: `{ "accessToken": "...", "subscription": <Subscription state> }`. `409` — email занят.

### `POST /auth/login`
Тело: `{ "email": "...", "password": "...", "deviceToken": "..." }`
Ответ `200`: `{ "accessToken": "...", "subscription": <Subscription state> }`. `401` — неверные данные.

### `GET /me` — текущее состояние подписки (deviceToken или accessToken)
Ответ `200`: `<Subscription state>`.
Правило: если у аккаунта активен Pro → `subscriptionUrl` Pro-пользователя; иначе — бесплатная подписка устройства.
Приложение вызывает при старте и раз в ~10 минут; если `subscriptionUrl` изменился — заменяет профиль.

### `POST /payments` — создать платёж (только accessToken)
Тело: `{ "planCode": "pro_month", "provider": "yookassa" }` (`provider` опционален, по умолчанию — `PAYMENT_DEFAULT_PROVIDER`).
Ответ `201`:
```json
{ "paymentId": "...", "status": "PENDING", "confirmationUrl": "https://..." , "instructions": null }
```
`confirmationUrl` — открыть во внешнем браузере. Если провайдер `manual` — `confirmationUrl: null`, `instructions` содержит текст для пользователя.

### `GET /payments/:id` — статус платежа (только accessToken)
Ответ `200`: `{ "paymentId": "...", "status": "PENDING" | "SUCCEEDED" | "CANCELED", "planCode": "pro_month" }`
Приложение опрашивает раз в 3–5 секунд после возврата из браузера, при `SUCCEEDED` вызывает `/me`.

### `GET /payments/providers` — список включённых платёжных провайдеров
Ответ `200`: `{ "providers": [{ "code": "manual", "name": "Оплата через администратора" }] }`

### `POST /payments/webhook/:provider` — вебхук от платёжки (вызывает провайдер, не приложение)

## Админ API (заголовок `X-Admin-Token: <ADMIN_TOKEN>`)

| Метод | Путь | Назначение |
| --- | --- | --- |
| GET | `/admin/plans` | все тарифы, включая неактивные |
| PUT | `/admin/plans/:code` | создать/изменить тариф (тело — Plan + `isActive`) |
| GET | `/admin/accounts?email=` | поиск аккаунтов |
| POST | `/admin/accounts/:id/grant` | выдать Pro вручную: `{ "planCode": "pro_month", "days": 30 }` |
| POST | `/admin/payments/:id/confirm` | подтвердить ручной платёж |
