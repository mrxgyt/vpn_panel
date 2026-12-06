import 'package:fl_clash/common/common.dart';
import 'package:fl_clash/features/form/form_page.dart';
import 'package:fl_clash/features/form/form_row.dart';
import 'package:fl_clash/providers/providers.dart';
import 'package:fl_clash/ui/ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'account_models.dart';
import 'account_strings.dart';

enum _AuthMode { login, register }

Future<bool> showAuthSheet(
  BuildContext context, {
  bool startWithRegister = false,
}) async {
  final res = await showFormSheet<bool>(
    context: context,
    builder: (_) => _AuthFormSheet(startWithRegister: startWithRegister),
  );
  return res ?? false;
}

class _AuthFormSheet extends ConsumerStatefulWidget {
  final bool startWithRegister;

  const _AuthFormSheet({this.startWithRegister = false});

  @override
  ConsumerState<_AuthFormSheet> createState() => _AuthFormSheetState();
}

class _AuthFormSheetState extends ConsumerState<_AuthFormSheet> {
  static final _emailPattern = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$');

  late _AuthMode _mode = widget.startWithRegister
      ? _AuthMode.register
      : _AuthMode.login;
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  final _passwordFocusNode = FocusNode();

  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    _passwordFocusNode.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final strings = AccountStrings.of(context);
    final email = _emailController.text.trim();
    final password = _passwordController.text;

    if (!_emailPattern.hasMatch(email)) {
      setState(() => _error = strings.invalidEmailError);
      return;
    }
    if (password.length < 8) {
      setState(() => _error = strings.shortPasswordError);
      return;
    }

    setState(() {
      _submitting = true;
      _error = null;
    });

    try {
      final controller = ref.read(accountProvider.notifier);
      if (_mode == _AuthMode.register) {
        await controller.register(email: email, password: password);
      } else {
        await controller.login(email: email, password: password);
      }
      if (!mounted) return;
      context.showNotifier(
        _mode == _AuthMode.register
            ? strings.registeredSuccess
            : strings.loggedInSuccess,
      );
      Navigator.of(context).pop(true);
    } on BillingApiException catch (error) {
      if (!mounted) return;
      setState(() => _error = error.message);
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString());
    } finally {
      if (mounted) {
        setState(() => _submitting = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = AccountStrings.of(context);
    return FormPage(
      title: _mode == _AuthMode.register
          ? strings.authTitleRegister
          : strings.authTitleLogin,
      onSave: _submit,
      saveLabel: _mode == _AuthMode.register
          ? strings.authRegisterTab
          : strings.authLoginTab,
      error: _error,
      saving: _submitting,
      children: [
        SegmentedControl<_AuthMode>(
          segments: [
            (_AuthMode.login, strings.authLoginTab),
            (_AuthMode.register, strings.authRegisterTab),
          ],
          value: _mode,
          onChanged: (next) {
            if (_submitting) return;
            setState(() {
              _mode = next;
              _error = null;
            });
          },
        ),
        const ListSectionGap(),
        generateSection(
          items: [
            FormRow(
              title: strings.emailLabel,
              trailing: FormRowTextField(
                controller: _emailController,
                hintText: strings.emailHint,
                keyboardType: TextInputType.emailAddress,
                textInputAction: TextInputAction.next,
                autocorrect: false,
                autofocus: true,
                onFieldSubmitted: (_) => _passwordFocusNode.requestFocus(),
              ),
            ),
            FormRow(
              title: strings.passwordLabel,
              trailing: FormRowSecretTextField(
                controller: _passwordController,
                focusNode: _passwordFocusNode,
                hintText: strings.passwordHint,
                textInputAction: TextInputAction.done,
                onFieldSubmitted: (_) => _submit(),
              ),
            ),
          ],
          footer: strings.authFooter,
        ),
      ],
    );
  }
}
