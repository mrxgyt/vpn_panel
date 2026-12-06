import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'account_models.dart';

const _storageKey = 'flclashx_billing_account_v1';

@immutable
class PersistedAccountData {
  final String? deviceToken;
  final String? accessToken;
  final String? fallbackHwid;
  final int? managedProfileId;
  final String? managedSubscriptionUrl;
  final BillingSubscription? cachedSubscription;

  const PersistedAccountData({
    this.deviceToken,
    this.accessToken,
    this.fallbackHwid,
    this.managedProfileId,
    this.managedSubscriptionUrl,
    this.cachedSubscription,
  });

  PersistedAccountData copyWith({
    String? deviceToken,
    bool clearDeviceToken = false,
    String? accessToken,
    bool clearAccessToken = false,
    String? fallbackHwid,
    int? managedProfileId,
    bool clearManagedProfileId = false,
    String? managedSubscriptionUrl,
    bool clearManagedSubscriptionUrl = false,
    BillingSubscription? cachedSubscription,
    bool clearCachedSubscription = false,
  }) {
    return PersistedAccountData(
      deviceToken: clearDeviceToken ? null : (deviceToken ?? this.deviceToken),
      accessToken: clearAccessToken ? null : (accessToken ?? this.accessToken),
      fallbackHwid: fallbackHwid ?? this.fallbackHwid,
      managedProfileId: clearManagedProfileId
          ? null
          : (managedProfileId ?? this.managedProfileId),
      managedSubscriptionUrl: clearManagedSubscriptionUrl
          ? null
          : (managedSubscriptionUrl ?? this.managedSubscriptionUrl),
      cachedSubscription: clearCachedSubscription
          ? null
          : (cachedSubscription ?? this.cachedSubscription),
    );
  }

  factory PersistedAccountData.fromJson(Map<String, dynamic> json) {
    final rawSub = json['cachedSubscription'];
    return PersistedAccountData(
      deviceToken: json['deviceToken'] as String?,
      accessToken: json['accessToken'] as String?,
      fallbackHwid: json['fallbackHwid'] as String?,
      managedProfileId: (json['managedProfileId'] as num?)?.toInt(),
      managedSubscriptionUrl: json['managedSubscriptionUrl'] as String?,
      cachedSubscription: rawSub is Map<String, dynamic>
          ? BillingSubscription.fromJson(rawSub)
          : null,
    );
  }

  Map<String, dynamic> toJson() => {
    'deviceToken': deviceToken,
    'accessToken': accessToken,
    'fallbackHwid': fallbackHwid,
    'managedProfileId': managedProfileId,
    'managedSubscriptionUrl': managedSubscriptionUrl,
    'cachedSubscription': cachedSubscription?.toJson(),
  };
}

class AccountStorage {
  Future<PersistedAccountData> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_storageKey);
      if (raw == null || raw.isEmpty) {
        return const PersistedAccountData();
      }
      final decoded = jsonDecode(raw);
      if (decoded is Map<String, dynamic>) {
        return PersistedAccountData.fromJson(decoded);
      }
      return const PersistedAccountData();
    } catch (_) {
      return const PersistedAccountData();
    }
  }

  Future<void> save(PersistedAccountData data) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_storageKey, jsonEncode(data.toJson()));
    } catch (_) {
      // Ignore storage write errors on constrained platforms.
    }
  }
}
