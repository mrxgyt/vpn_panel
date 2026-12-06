# Интеграция аккаунта и тарифов Free / Pro в FlClashX

## Что добавлено и изменено

Новые файлы:
- `lib/features/account/account_config.dart` — адрес backend через `--dart-define=BACKEND_URL=...`.
- `lib/features/account/account_models.dart` — модели тарифа, подписки, провайдеров и платежа.
- `lib/features/account/account_storage.dart` — локальное хранение `deviceToken`, `accessToken`, `managedProfileId` и кэша подписки в `SharedPreferences`.
- `lib/features/account/account_api.dart` — HTTP-клиент к `backend` (Dio).
- `lib/features/account/account_strings.dart` — встроенная локализация (русский и английский) без кодогенерации `intl_utils`.
- `lib/features/account/account_card.dart` — карточка «Подписка и тариф» на главном экране (Free / Pro, трафик, кнопки входа и покупки Pro).
- `lib/features/account/account_sheet.dart` — экран состояния подписки и управления аккаунтом.
- `lib/features/account/auth_sheet.dart` — форма входа и регистрации по email и паролю.
- `lib/features/account/plans_sheet.dart` — список тарифов, выбор платёжного провайдера, открытие оплаты и опрос статуса платежа.
- `lib/features/account/account.dart` — экспорты модуля.
- `lib/providers/account.dart` — `AccountController` и `accountProvider` (Riverpod `Notifier`).
- `env.example.json` — шаблон конфигурации `BACKEND_URL` для сборки.

Изменённые файлы:
- `lib/bootstrap.dart` — вызов `accountProvider.notifier.bootstrapSync()` после запуска ядра.
- `lib/manager/app_manager.dart` — обновление подписки при возврате приложения из фона (`onAppResumed`).
- `lib/providers/providers.dart` — экспорт `account.dart`.
- `lib/features/features.dart` — экспорт `account/account.dart`.
- `lib/views/dashboard/dashboard.dart` и `lib/views/dashboard/wide.dart` — карточка подписки на мобильном и десктопном дашборде.
- `lib/views/tools.dart` — раздел «Подписка и тариф» в настройках.

## Как работает при запуске

1. При первом запуске приложение берёт аппаратный идентификатор из `deviceIdentity.headers()` (`x-hwid`) и регистрирует устройство на `POST /device/register` без логина.
2. Backend создаёт бесплатного пользователя в Remnawave и возвращает `deviceToken` и `subscriptionUrl`.
3. `AccountController` добавляет полученный `subscriptionUrl` как активный профиль (`VPN Free`) без перехода на вкладку профилей.
4. Когда пользователь входит/регистрируется (`POST /auth/register` или `/auth/login`), текущее устройство (`deviceToken`) привязывается к аккаунту.
5. После оплаты Pro (или ручного подтверждения) `GET /me` возвращает новую ссылку `subscriptionUrl` для Pro; приложение автоматически добавляет профиль `VPN Pro`, выбирает его активным и удаляет старый управляемый профиль.
6. При оффлайне или недоступности backend приложение не падает и сохраняет текущий профиль.

## Настройка `BACKEND_URL` при сборке

`setup.dart` уже передаёт `--dart-define-from-file=env.json` в `flutter build`. Перед сборкой скопируйте `env.example.json` в `env.json` и укажите ваш домен биллинга:

```json
{
  "BACKEND_URL": "https://api.yourdomain.com/api/v1"
}
```

Затем выполните обычную сборку:

```bash
flutter pub get
dart setup.dart android   # или windows, macos, linux
```

Для отладочного запуска напрямую через Flutter CLI:

```bash
flutter run --dart-define=BACKEND_URL=https://api.yourdomain.com/api/v1
```

## Что проверить после первой реальной сборки

На этой машине отсутствовали Flutter/Dart SDK, поэтому при первой сборке на целевой системе выполните:

```bash
cd app
flutter pub get
flutter analyze
flutter test test/lint/
```
