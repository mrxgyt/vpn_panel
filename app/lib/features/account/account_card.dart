import 'dart:async';

import 'package:fl_clash/providers/providers.dart';
import 'package:fl_clash/ui/icons/icons.dart';
import 'package:fl_clash/ui/ui.dart';
import 'package:fl_clash/views/dashboard/layout.dart';
import 'package:fl_clash/views/dashboard/widgets/card.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'account_models.dart';
import 'account_sheet.dart';
import 'account_strings.dart';
import 'auth_sheet.dart';
import 'plans_sheet.dart';

class AccountDashboardCard extends ConsumerWidget {
  const AccountDashboardCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final strings = AccountStrings.of(context);
    final state = ref.watch(accountProvider);
    final sub = state.subscription;
    final isPro = state.isPro;
    final colorScheme = context.colorScheme;
    final density = DashboardDensityScope.of(context);
    final compact = density.isCompact;

    final badge = TonalChip(
      label: isPro ? strings.proBadge : strings.freeBadge,
      color: isPro
          ? colorScheme.primaryContainer
          : colorScheme.surfaceContainerHighest,
      foregroundColor: isPro
          ? colorScheme.onPrimaryContainer
          : colorScheme.onSurfaceVariant,
    );

    final subtitleText = switch (sub) {
      null => state.syncing ? strings.connectingPlan : strings.offlineHint,
      BillingSubscription(:final account) when account != null =>
        '${sub.planName} · ${account.email}',
      _ => sub.planName,
    };

    final details = sub == null
        ? null
        : isPro
        ? '${strings.formatTrafficUsage(sub)} · ${strings.expiresLabel}: ${strings.formatDate(sub.expiresAt)}'
        : strings.formatTrafficUsage(sub);

    return DashboardCard(
      semanticLabel: strings.cardTitle,
      onTap: () => unawaited(showAccountSheet(context)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        spacing: compact ? 8 : 10,
        children: [
          DashboardCardHeader(
            glyph: isPro ? AppGlyphs.sparkle : AppGlyphs.account,
            title: strings.cardTitle,
            leading: [badge],
            trailing: [
              if (state.syncing)
                const SizedBox(
                  width: 18,
                  height: 18,
                  child: CommonCircleLoading(size: 16),
                )
              else
                IconButton(
                  tooltip: strings.refreshTooltip,
                  onPressed: () => unawaited(
                    ref.read(accountProvider.notifier).refreshMe(silent: false),
                  ),
                  icon: const GlyphIcon(AppGlyphs.refresh, size: 18),
                ),
            ],
            chevron: true,
          ),
          Text(
            subtitleText,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppTextStyle.headline.of(context, emphasized: true),
          ),
          if (details != null)
            Text(
              details,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppTextStyle.subheadline
                  .of(context)
                  .copyWith(color: colorScheme.onSurfaceVariant),
            ),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              FilledButton.tonalIcon(
                onPressed: () => unawaited(showPlansSheet(context)),
                icon: const GlyphIcon(AppGlyphs.sparkle, fill: 1, size: 18),
                label: Text(isPro ? strings.extendPro : strings.getPro),
              ),
              if (!state.isLoggedIn)
                TextButton(
                  onPressed: () => unawaited(showAuthSheet(context)),
                  child: Text(strings.signIn),
                )
              else
                TextButton(
                  onPressed: () => unawaited(showAccountSheet(context)),
                  child: Text(strings.accountDetails),
                ),
            ],
          ),
        ],
      ),
    );
  }
}
