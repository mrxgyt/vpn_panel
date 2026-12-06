import 'dart:async';

import 'package:fl_clash/common/common.dart';
import 'package:fl_clash/providers/providers.dart';
import 'package:fl_clash/ui/icons/icons.dart';
import 'package:fl_clash/ui/ui.dart';
import 'package:fl_clash/widgets/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'account_models.dart';
import 'account_strings.dart';
import 'auth_sheet.dart';
import 'plans_sheet.dart';

Future<void> showAccountSheet(BuildContext context) {
  if (isSheetPage(context)) {
    return Navigator.of(
      context,
    ).push(PagedSheetRoute(builder: (_) => const _AccountSheet()));
  }
  return showSheet<void>(
    context: context,
    builder: (_) => const _AccountSheet(),
  );
}

class _AccountSheet extends ConsumerWidget {
  const _AccountSheet();

  Future<void> _confirmLogout(BuildContext context, WidgetRef ref) async {
    final strings = AccountStrings.of(context);
    final confirmed = await dialogs.showMessage(
      context: context,
      title: strings.signOut,
      message: TextSpan(text: strings.signOutConfirm),
      destructive: true,
    );
    if (confirmed == true) {
      await ref.read(accountProvider.notifier).logout();
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final strings = AccountStrings.of(context);
    final state = ref.watch(accountProvider);
    final sub = state.subscription;
    final isPro = state.isPro;

    return CommonScaffold(
      title: strings.accountTitle,
      actions: [
        AppBarActionButton(
          data: IconButtonData(
            glyph: AppGlyphs.refresh,
            tooltip: strings.refreshTooltip,
            isLoading: state.syncing,
            onPressed: () => unawaited(
              ref.read(accountProvider.notifier).refreshMe(silent: false),
            ),
          ),
        ),
      ],
      body: Builder(
        builder: (context) {
          return ListView(
            padding: const EdgeInsets.symmetric(horizontal: 16).copyWith(
              top: context.sectionsTopPadding,
              bottom: 20 + context.bottomInset,
            ),
            children: [
              generateSection(
                title: strings.currentPlanSection,
                items: [
                  DetailRow(
                    title: strings.currentPlanSection,
                    value: Text(
                      sub?.planName ?? strings.connectingPlan,
                    ),
                  ),
                  if (sub != null) ...[
                    DetailRow(
                      title: strings.currentStatus,
                      value: Text(sub.status),
                    ),
                    DetailRow(
                      title: strings.trafficLabel,
                      value: Text(strings.formatTrafficUsage(sub)),
                    ),
                    DetailRow(
                      title: strings.devicesLabel,
                      value: Text(strings.formatDeviceLimit(sub.deviceLimit)),
                    ),
                    DetailRow(
                      title: strings.expiresLabel,
                      value: Text(strings.formatDate(sub.expiresAt)),
                    ),
                  ],
                ],
              ),
              const ListSectionGap(),
              generateSection(
                title: strings.accountEmailLabel,
                items: [
                  if (sub?.account case final account?) ...[
                    DetailRow.text(
                      title: strings.accountEmailLabel,
                      value: account.email,
                    ),
                    ListItem(
                      leading: const GlyphIcon(AppGlyphs.sparkle),
                      title: Text(isPro ? strings.extendPro : strings.getPro),
                      trailing: const GlyphIcon(
                        AppGlyphs.chevronForward,
                        size: 18,
                      ),
                      onTap: () => unawaited(showPlansSheet(context)),
                    ),
                    ListItem(
                      leading: GlyphIcon(
                        AppGlyphs.lock,
                        color: context.colorScheme.error,
                      ),
                      title: Text(
                        strings.signOut,
                        style: TextStyle(color: context.colorScheme.error),
                      ),
                      onTap: () => unawaited(_confirmLogout(context, ref)),
                    ),
                  ] else ...[
                    ListItem(
                      leading: const GlyphIcon(AppGlyphs.account),
                      title: Text(strings.signIn),
                      subtitle: Text(strings.notLoggedInHint),
                      trailing: const GlyphIcon(
                        AppGlyphs.chevronForward,
                        size: 18,
                      ),
                      onTap: () => unawaited(showAuthSheet(context)),
                    ),
                    ListItem(
                      leading: const GlyphIcon(AppGlyphs.sparkle),
                      title: Text(strings.getPro),
                      trailing: const GlyphIcon(
                        AppGlyphs.chevronForward,
                        size: 18,
                      ),
                      onTap: () => unawaited(showPlansSheet(context)),
                    ),
                  ],
                ],
              ),
            ],
          );
        },
      ),
    );
  }
}
