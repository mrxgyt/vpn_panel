import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Tier } from '@prisma/client';
import {
    IsArray,
    IsBoolean,
    IsEnum,
    IsInt,
    IsOptional,
    IsString,
    IsUUID,
    Min,
    MinLength,
} from 'class-validator';

import { AdminGuard } from '../auth/guards';
import { PaymentsService } from '../payments/payments.service';
import { PlansService } from '../plans/plans.service';
import { PrismaService } from '../prisma/prisma.service';
import { SubscriptionService } from '../subscription/subscription.service';

export class AdminUpsertPlanDto {
    @IsString()
    @MinLength(1)
    name: string;

    @IsEnum(Tier)
    tier: Tier;

    @IsInt()
    @Min(0)
    price: number;

    @IsString()
    @MinLength(1)
    currency: string;

    @IsInt()
    @Min(0)
    durationDays: number;

    @IsInt()
    @Min(0)
    trafficLimitGb: number;

    @IsString()
    trafficResetStrategy: string;

    @IsInt()
    @Min(0)
    deviceLimit: number;

    @IsOptional()
    @IsArray()
    @IsUUID('4', { each: true })
    internalSquadUuids?: string[];

    @IsOptional()
    @IsUUID('4')
    externalSquadUuid?: string | null;

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    features?: string[];

    @IsOptional()
    @IsBoolean()
    isActive?: boolean;

    @IsOptional()
    @IsInt()
    sortOrder?: number;
}

export class AdminGrantProDto {
    @IsString()
    planCode: string;

    @IsOptional()
    @IsInt()
    @Min(1)
    days?: number;
}

@Controller('admin')
@UseGuards(AdminGuard)
export class AdminController {
    constructor(
        private readonly prisma: PrismaService,
        private readonly plans: PlansService,
        private readonly subscription: SubscriptionService,
        private readonly payments: PaymentsService,
    ) {}

    @Get('plans')
    async listPlans() {
        return { plans: await this.plans.listAllPlans() };
    }

    @Put('plans/:code')
    async upsertPlan(@Param('code') code: string, @Body() dto: AdminUpsertPlanDto) {
        return this.plans.upsertPlan(code, dto);
    }

    @Get('accounts')
    async listAccounts(@Query('email') email?: string) {
        const accounts = await this.prisma.account.findMany({
            where: email ? { email: { contains: email.trim(), mode: 'insensitive' } } : undefined,
            orderBy: { createdAt: 'desc' },
            take: 50,
            select: {
                id: true,
                email: true,
                planCode: true,
                proExpiresAt: true,
                remnawaveUserId: true,
                subscriptionUrl: true,
                createdAt: true,
                _count: { select: { devices: true } },
                payments: {
                    orderBy: { createdAt: 'desc' },
                    take: 5,
                    select: {
                        id: true,
                        planCode: true,
                        provider: true,
                        amount: true,
                        currency: true,
                        status: true,
                        createdAt: true,
                        paidAt: true,
                    },
                },
            },
        });
        return { accounts };
    }

    @Post('accounts/:id/grant')
    @HttpCode(200)
    async grantPro(@Param('id') id: string, @Body() dto: AdminGrantProDto) {
        return this.subscription.activateOrExtendPro(id, dto.planCode, dto.days);
    }

    @Post('payments/:id/confirm')
    @HttpCode(200)
    async confirmPayment(@Param('id') id: string) {
        return this.payments.fulfillPaymentIdempotent(id);
    }
}
