import 'package:flutter/foundation.dart';

enum AccountTier {
  free,
  pro;

  static AccountTier parse(String? raw) {
    return raw?.toUpperCase() == 'PRO' ? AccountTier.pro : AccountTier.free;
  }

  String get wire => this == AccountTier.pro ? 'PRO' : 'FREE';
}

class BillingApiException implements Exception {
  final int? statusCode;
  final String message;

  const BillingApiException(this.message, {this.statusCode});

  @override
  String toString() => message;
}

@immutable
class BillingPlan {
  final String code;
  final String name;
  final AccountTier tier;
  final int price;
  final String currency;
  final int durationDays;
  final int trafficLimitGb;
  final String trafficResetStrategy;
  final int deviceLimit;
  final List<String> features;

  const BillingPlan({
    required this.code,
    required this.name,
    required this.tier,
    required this.price,
    required this.currency,
    required this.durationDays,
    required this.trafficLimitGb,
    required this.trafficResetStrategy,
    required this.deviceLimit,
    required this.features,
  });

  factory BillingPlan.fromJson(Map<String, dynamic> json) {
    final rawFeatures = json['features'];
    return BillingPlan(
      code: json['code'] as String? ?? '',
      name: json['name'] as String? ?? '',
      tier: AccountTier.parse(json['tier'] as String?),
      price: (json['price'] as num?)?.toInt() ?? 0,
      currency: json['currency'] as String? ?? 'RUB',
      durationDays: (json['durationDays'] as num?)?.toInt() ?? 0,
      trafficLimitGb: (json['trafficLimitGb'] as num?)?.toInt() ?? 0,
      trafficResetStrategy:
          json['trafficResetStrategy'] as String? ?? 'NO_RESET',
      deviceLimit: (json['deviceLimit'] as num?)?.toInt() ?? 0,
      features: rawFeatures is List
          ? [for (final item in rawFeatures) item.toString()]
          : const [],
    );
  }
}

@immutable
class BillingAccountUser {
  final String id;
  final String email;

  const BillingAccountUser({required this.id, required this.email});

  factory BillingAccountUser.fromJson(Map<String, dynamic> json) {
    return BillingAccountUser(
      id: json['id'] as String? ?? '',
      email: json['email'] as String? ?? '',
    );
  }

  Map<String, dynamic> toJson() => {'id': id, 'email': email};
}

@immutable
class BillingSubscription {
  final AccountTier tier;
  final String planCode;
  final String planName;
  final String status;
  final DateTime? expiresAt;
  final int trafficUsedBytes;
  final int trafficLimitBytes;
  final int deviceLimit;
  final String subscriptionUrl;
  final BillingAccountUser? account;

  const BillingSubscription({
    required this.tier,
    required this.planCode,
    required this.planName,
    required this.status,
    required this.expiresAt,
    required this.trafficUsedBytes,
    required this.trafficLimitBytes,
    required this.deviceLimit,
    required this.subscriptionUrl,
    required this.account,
  });

  factory BillingSubscription.fromJson(Map<String, dynamic> json) {
    final rawExpires = json['expiresAt'] as String?;
    final rawAccount = json['account'];
    return BillingSubscription(
      tier: AccountTier.parse(json['tier'] as String?),
      planCode: json['planCode'] as String? ?? '',
      planName: json['planName'] as String? ?? '',
      status: json['status'] as String? ?? 'ACTIVE',
      expiresAt: rawExpires == null || rawExpires.isEmpty
          ? null
          : DateTime.tryParse(rawExpires)?.toLocal(),
      trafficUsedBytes: (json['trafficUsedBytes'] as num?)?.toInt() ?? 0,
      trafficLimitBytes: (json['trafficLimitBytes'] as num?)?.toInt() ?? 0,
      deviceLimit: (json['deviceLimit'] as num?)?.toInt() ?? 0,
      subscriptionUrl: json['subscriptionUrl'] as String? ?? '',
      account: rawAccount is Map<String, dynamic>
          ? BillingAccountUser.fromJson(rawAccount)
          : null,
    );
  }

  Map<String, dynamic> toJson() => {
    'tier': tier.wire,
    'planCode': planCode,
    'planName': planName,
    'status': status,
    'expiresAt': expiresAt?.toUtc().toIso8601String(),
    'trafficUsedBytes': trafficUsedBytes,
    'trafficLimitBytes': trafficLimitBytes,
    'deviceLimit': deviceLimit,
    'subscriptionUrl': subscriptionUrl,
    'account': account?.toJson(),
  };
}

@immutable
class BillingPaymentProvider {
  final String code;
  final String name;

  const BillingPaymentProvider({required this.code, required this.name});

  factory BillingPaymentProvider.fromJson(Map<String, dynamic> json) {
    return BillingPaymentProvider(
      code: json['code'] as String? ?? '',
      name: json['name'] as String? ?? '',
    );
  }
}

@immutable
class BillingPaymentSession {
  final String paymentId;
  final String status;
  final String? confirmationUrl;
  final String? instructions;

  const BillingPaymentSession({
    required this.paymentId,
    required this.status,
    required this.confirmationUrl,
    required this.instructions,
  });

  factory BillingPaymentSession.fromJson(Map<String, dynamic> json) {
    return BillingPaymentSession(
      paymentId: json['paymentId'] as String? ?? '',
      status: json['status'] as String? ?? 'PENDING',
      confirmationUrl: json['confirmationUrl'] as String?,
      instructions: json['instructions'] as String?,
    );
  }
}

@immutable
class BillingPaymentStatus {
  final String paymentId;
  final String status;
  final String planCode;

  const BillingPaymentStatus({
    required this.paymentId,
    required this.status,
    required this.planCode,
  });

  factory BillingPaymentStatus.fromJson(Map<String, dynamic> json) {
    return BillingPaymentStatus(
      paymentId: json['paymentId'] as String? ?? '',
      status: json['status'] as String? ?? 'PENDING',
      planCode: json['planCode'] as String? ?? '',
    );
  }
}
