import { Body, Controller, Get, HttpCode, Param, Post, RawBodyRequest, Req, UseGuards } from '@nestjs/common';
import { IsOptional, IsString } from 'class-validator';
import type { Request } from 'express';

import { AccountAuthGuard, AuthenticatedRequest } from '../auth/guards';
import { PaymentsService } from './payments.service';

export class CreatePaymentDto {
    @IsString()
    planCode: string;

    @IsOptional()
    @IsString()
    provider?: string;
}

@Controller('payments')
export class PaymentsController {
    constructor(private readonly payments: PaymentsService) {}

    @Get('providers')
    listProviders() {
        return { providers: this.payments.listProviders() };
    }

    @Post()
    @UseGuards(AccountAuthGuard)
    async createPayment(@Req() req: AuthenticatedRequest, @Body() dto: CreatePaymentDto) {
        const caller = req.caller!;
        if (caller.kind !== 'account') {
            throw new Error('Unexpected caller kind');
        }
        return this.payments.createPayment(caller.id, caller.email, dto.planCode, dto.provider);
    }

    @Get(':id')
    @UseGuards(AccountAuthGuard)
    async getPayment(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
        return this.payments.getPaymentStatus(req.caller!.id, id);
    }

    @Post('webhook/:provider')
    @HttpCode(200)
    async webhook(@Param('provider') provider: string, @Req() req: RawBodyRequest<Request>) {
        const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
        return this.payments.handleWebhook(provider, rawBody, req.headers, req.body);
    }
}
