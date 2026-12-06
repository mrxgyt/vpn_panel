import 'package:dio/dio.dart';

import 'account_config.dart';
import 'account_models.dart';

class AccountApiClient {
  AccountApiClient({String? baseUrl})
    : _dio = Dio(
        BaseOptions(
          baseUrl: _normalizeBaseUrl(baseUrl ?? billingBackendUrl),
          connectTimeout: const Duration(seconds: 15),
          receiveTimeout: const Duration(seconds: 20),
          headers: const {'Content-Type': 'application/json'},
        ),
      );

  final Dio _dio;

  static String _normalizeBaseUrl(String raw) {
    return raw.endsWith('/') ? raw.substring(0, raw.length - 1) : raw;
  }

  Options _authOptions(String token) =>
      Options(headers: {'Authorization': 'Bearer $token'});

  BillingApiException _mapError(Object error) {
    if (error is BillingApiException) {
      return error;
    }
    if (error is DioException) {
      final status = error.response?.statusCode;
      final data = error.response?.data;
      if (data is Map<String, dynamic>) {
        final msg = data['message'];
        if (msg is String && msg.isNotEmpty) {
          return BillingApiException(msg, statusCode: status);
        }
        if (msg is List && msg.isNotEmpty) {
          return BillingApiException(
            msg.map((e) => e.toString()).join('\n'),
            statusCode: status,
          );
        }
      }
      return BillingApiException(
        error.message ?? 'Network request failed',
        statusCode: status,
      );
    }
    return BillingApiException(error.toString());
  }

  Future<({String deviceToken, BillingSubscription subscription})>
  registerDevice({
    required String hwid,
    String? os,
    String? osVersion,
    String? model,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/device/register',
        data: {
          'hwid': hwid,
          if (os != null && os.isNotEmpty) 'os': os,
          if (osVersion != null && osVersion.isNotEmpty) 'osVersion': osVersion,
          if (model != null && model.isNotEmpty) 'model': model,
        },
      );
      final body = res.data ?? const <String, dynamic>{};
      final token = body['deviceToken'] as String? ?? '';
      final sub = BillingSubscription.fromJson(
        (body['subscription'] as Map<String, dynamic>?) ??
            const <String, dynamic>{},
      );
      return (deviceToken: token, subscription: sub);
    } catch (error) {
      throw _mapError(error);
    }
  }

  Future<List<BillingPlan>> getPlans() async {
    try {
      final res = await _dio.get<Map<String, dynamic>>('/plans');
      final list = res.data?['plans'];
      if (list is! List) return const [];
      return [
        for (final item in list)
          if (item is Map<String, dynamic>) BillingPlan.fromJson(item),
      ];
    } catch (error) {
      throw _mapError(error);
    }
  }

  Future<({String accessToken, BillingSubscription subscription})> register({
    required String email,
    required String password,
    String? deviceToken,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/auth/register',
        data: {
          'email': email,
          'password': password,
          if (deviceToken != null && deviceToken.isNotEmpty)
            'deviceToken': deviceToken,
        },
      );
      final body = res.data ?? const <String, dynamic>{};
      return (
        accessToken: body['accessToken'] as String? ?? '',
        subscription: BillingSubscription.fromJson(
          (body['subscription'] as Map<String, dynamic>?) ??
              const <String, dynamic>{},
        ),
      );
    } catch (error) {
      throw _mapError(error);
    }
  }

  Future<({String accessToken, BillingSubscription subscription})> login({
    required String email,
    required String password,
    String? deviceToken,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/auth/login',
        data: {
          'email': email,
          'password': password,
          if (deviceToken != null && deviceToken.isNotEmpty)
            'deviceToken': deviceToken,
        },
      );
      final body = res.data ?? const <String, dynamic>{};
      return (
        accessToken: body['accessToken'] as String? ?? '',
        subscription: BillingSubscription.fromJson(
          (body['subscription'] as Map<String, dynamic>?) ??
              const <String, dynamic>{},
        ),
      );
    } catch (error) {
      throw _mapError(error);
    }
  }

  Future<BillingSubscription> getMe(String token) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/me',
        options: _authOptions(token),
      );
      return BillingSubscription.fromJson(res.data ?? const <String, dynamic>{});
    } catch (error) {
      throw _mapError(error);
    }
  }

  Future<List<BillingPaymentProvider>> getPaymentProviders() async {
    try {
      final res = await _dio.get<Map<String, dynamic>>('/payments/providers');
      final list = res.data?['providers'];
      if (list is! List) return const [];
      return [
        for (final item in list)
          if (item is Map<String, dynamic>)
            BillingPaymentProvider.fromJson(item),
      ];
    } catch (error) {
      throw _mapError(error);
    }
  }

  Future<BillingPaymentSession> createPayment({
    required String accessToken,
    required String planCode,
    String? provider,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/payments',
        options: _authOptions(accessToken),
        data: {
          'planCode': planCode,
          if (provider != null && provider.isNotEmpty) 'provider': provider,
        },
      );
      return BillingPaymentSession.fromJson(
        res.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw _mapError(error);
    }
  }

  Future<BillingPaymentStatus> getPaymentStatus({
    required String accessToken,
    required String paymentId,
  }) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/payments/$paymentId',
        options: _authOptions(accessToken),
      );
      return BillingPaymentStatus.fromJson(
        res.data ?? const <String, dynamic>{},
      );
    } catch (error) {
      throw _mapError(error);
    }
  }
}
