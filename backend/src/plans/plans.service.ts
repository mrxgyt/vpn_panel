import { Inject, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { Plan, Tier } from '@prisma/client';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

import { ENV, Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { RemnawaveUserParams } from '../remnawave/remnawave.service';

const PlanSeedSchema = z.object({
    code: z.string().min(1),
    name: z.string().min(1),
    tier: z.enum(['FREE', 'PRO']),
    price: z.number().int().min(0).default(0),
    currency: z.string().min(1).default('RUB'),
    durationDays: z.number().int().min(0).default(0),
    trafficLimitGb: z.number().int().min(0).default(0),
    trafficResetStrategy: z.enum(['NO_RESET', 'DAY', 'WEEK', 'MONTH', 'MONTH_ROLLING']).default('NO_RESET'),
    deviceLimit: z.number().int().min(0).default(0),
    internalSquadUuids: z.array(z.string().uuid()).default([]),
    externalSquadUuid: z.string().uuid().nullable().optional(),
    features: z.array(z.string()).default([]),
    isActive: z.boolean().default(true),
    sortOrder: z.number().int().default(0),
});

const PlansFileSchema = z.object({
    plans: z.array(PlanSeedSchema),
});

export interface PublicPlanDto {
    code: string;
    name: string;
    tier: 'FREE' | 'PRO';
    price: number;
    currency: string;
    durationDays: number;
    trafficLimitGb: number;
    trafficResetStrategy: string;
    deviceLimit: number;
    features: string[];
}

export interface UpsertPlanInput {
    name: string;
    tier: Tier;
    price: number;
    currency: string;
    durationDays: number;
    trafficLimitGb: number;
    trafficResetStrategy: string;
    deviceLimit: number;
    internalSquadUuids?: string[];
    externalSquadUuid?: string | null;
    features?: string[];
    isActive?: boolean;
    sortOrder?: number;
}

@Injectable()
export class PlansService implements OnModuleInit {
    private readonly logger = new Logger(PlansService.name);

    constructor(
        private readonly prisma: PrismaService,
        @Inject(ENV) private readonly env: Env,
    ) {}

    private static parseSquadEnv(raw: string): string[] {
        return raw
            .split(',')
            .map((s) => s.trim())
            .filter((s) => s.length > 0);
    }

    async onModuleInit(): Promise<void> {
        await this.seedFromFile();
        await this.applyEnvSquadOverrides();
    }

    private async applyEnvSquadOverrides(): Promise<void> {
        const freeSquads = PlansService.parseSquadEnv(this.env.FREE_SQUAD_UUIDS);
        const proSquads = PlansService.parseSquadEnv(this.env.PRO_SQUAD_UUIDS);
        if (freeSquads.length > 0) {
            const plans = await this.prisma.plan.findMany({ where: { tier: Tier.FREE } });
            for (const plan of plans) {
                await this.prisma.plan.upsert({
                    where: { code: plan.code },
                    create: { ...plan, internalSquadUuids: freeSquads },
                    update: { internalSquadUuids: freeSquads },
                });
            }
        }
        if (proSquads.length > 0) {
            const plans = await this.prisma.plan.findMany({ where: { tier: Tier.PRO } });
            for (const plan of plans) {
                await this.prisma.plan.upsert({
                    where: { code: plan.code },
                    create: { ...plan, internalSquadUuids: proSquads },
                    update: { internalSquadUuids: proSquads },
                });
            }
        }
    }

    async seedFromFile(): Promise<void> {
        const filePath = resolve(process.cwd(), this.env.PLANS_FILE);
        if (!existsSync(filePath)) {
            this.logger.warn(`Plans seed file not found: ${filePath}`);
            return;
        }
        const raw = JSON.parse(readFileSync(filePath, 'utf8'));
        const parsed = PlansFileSchema.parse(raw);

        for (const item of parsed.plans) {
            const data = {
                name: item.name,
                tier: item.tier as Tier,
                price: item.price,
                currency: item.currency,
                durationDays: item.durationDays,
                trafficLimitGb: item.trafficLimitGb,
                trafficResetStrategy: item.trafficResetStrategy,
                deviceLimit: item.deviceLimit,
                internalSquadUuids: item.internalSquadUuids,
                externalSquadUuid: item.externalSquadUuid ?? null,
                features: item.features,
                isActive: item.isActive,
                sortOrder: item.sortOrder,
            };

            if (this.env.PLANS_OVERWRITE_ON_START) {
                await this.prisma.plan.upsert({
                    where: { code: item.code },
                    create: { code: item.code, ...data },
                    update: data,
                });
            } else {
                const existing = await this.prisma.plan.findUnique({ where: { code: item.code } });
                if (!existing) {
                    await this.prisma.plan.create({ data: { code: item.code, ...data } });
                }
            }
        }
    }

    async listPublicPlans(): Promise<PublicPlanDto[]> {
        const plans = await this.prisma.plan.findMany({
            where: { isActive: true },
            orderBy: [{ sortOrder: 'asc' }, { price: 'asc' }],
        });
        return plans.map(PlansService.toPublicDto);
    }

    async listAllPlans(): Promise<Plan[]> {
        return this.prisma.plan.findMany({
            orderBy: [{ sortOrder: 'asc' }, { price: 'asc' }],
        });
    }

    async getPlanByCode(code: string): Promise<Plan | null> {
        return this.prisma.plan.findUnique({ where: { code } });
    }

    async getRequiredPlan(code: string): Promise<Plan> {
        const plan = await this.prisma.plan.findUnique({ where: { code } });
        if (!plan) {
            throw new NotFoundException(`Plan '${code}' not found`);
        }
        return plan;
    }

    async getFreePlan(): Promise<Plan> {
        const byCode = await this.prisma.plan.findUnique({ where: { code: this.env.FREE_PLAN_CODE } });
        if (byCode) return byCode;
        const firstFree = await this.prisma.plan.findFirst({ where: { tier: Tier.FREE } });
        if (!firstFree) {
            throw new NotFoundException('Default free plan is not configured');
        }
        return firstFree;
    }

    async upsertPlan(code: string, input: UpsertPlanInput): Promise<Plan> {
        const data = {
            name: input.name,
            tier: input.tier,
            price: input.price,
            currency: input.currency,
            durationDays: input.durationDays,
            trafficLimitGb: input.trafficLimitGb,
            trafficResetStrategy: input.trafficResetStrategy,
            deviceLimit: input.deviceLimit,
            internalSquadUuids: input.internalSquadUuids ?? [],
            externalSquadUuid: input.externalSquadUuid ?? null,
            features: input.features ?? [],
            isActive: input.isActive ?? true,
            sortOrder: input.sortOrder ?? 0,
        };
        return this.prisma.plan.upsert({
            where: { code },
            create: { code, ...data },
            update: data,
        });
    }

    static toPublicDto(plan: Plan): PublicPlanDto {
        return {
            code: plan.code,
            name: plan.name,
            tier: plan.tier,
            price: plan.price,
            currency: plan.currency,
            durationDays: plan.durationDays,
            trafficLimitGb: plan.trafficLimitGb,
            trafficResetStrategy: plan.trafficResetStrategy,
            deviceLimit: plan.deviceLimit,
            features: plan.features,
        };
    }

    static toRemnawaveParams(
        plan: Plan,
        expireAt: Date,
        extra?: { email?: string | null; tag?: string | null; description?: string },
    ): RemnawaveUserParams {
        return {
            status: 'ACTIVE',
            trafficLimitBytes: plan.trafficLimitGb > 0 ? plan.trafficLimitGb * 1024 * 1024 * 1024 : 0,
            trafficLimitStrategy: plan.trafficResetStrategy,
            expireAt,
            hwidDeviceLimit: plan.deviceLimit > 0 ? plan.deviceLimit : null,
            activeInternalSquads: plan.internalSquadUuids,
            externalSquadUuid: plan.externalSquadUuid ?? null,
            email: extra?.email ?? null,
            tag: extra?.tag ?? plan.tier,
            description: extra?.description,
        };
    }
}
