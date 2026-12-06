import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PaymentStatus, Tier } from '@prisma/client';
import type { IncomingHttpHeaders } from 'node:http';

import { ENV, Env } from '../config/env';
import { PlansService } from '../plans/plans.service';
import { PrismaService } from '../prisma/prisma.service';
import { SubscriptionService } from '../subscription/subscription.service';
import { PaymentProviderAdapter } from './payment-provider.interface';
import { CryptoBotPaymentProvider } from './providers/cryptobot.provider';
import { ManualPaymentProvider } from './providers/manual.provider';
import { YooKassaPaymentProvider } from './providers/yookassa.provider';

@Injectable()
export class PaymentsService {
    private readonly adapters = new Map<string, PaymentProviderAdapter>();
    private readonly enabledCodes: string[];

    constructor(
        private readonly prisma: PrismaService,
        private readonly plans: PlansService,
        private readonly subscription: SubscriptionService,
        @Inject(ENV) private readonly env: Env,
        manual: ManualPaymentProvider,
        yookassa: YooKassaPaymentProvider,
        cryptobot: CryptoBotPaymentProvider,
    ) {
        const all: PaymentProviderAdapter[] = [manual, yookassa, cryptobot];
        for (const adapter of all) {
            this.adapters.set(adapter.code, adapter);
        }

        const configured = env.PAYMENT_PROVIDERS.split(',')
            .map((s) => s.trim().toLowerCase())
            .filter((s) => s.length > 0 && this.adapters.has(s));

        this.enabledCodes = configured.length > 0 ? configured : ['manual'];
    }

    listProviders(): Array<{ code: string; name: string }> {
        return this.enabledCodes
            .map((code) => this.adapters.get(code))
            .filter((a): a is PaymentProviderAdapter => Boolean(a))
            .map((a) => ({ code: a.code, name: a.name }));
    }

    private getEnabledAdapter(requested?: string): PaymentProviderAdapter {
        const code = (requested ?? this.env.PAYMENT_DEFAULT_PROVIDER).trim().toLowerCase();
        if (!this.enabledCodes.includes(code)) {
            throw new BadRequestException(`Payment provider '${code}' is not enabled`);
        }
        const adapter = this.adapters.get(code);
        if (!adapter) {
            throw new BadRequestException(`Unknown payment provider '${code}'`);
        }
        return adapter;
    }

    async createPayment(accountId: string, accountEmail: string, planCode: string, providerCode?: string) {
        const plan = await this.plans.getRequiredPlan(planCode);
        if (!plan.isActive || plan.tier !== Tier.PRO || plan.price <= 0) {
            throw new BadRequestException(`Plan '${planCode}' is not available for purchase`);
        }

        const adapter = this.getEnabledAdapter(providerCode);
        const payment = await this.prisma.payment.create({
            data: {
                accountId,
                planCode: plan.code,
                provider: adapter.code,
                amount: plan.price,
                currency: plan.currency,
                status: PaymentStatus.PENDING,
            },
        });

        const returnUrl =
            this.env.PAYMENT_RETURN_URL ?? `${this.env.PUBLIC_URL.replace(/\/+$/, '')}/api/v1/health`;

        try {
            const result = await adapter.createPayment({
                paymentId: payment.id,
                amount: payment.amount,
                currency: payment.currency,
                description: `${plan.name} (${accountEmail})`,
                accountEmail,
                returnUrl,
            });

            await this.prisma.payment.update({
                where: { id: payment.id },
                data: {
                    externalId: result.externalId,
                    confirmationUrl: result.confirmationUrl,
                    meta: result.instructions ? { instructions: result.instructions } : undefined,
                },
            });

            return {
                paymentId: payment.id,
                status: PaymentStatus.PENDING,
                confirmationUrl: result.confirmationUrl,
                instructions: result.instructions,
            };
        } catch (err) {
            await this.prisma.payment.update({
                where: { id: payment.id },
                data: { status: PaymentStatus.CANCELED },
            });
            throw err;
        }
    }

    async getPaymentStatus(accountId: string, paymentId: string) {
        const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
        if (!payment || payment.accountId !== accountId) {
            throw new NotFoundException('Payment not found');
        }
        return {
            paymentId: payment.id,
            status: payment.status,
            planCode: payment.planCode,
        };
    }

    async handleWebhook(
        providerCode: string,
        rawBody: Buffer,
        headers: IncomingHttpHeaders,
        parsedBody: unknown,
    ): Promise<{ ok: boolean }> {
        const code = providerCode.trim().toLowerCase();
        const adapter = this.adapters.get(code);
        if (!adapter || !this.enabledCodes.includes(code)) {
            throw new NotFoundException(`Unknown or disabled payment provider '${providerCode}'`);
        }

        const verified = await adapter.parseWebhook(rawBody, headers, parsedBody);
        if (!verified) {
            return { ok: true };
        }

        if (verified.status === 'SUCCEEDED') {
            await this.fulfillPaymentIdempotent(verified.paymentId);
        } else if (verified.status === 'CANCELED') {
            await this.prisma.payment.updateMany({
                where: { id: verified.paymentId, status: PaymentStatus.PENDING },
                data: { status: PaymentStatus.CANCELED },
            });
        }
        return { ok: true };
    }

    async fulfillPaymentIdempotent(paymentId: string): Promise<{ paymentId: string; status: PaymentStatus }> {
        const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
        if (!payment) {
            throw new NotFoundException(`Payment '${paymentId}' not found`);
        }
        if (payment.status === PaymentStatus.SUCCEEDED) {
            return { paymentId: payment.id, status: PaymentStatus.SUCCEEDED };
        }
        if (payment.status !== PaymentStatus.PENDING) {
            throw new BadRequestException(`Payment '${paymentId}' has status ${payment.status}`);
        }

        const transition = await this.prisma.payment.updateMany({
            where: { id: payment.id, status: PaymentStatus.PENDING },
            data: { status: PaymentStatus.SUCCEEDED, paidAt: new Date() },
        });

        if (transition.count === 1) {
            try {
                await this.subscription.activateOrExtendPro(payment.accountId, payment.planCode);
            } catch (err) {
                // Откатываем статус в PENDING, чтобы вебхук или админ мог повторить активацию после восстановления панели.
                await this.prisma.payment.updateMany({
                    where: { id: payment.id, status: PaymentStatus.SUCCEEDED },
                    data: { status: PaymentStatus.PENDING, paidAt: null },
                });
                throw err;
            }
        }

        return { paymentId: payment.id, status: PaymentStatus.SUCCEEDED };
    }
}
