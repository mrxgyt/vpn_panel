import 'dart:async';
import 'dart:math' as math;

import 'package:fl_clash/common/common.dart';
import 'package:fl_clash/features/account/account_api.dart';
import 'package:fl_clash/features/account/account_models.dart';
import 'package:fl_clash/features/account/account_storage.dart';
import 'package:fl_clash/models/models.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'action.dart';
import 'config.dart';
import 'database.dart';

@immutable
class AccountState {
  final bool initialized;
  final bool syncing;
  final BillingSubscription? subscription;
  final String? deviceToken;
  final String? accessToken;
  final int? managedProfileId;
  final String? error;

  const AccountState({
    this.initialized = false,
    this.syncing = false,
    this.subscription,
    this.deviceToken,
    this.accessToken,
    this.managedProfileId,
    this.error,
  });

  bool get isLoggedIn =>
      (accessToken != null && accessToken!.isNotEmpty) ||
      subscription?.account != null;

  bool get isPro => subscription?.tier == AccountTier.pro;

  AccountState copyWith({
    bool? initialized,
    bool? syncing,
    BillingSubscription? subscription,
    bool clearSubscription = false,
    String? deviceToken,
    bool clearDeviceToken = false,
    String? accessToken,
    bool clearAccessToken = false,
    int? managedProfileId,
    bool clearManagedProfileId = false,
    String? error,
    bool clearError = false,
  }) {
    return AccountState(
      initialized: initialized ?? this.initialized,
      syncing: syncing ?? this.syncing,
      subscription: clearSubscription
          ? null
          : (subscription ?? this.subscription),
      deviceToken: clearDeviceToken ? null : (deviceToken ?? this.deviceToken),
      accessToken: clearAccessToken ? null : (accessToken ?? this.accessToken),
      managedProfileId: clearManagedProfileId
          ? null
          : (managedProfileId ?? this.managedProfileId),
      error: clearError ? null : (error ?? this.error),
    );
  }
}

class AccountController extends Notifier<AccountState> {
  final AccountApiClient _api = AccountApiClient();
  final AccountStorage _storage = AccountStorage();

  Timer? _refreshTimer;
  DateTime? _lastSyncAt;
  Future<void>? _inFlightSync;
  PersistedAccountData _persisted = const PersistedAccountData();

  static final _hwidPattern = RegExp(r'^[a-zA-Z0-9=-]{10,64}$');

  @override
  AccountState build() {
    ref.onDispose(() {
      _refreshTimer?.cancel();
      _refreshTimer = null;
    });
    return const AccountState();
  }

  Future<void> bootstrapSync() async {
    _persisted = await _storage.load();
    state = state.copyWith(
      initialized: true,
      deviceToken: _persisted.deviceToken,
      accessToken: _persisted.accessToken,
      managedProfileId: _persisted.managedProfileId,
      subscription: _persisted.cachedSubscription,
      clearError: true,
    );

    _refreshTimer ??= Timer.periodic(const Duration(minutes: 10), (_) {
      unawaited(refreshMe(silent: true));
    });

    await _runSync(silent: true);
  }

  Future<void> onAppResumed() async {
    if (!state.initialized) {
      return;
    }
    final last = _lastSyncAt;
    if (last != null &&
        DateTime.now().difference(last) < const Duration(seconds: 45)) {
      return;
    }
    await refreshMe(silent: true);
  }

  Future<void> refreshMe({bool silent = false}) {
    return _inFlightSync ??= _runSync(
      silent: silent,
    ).whenComplete(() => _inFlightSync = null);
  }

  Future<void> _runSync({required bool silent}) async {
    state = state.copyWith(syncing: true, clearError: true);
    try {
      await _ensureDeviceRegistered();

      final activeToken = _preferredToken();
      if (activeToken == null || activeToken.isEmpty) {
        state = state.copyWith(syncing: false);
        return;
      }

      BillingSubscription sub;
      try {
        sub = await _api.getMe(activeToken);
      } on BillingApiException catch (error) {
        if (error.statusCode == 401 && _persisted.accessToken != null) {
          _persisted = _persisted.copyWith(clearAccessToken: true);
          await _storage.save(_persisted);
          state = state.copyWith(clearAccessToken: true);
          final fallbackToken = _persisted.deviceToken;
          if (fallbackToken == null || fallbackToken.isEmpty) {
            rethrow;
          }
          sub = await _api.getMe(fallbackToken);
        } else {
          rethrow;
        }
      }

      _lastSyncAt = DateTime.now();
      await _applySubscription(sub);
    } catch (error) {
      commonPrint.log('account sync failed: $error', logLevel: LogLevel.warning);
      if (!silent) {
        state = state.copyWith(error: error.toString());
      }
    } finally {
      state = state.copyWith(syncing: false);
    }
  }

  String? _preferredToken() {
    final access = _persisted.accessToken;
    if (access != null && access.isNotEmpty) {
      return access;
    }
    final device = _persisted.deviceToken;
    if (device != null && device.isNotEmpty) {
      return device;
    }
    return null;
  }

  Future<void> _ensureDeviceRegistered() async {
    final existing = _persisted.deviceToken;
    if (existing != null && existing.isNotEmpty) {
      return;
    }
    final headers = await deviceIdentity.headers();
    var hwid = headers[hwidHeader];
    if (hwid == null || !_hwidPattern.hasMatch(hwid)) {
      hwid = _persisted.fallbackHwid ?? _generateFallbackHwid();
      _persisted = _persisted.copyWith(fallbackHwid: hwid);
      await _storage.save(_persisted);
    }
    final result = await _api.registerDevice(
      hwid: hwid,
      os: headers[deviceOsHeader],
      osVersion: headers[deviceOsVersionHeader],
      model: headers[deviceModelHeader],
    );
    _persisted = _persisted.copyWith(
      deviceToken: result.deviceToken,
      cachedSubscription: result.subscription,
    );
    await _storage.save(_persisted);
    state = state.copyWith(
      deviceToken: result.deviceToken,
      subscription: result.subscription,
    );
    await _syncManagedProfile(result.subscription);
  }

  String _generateFallbackHwid() {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    final random = math.Random.secure();
    return List<String>.generate(
      16,
      (_) => alphabet[random.nextInt(alphabet.length)],
    ).join();
  }

  Future<void> _applySubscription(BillingSubscription sub) async {
    _persisted = _persisted.copyWith(cachedSubscription: sub);
    await _storage.save(_persisted);
    state = state.copyWith(subscription: sub, clearError: true);
    await _syncManagedProfile(sub);
  }

  Future<void> _syncManagedProfile(BillingSubscription sub) async {
    final url = sub.subscriptionUrl.trim();
    if (url.isEmpty) {
      return;
    }
    try {
      final profiles = ref.read(profilesProvider);
      final oldManagedId = _persisted.managedProfileId;
      final existingSameUrl = profiles.cast<Profile?>().firstWhere(
        (profile) => profile != null && profile.url == url,
        orElse: () => null,
      );

      if (existingSameUrl != null) {
        if (oldManagedId != existingSameUrl.id ||
            _persisted.managedSubscriptionUrl != url) {
          _persisted = _persisted.copyWith(
            managedProfileId: existingSameUrl.id,
            managedSubscriptionUrl: url,
          );
          await _storage.save(_persisted);
          state = state.copyWith(managedProfileId: existingSameUrl.id);
        }
        if (ref.read(currentProfileIdProvider) == null) {
          ref.read(currentProfileIdProvider.notifier).value =
              existingSameUrl.id;
        }
        return;
      }

      final label = sub.tier == AccountTier.pro ? 'VPN Pro' : 'VPN Free';
      final added = await ref
          .read(profilesActionProvider.notifier)
          .addProfileFromLink(
            url,
            label: label,
            sendDeviceHeaders: true,
            showProfiles: false,
          );
      if (added == null) {
        return;
      }
      ref.read(currentProfileIdProvider.notifier).value = added.id;

      if (oldManagedId != null &&
          oldManagedId != added.id &&
          ref.read(profilesProvider).getProfile(oldManagedId) != null) {
        await ref
            .read(profilesActionProvider.notifier)
            .deleteProfile(oldManagedId);
      }

      _persisted = _persisted.copyWith(
        managedProfileId: added.id,
        managedSubscriptionUrl: url,
      );
      await _storage.save(_persisted);
      state = state.copyWith(managedProfileId: added.id);
    } catch (error) {
      commonPrint.log(
        'managed profile sync skipped: $error',
        logLevel: LogLevel.warning,
      );
    }
  }

  Future<void> register({
    required String email,
    required String password,
  }) async {
    state = state.copyWith(syncing: true, clearError: true);
    try {
      await _ensureDeviceRegistered().catchError((_) {});
      final res = await _api.register(
        email: email.trim(),
        password: password,
        deviceToken: _persisted.deviceToken,
      );
      _persisted = _persisted.copyWith(accessToken: res.accessToken);
      await _storage.save(_persisted);
      state = state.copyWith(accessToken: res.accessToken);
      _lastSyncAt = DateTime.now();
      await _applySubscription(res.subscription);
    } finally {
      state = state.copyWith(syncing: false);
    }
  }

  Future<void> login({
    required String email,
    required String password,
  }) async {
    state = state.copyWith(syncing: true, clearError: true);
    try {
      await _ensureDeviceRegistered().catchError((_) {});
      final res = await _api.login(
        email: email.trim(),
        password: password,
        deviceToken: _persisted.deviceToken,
      );
      _persisted = _persisted.copyWith(accessToken: res.accessToken);
      await _storage.save(_persisted);
      state = state.copyWith(accessToken: res.accessToken);
      _lastSyncAt = DateTime.now();
      await _applySubscription(res.subscription);
    } finally {
      state = state.copyWith(syncing: false);
    }
  }

  Future<void> logout() async {
    _persisted = _persisted.copyWith(clearAccessToken: true);
    await _storage.save(_persisted);
    state = state.copyWith(clearAccessToken: true, clearError: true);
    await refreshMe(silent: false);
  }

  Future<List<BillingPlan>> fetchPlans() => _api.getPlans();

  Future<List<BillingPaymentProvider>> fetchPaymentProviders() =>
      _api.getPaymentProviders();

  Future<BillingPaymentSession> createPayment({
    required String planCode,
    String? provider,
  }) {
    final token = _persisted.accessToken;
    if (token == null || token.isEmpty) {
      throw const BillingApiException('Not logged in', statusCode: 401);
    }
    return _api.createPayment(
      accessToken: token,
      planCode: planCode,
      provider: provider,
    );
  }

  Future<BillingPaymentStatus> getPaymentStatus(String paymentId) {
    final token = _persisted.accessToken;
    if (token == null || token.isEmpty) {
      throw const BillingApiException('Not logged in', statusCode: 401);
    }
    return _api.getPaymentStatus(accessToken: token, paymentId: paymentId);
  }
}

final accountProvider = NotifierProvider<AccountController, AccountState>(
  AccountController.new,
);
