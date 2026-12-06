import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';

import { ENV, Env } from '../../config/env';
import {
    CreateProviderPaymentInput,
    CreateProviderPaymentResult,
    PaymentProviderAdapter,
    WebhookVerificationResult,
} from '../payment-provider.interface';

@Injectable()
export class ManualPaymentProvider implements PaymentProviderAdapter {
    readonly code = 'manual';
    readonly name = 'Оплата через поддержку';

    constructor(@Inject(ENV) private readonly env: Env) {}

    async createPayment(input: CreateProviderPaymentInput): Promise<CreateProviderPaymentResult> {
        const instructions = this.env.PAYMENT_MANUAL_INSTRUCTIONS.replace('{paymentId}', input.paymentId);
        return {
            externalId: input.paymentId,
            confirmationUrl: null,
            instructions,
        };
    }

    async parseWebhook(
        _rawBody: Buffer,
        _headers: IncomingHttpHeaders,
        _parsedBody: unknown,
    ): Promise<WebhookVerificationResult | null> {
        throw new BadRequestException('Manual provider does not accept webhooks; confirm via admin API');
    }
}
