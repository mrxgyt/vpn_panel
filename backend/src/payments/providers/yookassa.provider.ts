import { Inject, Injectable, InternalServerErrorException, UnauthorizedException } from '@nestjs/common';
import axios from 'axios';
import type { IncomingHttpHeaders } from 'node:http';

import { ENV, Env } from '../../config/env';
import {
    CreateProviderPaymentInput,
    CreateProviderPaymentResult,
    PaymentProviderAdapter,
    WebhookVerificationResult,
} from '../payment-provider.interface';

interface YooKassaPaymentResponse {
    id: string;
    status: 'pending' | 'waiting_for_capture' | 'succeeded' | 'canceled';
    confirmation?: {
        type: string;
        confirmation_url?: string;
    };
    metadata?: {
        paymentId?: string;
    };
}

/**
 * Шаблон интеграции ЮKassa API v3.
 * Для работы задайте YOOKASSA_SHOP_ID и YOOKASSA_SECRET_KEY в .env
 * и настройте webhook на <PUBLIC_URL>/api/v1/payments/webhook/yookassa.
 */
@Injectable()
export class YooKassaPaymentProvider implements PaymentProviderAdapter {
    readonly code = 'yookassa';
    readonly name = 'Банковская карта / СБП (ЮKassa)';

    constructor(@Inject(ENV) private readonly env: Env) {}

    private authHeader(): string {
        if (!this.env.YOOKASSA_SHOP_ID || !this.env.YOOKASSA_SECRET_KEY) {
            throw new InternalServerErrorException('YOOKASSA_SHOP_ID and YOOKASSA_SECRET_KEY are not configured');
        }
        const token = Buffer.from(`${this.env.YOOKASSA_SHOP_ID}:${this.env.YOOKASSA_SECRET_KEY}`).toString('base64');
        return `Basic ${token}`;
    }

    async createPayment(input: CreateProviderPaymentInput): Promise<CreateProviderPaymentResult> {
        const res = await axios.post<YooKassaPaymentResponse>(
            'https://api.yookassa.ru/v3/payments',
            {
                amount: {
                    value: (input.amount / 100).toFixed(2),
                    currency: input.currency,
                },
                capture: true,
                confirmation: {
                    type: 'redirect',
                    return_url: input.returnUrl,
                },
                description: input.description,
                metadata: {
                    paymentId: input.paymentId,
                    email: input.accountEmail,
                },
            },
            {
                timeout: 15_000,
                headers: {
                    Authorization: this.authHeader(),
                    'Idempotence-Key': input.paymentId,
                    'Content-Type': 'application/json',
                },
            },
        );

        return {
            externalId: res.data.id,
            confirmationUrl: res.data.confirmation?.confirmation_url ?? null,
            instructions: null,
        };
    }

    async parseWebhook(
        _rawBody: Buffer,
        _headers: IncomingHttpHeaders,
        parsedBody: unknown,
    ): Promise<WebhookVerificationResult | null> {
        const body = parsedBody as { object?: { id?: string; metadata?: { paymentId?: string } } } | null;
        const externalId = body?.object?.id;
        if (!externalId) {
            return null;
        }

        // Проверяем подлинность статуса напрямую через API ЮKassa, чтобы не доверять поддельным POST-запросам.
        const res = await axios.get<YooKassaPaymentResponse>(
            `https://api.yookassa.ru/v3/payments/${encodeURIComponent(externalId)}`,
            {
                timeout: 15_000,
                headers: { Authorization: this.authHeader() },
            },
        );

        const paymentId = res.data.metadata?.paymentId ?? body?.object?.metadata?.paymentId;
        if (!paymentId) {
            throw new UnauthorizedException('Missing paymentId metadata in YooKassa payment');
        }

        const status =
            res.data.status === 'succeeded'
                ? 'SUCCEEDED'
                : res.data.status === 'canceled'
                  ? 'CANCELED'
                  : 'PENDING';

        return { paymentId, status, externalId: res.data.id };
    }
}
