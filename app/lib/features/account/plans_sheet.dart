import 'dart:async';

import 'package:fl_clash/common/common.dart';
import 'package:fl_clash/providers/providers.dart';
import 'package:fl_clash/ui/icons/icons.dart';
import 'package:fl_clash/ui/ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import 'account_models.dart';
import 'account_strings.dart';
import 'auth_sheet.dart';

Future<void> showPlansSheet(BuildContext context) {
  if (isSheetPage(context)) {
    return Navigator.of(
      context,
    ).push(PagedSheetRoute(builder: (_) => const _PlansSheet()));
  }
  return showSheet<void>(
    context: context,
    builder: (_) => const _PlansSheet(),
  );
}

class _PlansSheet extends ConsumerStatefulWidget {
  const _PlansSheet();

  @override
  ConsumerState<_PlansSheet> createState() => _PlansSheetState();
}

class _PlansSheetState extends ConsumerState<_PlansSheet> {
  List<BillingPlan>? _plans;
  List<BillingPaymentProvider> _providers = const [];
  String? _error;
  bool _loading = true;
  bool _buying = false;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final controller = ref.read(accountProvider.notifier);
      final (plans, providers) = await (
        controller.fetchPlans(),
        controller.fetchPaymentProviders(),
      ).wait;
      if (!mounted) return;
      setState(() {
        _plans = plans;
        _providers = providers;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loading = false;
      });
    }
  }

  Future<String?> _pickProvider(
    BuildContext context,
    List<BillingPaymentProvider> providers,
  ) async {
    if (providers.isEmpty) return null;
    if (providers.length == 1) return providers.first.code;
    final strings = AccountStrings.of(context);
    return dialogs.showCommonDialog<String>(
      context: context,
      child: CommonDialog(
        title: strings.chooseProviderTitle,
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: Text(strings.cancelLabel),
          ),
        ],
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final provider in providers)
              ListTile(
                title: Text(provider.name),
                trailing: const GlyphIcon(AppGlyphs.chevronForward, size: 18),
                onTap: () => Navigator.of(context).pop(provider.code),
              ),
          ],
        ),
      ),
    );
  }

  Future<void> _buyPlan(BillingPlan plan) async {
    if (_buying) return;
    final strings = AccountStrings.of(context);
    var accountState = ref.read(accountProvider);
    if (!accountState.isLoggedIn) {
      final loggedIn = await showAuthSheet(context, startWithRegister: true);
      if (!loggedIn || !mounted) return;
      accountState = ref.read(accountProvider);
      if (!accountState.isLoggedIn) return;
    }

    var providers = _providers;
    if (providers.isEmpty) {
      try {
        providers = await ref
            .read(accountProvider.notifier)
            .fetchPaymentProviders();
      } catch (_) {}
    }
    if (!mounted) return;
    if (providers.isEmpty) {
      context.showNotifier(strings.noProvidersAvailable);
      return;
    }

    final selectedProvider = await _pickProvider(context, providers);
    if (selectedProvider == null || !mounted) return;

    setState(() => _buying = true);
    try {
      final session = await ref
          .read(accountProvider.notifier)
          .createPayment(planCode: plan.code, provider: selectedProvider);
      if (!mounted) return;
      final paid = await _showPaymentPendingDialog(context, session);
      if (!mounted) return;
      if (paid == true) {
        context.showNotifier(strings.proActivatedSuccess);
        Navigator.of(context).pop();
      }
    } catch (error) {
      if (!mounted) return;
      await dialogs.showAlert(message: TextSpan(text: error.toString()));
    } finally {
      if (mounted) {
        setState(() => _buying = false);
      }
    }
  }

  Future<bool?> _showPaymentPendingDialog(
    BuildContext context,
    BillingPaymentSession session,
  ) {
    return dialogs.showCommonDialog<bool>(
      context: context,
      dismissible: false,
      child: _PaymentPendingDialog(session: session),
    );
  }

  @override
  Widget build(BuildContext context) {
    final strings = AccountStrings.of(context);
    final accountState = ref.watch(accountProvider);
    return CommonScaffold(
      title: strings.plansTitle,
      actions: [
        AppBarActionButton(
          data: IconButtonData(
            glyph: AppGlyphs.refresh,
            tooltip: strings.refreshTooltip,
            isLoading: _loading,
            onPressed: _load,
          ),
        ),
      ],
      body: Builder(
        builder: (context) {
          if (_loading && _plans == null) {
            return const Center(child: CommonCircleLoading.page());
          }
          if (_error != null && _plans == null) {
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  spacing: 12,
                  children: [
                    Text(
                      _error!,
                      textAlign: TextAlign.center,
                      style: AppTextStyle.subheadline.of(context),
                    ),
                    FilledButton.tonal(
                      onPressed: _load,
                      child: Text(strings.retryLabel),
                    ),
                  ],
                ),
              ),
            );
          }

          final plans = _plans ?? const [];
          if (plans.isEmpty) {
            return Center(
              child: Text(
                strings.noPlansAvailable,
                style: AppTextStyle.subheadline.of(context),
              ),
            );
          }

          final proPlans = [
            for (final plan in plans)
              if (plan.tier == AccountTier.pro) plan,
          ];
          final freePlans = [
            for (final plan in plans)
              if (plan.tier == AccountTier.free) plan,
          ];
          final currentCode = accountState.subscription?.planCode;

          return ListView(
            padding: const EdgeInsets.symmetric(horizontal: 16).copyWith(
              top: context.sectionsTopPadding,
              bottom: 20 + context.bottomInset,
            ),
            children: [
              if (proPlans.isNotEmpty) ...[
                ListHeader(title: strings.proPlansSection),
                Column(
                  spacing: 12,
                  children: [
                    for (final plan in proPlans)
                      _PlanCard(
                        plan: plan,
                        isCurrent: currentCode == plan.code,
                        busy: _buying,
                        onSelect: () => unawaited(_buyPlan(plan)),
                      ),
                  ],
                ),
              ],
              if (freePlans.isNotEmpty) ...[
                const ListSectionGap(),
                ListHeader(title: strings.currentPlanSection),
                Column(
                  spacing: 12,
                  children: [
                    for (final plan in freePlans)
                      _PlanCard(
                        plan: plan,
                        isCurrent: currentCode == plan.code,
                        busy: false,
                        onSelect: null,
                      ),
                  ],
                ),
              ],
            ],
          );
        },
      ),
    );
  }
}

class _PlanCard extends StatelessWidget {
  final BillingPlan plan;
  final bool isCurrent;
  final bool busy;
  final VoidCallback? onSelect;

  const _PlanCard({
    required this.plan,
    required this.isCurrent,
    required this.busy,
    required this.onSelect,
  });

  @override
  Widget build(BuildContext context) {
    final strings = AccountStrings.of(context);
    final colorScheme = context.colorScheme;
    final isPro = plan.tier == AccountTier.pro;
    final meta = [
      strings.formatDuration(plan.durationDays),
      strings.formatPlanTraffic(plan),
      '${strings.devicesLabel}: ${strings.formatDeviceLimit(plan.deviceLimit)}',
    ].join(' · ');

    return CommonCard(
      radius: AppCorner.xl,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 10,
          children: [
            Row(
              spacing: 8,
              children: [
                TonalChip(
                  label: isPro ? strings.proBadge : strings.freeBadge,
                  color: isPro
                      ? colorScheme.primaryContainer
                      : colorScheme.surfaceContainerHighest,
                  foregroundColor: isPro
                      ? colorScheme.onPrimaryContainer
                      : colorScheme.onSurfaceVariant,
                ),
                Expanded(
                  child: Text(
                    plan.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTextStyle.headline.of(context, emphasized: true),
                  ),
                ),
                Text(
                  strings.formatMoney(plan.price, plan.currency),
                  style: AppTextStyle.title3.of(context, emphasized: true),
                ),
              ],
            ),
            Text(
              meta,
              style: AppTextStyle.subheadline
                  .of(context)
                  .copyWith(color: colorScheme.onSurfaceVariant),
            ),
            if (plan.features.isNotEmpty)
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: 4,
                children: [
                  for (final feature in plan.features)
                    Row(
                      spacing: 6,
                      children: [
                        GlyphIcon(
                          AppGlyphs.checkCircle,
                          size: 16,
                          color: isPro
                              ? colorScheme.primary
                              : colorScheme.onSurfaceVariant,
                        ),
                        Expanded(
                          child: Text(
                            feature,
                            style: AppTextStyle.footnote.of(context),
                          ),
                        ),
                      ],
                    ),
                ],
              ),
            if (onSelect != null)
              Align(
                alignment: Alignment.centerRight,
                child: FilledButton.icon(
                  onPressed: busy ? null : onSelect,
                  icon: const GlyphIcon(AppGlyphs.sparkle, fill: 1, size: 18),
                  label: Text(
                    isCurrent ? strings.extendPro : strings.choosePlan,
                  ),
                ),
              )
            else if (isCurrent)
              Align(
                alignment: Alignment.centerRight,
                child: TonalChip(
                  label: strings.current,
                  color: colorScheme.secondaryContainer,
                  foregroundColor: colorScheme.onSecondaryContainer,
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _PaymentPendingDialog extends ConsumerStatefulWidget {
  final BillingPaymentSession session;

  const _PaymentPendingDialog({required this.session});

  @override
  ConsumerState<_PaymentPendingDialog> createState() =>
      _PaymentPendingDialogState();
}

class _PaymentPendingDialogState extends ConsumerState<_PaymentPendingDialog> {
  Timer? _pollTimer;
  String? _statusError;
  bool _checking = false;
  int _attempts = 0;

  static const _maxAttempts = 150;

  @override
  void initState() {
    super.initState();
    final url = widget.session.confirmationUrl;
    if (url != null && url.isNotEmpty) {
      unawaited(_openExternal(url));
    }
    _pollTimer = Timer.periodic(
      const Duration(seconds: 4),
      (_) => unawaited(_checkOnce()),
    );
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    super.dispose();
  }

  Future<void> _openExternal(String url) async {
    final uri = Uri.tryParse(url);
    if (uri != null) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    }
  }

  Future<void> _checkOnce() async {
    if (_checking || !mounted) return;
    final strings = AccountStrings.of(context);
    if (_attempts >= _maxAttempts) {
      _pollTimer?.cancel();
      setState(() => _statusError = strings.paymentTimeout);
      return;
    }
    _attempts++;
    _checking = true;
    try {
      final status = await ref
          .read(accountProvider.notifier)
          .getPaymentStatus(widget.session.paymentId);
      if (!mounted) return;
      if (status.status == 'SUCCEEDED') {
        _pollTimer?.cancel();
        await ref.read(accountProvider.notifier).refreshMe(silent: true);
        if (!mounted) return;
        Navigator.of(context).pop(true);
      } else if (status.status == 'CANCELED') {
        _pollTimer?.cancel();
        setState(() => _statusError = strings.paymentCanceled);
      }
    } catch (_) {
      // Transient polling errors are ignored until next tick.
    } finally {
      _checking = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = AccountStrings.of(context);
    final url = widget.session.confirmationUrl;
    final instructions = widget.session.instructions;
    return CommonDialog(
      title: strings.paymentPendingTitle,
      actions: [
        if (url != null && url.isNotEmpty)
          TextButton(
            onPressed: () => unawaited(_openExternal(url)),
            child: Text(strings.openPaymentPage),
          ),
        TextButton(
          onPressed: () => Navigator.of(context).pop(false),
          child: Text(strings.closeLabel),
        ),
      ],
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 12,
        children: [
          if (_statusError == null)
            const Row(
              spacing: 10,
              children: [CommonCircleLoading(size: 18)],
            ),
          if (instructions != null && instructions.isNotEmpty)
            SelectableText(instructions)
          else if (url != null && url.isNotEmpty)
            Text(strings.paymentBrowserHint),
          Row(
            spacing: 8,
            children: [
              Expanded(
                child: SelectableText(
                  '${strings.paymentOrderLabel}: ${widget.session.paymentId}',
                  style: AppTextStyle.caption1.of(context),
                ),
              ),
              IconButton(
                tooltip: context.appLocalizations.copy,
                icon: const GlyphIcon(AppGlyphs.copy, size: 18),
                onPressed: () async {
                  await Clipboard.setData(
                    ClipboardData(text: widget.session.paymentId),
                  );
                  if (!context.mounted) return;
                  context.showNotifier(context.appLocalizations.copySuccess);
                },
              ),
            ],
          ),
          if (_statusError != null)
            Text(
              _statusError!,
              style: AppTextStyle.footnote
                  .of(context)
                  .copyWith(color: context.colorScheme.error),
            ),
        ],
      ),
    );
  }
}
