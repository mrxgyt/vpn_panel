import 'package:material_ui/material_ui.dart';

import 'account_models.dart';

class AccountStrings {
  final bool isRu;

  const AccountStrings._(this.isRu);

  factory AccountStrings.of(BuildContext context) {
    final code = Localizations.maybeLocaleOf(context)?.languageCode ?? 'en';
    return AccountStrings._(code.toLowerCase().startsWith('ru'));
  }

  String get cardTitle => isRu ? 'Подписка и тариф' : 'Subscription & Plan';
  String get accountTitle => isRu ? 'Аккаунт и подписка' : 'Account & Plan';
  String get freeBadge => 'FREE';
  String get proBadge => 'PRO';
  String get connectingPlan =>
      isRu ? 'Подключение тарифа...' : 'Syncing plan...';
  String get offlineHint =>
      isRu ? 'Не удалось обновить статус' : 'Could not refresh status';
  String get getPro => isRu ? 'Купить Pro' : 'Get Pro';
  String get extendPro => isRu ? 'Продлить Pro' : 'Extend Pro';
  String get signIn => isRu ? 'Войти' : 'Log in';
  String get signOut => isRu ? 'Выйти из аккаунта' : 'Log out';
  String get signOutConfirm => isRu
      ? 'Выйти из аккаунта? На этом устройстве снова включится бесплатный тариф.'
      : 'Log out of your account? This device will switch back to the Free tier.';
  String get accountDetails => isRu ? 'Управление' : 'Manage';
  String get plansTitle => isRu ? 'Тарифы' : 'Plans';
  String get proPlansSection => isRu ? 'Тарифы Pro' : 'Pro Plans';
  String get currentPlanSection => isRu ? 'Текущий тариф' : 'Current Plan';
  String get currentStatus => isRu ? 'Статус' : 'Status';
  String get trafficLabel => isRu ? 'Трафик' : 'Traffic';
  String get devicesLabel => isRu ? 'Устройства' : 'Devices';
  String get expiresLabel => isRu ? 'Действует до' : 'Expires';
  String get accountEmailLabel => isRu ? 'Аккаунт' : 'Account';
  String get notLoggedIn => isRu ? 'Не выполнен вход' : 'Not signed in';
  String get notLoggedInHint => isRu
      ? 'Войдите или зарегистрируйтесь, чтобы купить или использовать Pro.'
      : 'Sign in or register to purchase and use Pro.';
  String get unlimited => isRu ? 'Безлимит' : 'Unlimited';
  String get forever => isRu ? 'Бессрочно' : 'No expiry';
  String get active => isRu ? 'Активен' : 'Active';
  String get choosePlan => isRu ? 'Выбрать' : 'Choose';
  String get current => isRu ? 'Текущий' : 'Current';
  String get authLoginTab => isRu ? 'Вход' : 'Log in';
  String get authRegisterTab => isRu ? 'Регистрация' : 'Register';
  String get authTitleLogin => isRu ? 'Вход в аккаунт' : 'Sign in';
  String get authTitleRegister => isRu ? 'Регистрация для Pro' : 'Create account';
  String get emailLabel => 'Email';
  String get emailHint => 'user@example.com';
  String get passwordLabel => isRu ? 'Пароль' : 'Password';
  String get passwordHint =>
      isRu ? 'Минимум 8 символов' : 'At least 8 characters';
  String get authFooter => isRu
      ? 'Бесплатный тариф работает без входа. Аккаунт нужен для покупки и переноса Pro на ваши устройства.'
      : 'Free tier works without registration. An account is required to buy and use Pro across devices.';
  String get invalidEmailError =>
      isRu ? 'Введите корректный email.' : 'Enter a valid email address.';
  String get shortPasswordError => isRu
      ? 'Пароль должен содержать минимум 8 символов.'
      : 'Password must be at least 8 characters.';
  String get chooseProviderTitle =>
      isRu ? 'Способ оплаты' : 'Payment method';
  String get paymentPendingTitle =>
      isRu ? 'Ожидание оплаты' : 'Waiting for payment';
  String get paymentBrowserHint => isRu
      ? 'Оплата открыта в браузере. После подтверждения Pro активируется автоматически.'
      : 'Payment opened in your browser. Pro activates automatically once confirmed.';
  String get openPaymentPage =>
      isRu ? 'Открыть страницу оплаты' : 'Open payment page';
  String get paymentOrderLabel => isRu ? 'Номер заказа' : 'Order ID';
  String get paymentCanceled =>
      isRu ? 'Платёж отменён.' : 'Payment was canceled.';
  String get paymentTimeout => isRu
      ? 'Время ожидания истекло. Если вы уже оплатили, нажмите «Обновить».'
      : 'Timed out waiting for confirmation. Tap refresh if you already paid.';
  String get proActivatedSuccess =>
      isRu ? 'Тариф Pro активирован!' : 'Pro plan activated!';
  String get loggedInSuccess =>
      isRu ? 'Вход выполнен' : 'Signed in successfully';
  String get registeredSuccess =>
      isRu ? 'Аккаунт создан' : 'Account created';
  String get refreshTooltip => isRu ? 'Обновить' : 'Refresh';
  String get closeLabel => isRu ? 'Закрыть' : 'Close';
  String get cancelLabel => isRu ? 'Отмена' : 'Cancel';
  String get retryLabel => isRu ? 'Повторить' : 'Retry';
  String get noPlansAvailable =>
      isRu ? 'Тарифы пока не настроены' : 'No plans available yet';
  String get noProvidersAvailable => isRu
      ? 'Нет доступных способов оплаты'
      : 'No payment methods available';

  String formatMoney(int minorUnits, String currency) {
    if (minorUnits <= 0) {
      return isRu ? 'Бесплатно' : 'Free';
    }
    final major = minorUnits / 100;
    final formatted = major % 1 == 0
        ? major.toInt().toString()
        : major.toStringAsFixed(2);
    final symbol = switch (currency.toUpperCase()) {
      'RUB' => '₽',
      'USD' => '\$',
      'EUR' => '€',
      _ => currency.toUpperCase(),
    };
    return '$formatted $symbol';
  }

  String formatDuration(int days) {
    if (days <= 0) return forever;
    if (days == 30) return isRu ? '30 дней' : '30 days';
    if (days == 365) return isRu ? '12 месяцев' : '12 months';
    return isRu ? '$days дн.' : '$days days';
  }

  String formatTrafficBytes(int bytes) {
    if (bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    var value = bytes.toDouble();
    var idx = 0;
    while (value >= 1024 && idx < units.length - 1) {
      value /= 1024;
      idx++;
    }
    final digits = value >= 100 || idx == 0 ? 0 : 1;
    return '${value.toStringAsFixed(digits)} ${units[idx]}';
  }

  String formatTrafficUsage(BillingSubscription sub) {
    final used = formatTrafficBytes(sub.trafficUsedBytes);
    if (sub.trafficLimitBytes <= 0) {
      return '$used / $unlimited';
    }
    return '$used / ${formatTrafficBytes(sub.trafficLimitBytes)}';
  }

  String formatPlanTraffic(BillingPlan plan) {
    if (plan.trafficLimitGb <= 0) return unlimited;
    return isRu ? '${plan.trafficLimitGb} ГБ' : '${plan.trafficLimitGb} GB';
  }

  String formatDeviceLimit(int limit) {
    if (limit <= 0) return unlimited;
    return limit.toString();
  }

  String formatDate(DateTime? date) {
    if (date == null) return forever;
    final d = date.day.toString().padLeft(2, '0');
    final m = date.month.toString().padLeft(2, '0');
    final y = date.year.toString();
    return '$d.$m.$y';
  }
}
