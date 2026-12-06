import type { IncomingHttpHeaders } from 'node:http';

export interface CreateProviderPaymentInput {
    paymentId: string;
    amount: number;
    currency: string;
    description: string;
    accountEmail: string;
    returnUrl: string;
}

export interface CreateProviderPaymentResult {
    externalId: string;
    confirmationUrl: string | null;
    instructions: string | null;
    meta?: Record<string, unknown>;
}

export interface WebhookVerificationResult {
    paymentId: string;
    status: 'SUCCEEDED' | 'CANCELED' | 'PENDING';
    externalId?: string;
}

export interface PaymentProviderAdapter {
    readonly code: string;
    readonly name: string;
    createPayment(input: CreateProviderPaymentInput): Promise<CreateProviderPaymentResult>;
    parseWebhook(
        rawBody: Buffer,
        headers: IncomingHttpHeaders,
        parsedBody: unknown,
    ): Promise<WebhookVerificationResult | null>;
}
