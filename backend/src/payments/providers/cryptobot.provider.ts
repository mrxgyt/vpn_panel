import { Inject, Injectable, InternalServerErrorException, UnauthorizedException } from '@nestjs/common';
import axios from 'axios';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';

import { ENV, Env } from '../../config/env';
import {
    CreateProviderPaymentInput,
    CreateProviderPaymentResult,
    PaymentProviderAdapter,
    WebhookVerificationResult,
} from '../payment-provider.interface';

interface CryptoBotCreateInvoiceResponse {
    ok: boolean;
    result?: {
        invoice_id: number;
        pay_url?: string;
        bot_invoice_url?: string;
    };
}

/**
 * Шаблон интеграции Crypto Pay (@CryptoBot).
 * Задайте CRYPTOBOT_API_TOKEN в .env и настройте webhook на <PUBLIC_URL>/api/v1/payments/webhook/cryptobot.
 */
@Injectable()
export class CryptoBotPaymentProvider implements PaymentProviderAdapter {
    readonly code = 'cryptobot';
    readonly name = 'Криптовалюта (CryptoBot)';

    constructor(@Inject(ENV) private readonly env: Env) {}

    private token(): string {
        if (!this.env.CRYPTOBOT_API_TOKEN) {
            throw new InternalServerErrorException('CRYPTOBOT_API_TOKEN is not configured');
        }
        return this.env.CRYPTOBOT_API_TOKEN;
    }

    async createPayment(input: CreateProviderPaymentInput): Promise<CreateProviderPaymentResult> {
        const base = this.env.CRYPTOBOT_API_URL.replace(/\/+$/, '');
        const res = await axios.post<CryptoBotCreateInvoiceResponse>(
            `${base}/createInvoice`,
            {
                currency_type: 'fiat',
                fiat: input.currency,
                amount: (input.amount / 100).toFixed(2),
                description: input.description,
                payload: input.paymentId,
                paid_btn_name: 'callback',
                paid_btn_url: input.returnUrl,
            },
            {
                timeout: 15_000,
                headers: {
                    'Crypto-Pay-API-Token': this.token(),
                    'Content-Type': 'application/json',
                },
            },
        );

        if (!res.data.ok || !res.data.result) {
            throw new InternalServerErrorException('CryptoBot invoice creation failed');
        }

        return {
            externalId: String(res.data.result.invoice_id),
            confirmationUrl: res.data.result.bot_invoice_url ?? res.data.result.pay_url ?? null,
            instructions: null,
        };
    }

    async parseWebhook(
        rawBody: Buffer,
        headers: IncomingHttpHeaders,
        parsedBody: unknown,
    ): Promise<WebhookVerificationResult | null> {
        const sigHeader = headers['crypto-pay-api-signature'];
        const signature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
        if (!signature) {
            throw new UnauthorizedException('Missing crypto-pay-api-signature');
        }

        const secret = createHash('sha256').update(this.token()).digest();
        const expected = createHmac('sha256', secret).update(rawBody).digest('hex');

        const expectedBuf = Buffer.from(expected, 'utf8');
        const actualBuf = Buffer.from(signature.toLowerCase(), 'utf8');
        if (expectedBuf.length !== actualBuf.length || !timingSafeEqual(expectedBuf, actualBuf)) {
            throw new UnauthorizedException('Invalid CryptoBot webhook signature');
        }

        const body = parsedBody as {
            update_type?: string;
            payload?: { invoice_id?: number; status?: string; payload?: string };
        } | null;

        if (body?.update_type !== 'invoice_paid' || !body.payload?.payload) {
            return null;
        }

        return {
            paymentId: body.payload.payload,
            status: body.payload.status === 'paid' ? 'SUCCEEDED' : 'PENDING',
            externalId: body.payload.invoice_id != null ? String(body.payload.invoice_id) : undefined,
        };
    }
}
