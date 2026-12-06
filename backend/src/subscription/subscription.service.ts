import { BadRequestException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Account, Device, Plan, Tier } from '@prisma/client';
import { createHash } from 'node:crypto';

import { TokensService, VerifiedCaller } from '../auth/tokens.service';
import { ENV, Env } from '../config/env';
import { PlansService } from '../plans/plans.service';
import { PrismaService } from '../prisma/prisma.service';
import { RemnawaveApiError, RemnawaveService, RemnawaveUser } from '../remnawave/remnawave.service';

export interface SubscriptionAccountInfo {
    id: string;
    email: string;
}

export interface SubscriptionStateDto {
    tier: 'FREE' | 'PRO';
    planCode: string;
    planName: string;
    status: string;
    expiresAt: string | null;
    trafficUsedBytes: number;
    trafficLimitBytes: number;
    deviceLimit: number;
    subscriptionUrl: string;
    account: SubscriptionAccountInfo | null;
}

export interface RegisterDeviceInput {
    hwid: string;
    os?: string;
    osVersion?: string;
    model?: string;
}

@Injectable()
export class SubscriptionService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly remnawave: RemnawaveService,
        private readonly plans: PlansService,
        private readonly tokens: TokensService,
        @Inject(ENV) private readonly env: Env,
    ) {}

    private static deviceRemnawaveUsername(hwid: string): string {
        const digest = createHash('sha256').update(hwid).digest('hex').slice(0, 20);
        return `free_${digest}`;
    }

    private static accountProUsername(accountId: string): string {
        return `pro_${accountId.replace(/-/g, '').slice(0, 24)}`;
    }

    private static accountFallbackFreeUsername(accountId: string): string {
        return `facc_${accountId.replace(/-/g, '').slice(0, 20)}`;
    }

    private freeExpireDate(): Date {
        return new Date(this.env.FREE_EXPIRE_AT);
    }

    private async wrapRemnawave<T>(fn: () => Promise<T>): Promise<T> {
        try {
            return await fn();
        } catch (e) {
            if (e instanceof RemnawaveApiError) {
                throw RemnawaveService.unavailable(e);
            }
            throw e;
        }
    }

    private async syncDeviceFreeUser(device: Device, freePlan: Plan): Promise<{ device: Device; rwUser: RemnawaveUser }> {
        const needsSync =
            device.remnawaveUserId == null ||
            !device.planSyncedAt ||
            freePlan.updatedAt.getTime() > device.planSyncedAt.getTime();

        const desc = `Device ${device.os ?? ''} ${device.model ?? ''}`.trim();
        let rwUser: RemnawaveUser | null = null;

        if (!needsSync && device.remnawaveUserId != null) {
            rwUser = await this.wrapRemnawave(() => this.remnawave.getUserById(device.remnawaveUserId!));
        }

        if (!rwUser || needsSync) {
            const params = PlansService.toRemnawaveParams(freePlan, this.freeExpireDate(), {
                tag: 'FREE',
                description: desc || `Device ${device.hwid}`,
            });
            rwUser = await this.wrapRemnawave(() => this.remnawave.upsertUser(device.remnawaveUsername, params));
            const updated = await this.prisma.device.update({
                where: { id: device.id },
                data: {
                    remnawaveUserId: rwUser.id,
                    subscriptionUrl: rwUser.subscriptionUrl,
                    planSyncedAt: new Date(),
                    lastSeenAt: new Date(),
                },
            });
            return { device: updated, rwUser };
        }

        const updated = await this.prisma.device.update({
            where: { id: device.id },
            data: { lastSeenAt: new Date() },
        });
        return { device: updated, rwUser };
    }

    private async syncAccountProUser(account: Account, plan: Plan): Promise<{ account: Account; rwUser: RemnawaveUser }> {
        const expireAt = account.proExpiresAt ?? new Date();
        const username = account.remnawaveUsername ?? SubscriptionService.accountProUsername(account.id);
        const needsSync =
            account.remnawaveUserId == null ||
            !account.planSyncedAt ||
            plan.updatedAt.getTime() > account.planSyncedAt.getTime();

        let rwUser: RemnawaveUser | null = null;
        if (!needsSync && account.remnawaveUserId != null) {
            rwUser = await this.wrapRemnawave(() => this.remnawave.getUserById(account.remnawaveUserId!));
        }

        if (!rwUser || needsSync) {
            const params = PlansService.toRemnawaveParams(plan, expireAt, {
                email: account.email,
                tag: 'PRO',
                description: `Account ${account.email}`,
            });
            rwUser = await this.wrapRemnawave(() => this.remnawave.upsertUser(username, params));
            const updated = await this.prisma.account.update({
                where: { id: account.id },
                data: {
                    remnawaveUserId: rwUser.id,
                    remnawaveUsername: username,
                    subscriptionUrl: rwUser.subscriptionUrl,
                    planSyncedAt: new Date(),
                },
            });
            return { account: updated, rwUser };
        }

        return { account, rwUser };
    }

    private static buildDto(
        plan: Plan,
        rwUser: RemnawaveUser,
        tier: 'FREE' | 'PRO',
        expiresAt: Date | null,
        account: SubscriptionAccountInfo | null,
    ): SubscriptionStateDto {
        return {
            tier,
            planCode: plan.code,
            planName: plan.name,
            status: rwUser.status,
            expiresAt: expiresAt ? expiresAt.toISOString() : null,
            trafficUsedBytes: rwUser.userTraffic?.usedTrafficBytes ?? 0,
            trafficLimitBytes: rwUser.trafficLimitBytes ?? 0,
            deviceLimit: plan.deviceLimit,
            subscriptionUrl: rwUser.subscriptionUrl,
            account,
        };
    }

    async registerDevice(input: RegisterDeviceInput): Promise<{ deviceToken: string; subscription: SubscriptionStateDto }> {
        const freePlan = await this.plans.getFreePlan();
        const username = SubscriptionService.deviceRemnawaveUsername(input.hwid);

        const device = await this.prisma.device.upsert({
            where: { hwid: input.hwid },
            create: {
                hwid: input.hwid,
                os: input.os ?? null,
                osVersion: input.osVersion ?? null,
                model: input.model ?? null,
                remnawaveUsername: username,
            },
            update: {
                os: input.os ?? undefined,
                osVersion: input.osVersion ?? undefined,
                model: input.model ?? undefined,
                lastSeenAt: new Date(),
            },
        });

        const deviceToken = await this.tokens.signDeviceToken({ id: device.id, hwid: device.hwid });
        const { device: synced, rwUser } = await this.syncDeviceFreeUser(device, freePlan);
        let accountInfo: SubscriptionAccountInfo | null = null;
        if (synced.accountId) {
            const linked = await this.prisma.account.findUnique({ where: { id: synced.accountId } });
            if (linked) {
                if (this.hasActivePro(linked)) {
                    const proPlan = (linked.planCode ? await this.plans.getPlanByCode(linked.planCode) : null) ?? freePlan;
                    if (proPlan.tier === Tier.PRO) {
                        const { account: syncedAcc, rwUser: proRw } = await this.syncAccountProUser(linked, proPlan);
                        return {
                            deviceToken,
                            subscription: SubscriptionService.buildDto(proPlan, proRw, 'PRO', syncedAcc.proExpiresAt, {
                                id: syncedAcc.id,
                                email: syncedAcc.email,
                            }),
                        };
                    }
                }
                accountInfo = { id: linked.id, email: linked.email };
            }
        }

        return {
            deviceToken,
            subscription: SubscriptionService.buildDto(freePlan, rwUser, 'FREE', null, accountInfo),
        };
    }

    async linkDeviceByToken(deviceToken: string | undefined, accountId: string): Promise<void> {
        if (!deviceToken) return;
        const verified = await this.tokens.verifyToken(deviceToken);
        if (!verified || verified.kind !== 'device') return;
        await this.prisma.device.updateMany({
            where: { id: verified.id },
            data: { accountId },
        });
    }

    private hasActivePro(account: Account): boolean {
        return Boolean(account.proExpiresAt && account.proExpiresAt.getTime() > Date.now() && account.remnawaveUserId != null);
    }

    async activateOrExtendPro(accountId: string, planCode: string, customDays?: number): Promise<SubscriptionStateDto> {
        const account = await this.prisma.account.findUnique({ where: { id: accountId } });
        if (!account) {
            throw new UnauthorizedException('Account not found');
        }
        const plan = await this.plans.getRequiredPlan(planCode);
        if (plan.tier !== Tier.PRO) {
            throw new BadRequestException(`Plan '${planCode}' is not a PRO plan`);
        }

        const now = new Date();
        const base = account.proExpiresAt && account.proExpiresAt > now ? account.proExpiresAt : now;
        const days = customDays && customDays > 0 ? customDays : plan.durationDays > 0 ? plan.durationDays : 30;
        const nextExpire = new Date(base.getTime() + days * 86_400_000);
        const username = account.remnawaveUsername ?? SubscriptionService.accountProUsername(account.id);
        const hadUser = account.remnawaveUserId != null;

        const params = PlansService.toRemnawaveParams(plan, nextExpire, {
            email: account.email,
            tag: 'PRO',
            description: `Account ${account.email}`,
        });

        const rwUser = await this.wrapRemnawave(() => this.remnawave.upsertUser(username, params));
        if (hadUser && this.env.RESET_TRAFFIC_ON_RENEW) {
            await this.wrapRemnawave(() => this.remnawave.resetTraffic(rwUser.id));
        }

        const updated = await this.prisma.account.update({
            where: { id: account.id },
            data: {
                remnawaveUserId: rwUser.id,
                remnawaveUsername: username,
                subscriptionUrl: rwUser.subscriptionUrl,
                planCode: plan.code,
                proExpiresAt: nextExpire,
                planSyncedAt: now,
            },
        });

        return SubscriptionService.buildDto(plan, rwUser, 'PRO', updated.proExpiresAt, {
            id: updated.id,
            email: updated.email,
        });
    }

    async getSubscriptionState(caller: VerifiedCaller): Promise<SubscriptionStateDto> {
        const freePlan = await this.plans.getFreePlan();

        if (caller.kind === 'device') {
            const device = await this.prisma.device.findUnique({
                where: { id: caller.id },
                include: { account: true },
            });
            if (!device) {
                throw new UnauthorizedException('Device not found');
            }
            if (device.account && this.hasActivePro(device.account)) {
                const proPlan = device.account.planCode
                    ? await this.plans.getPlanByCode(device.account.planCode)
                    : null;
                if (proPlan && proPlan.tier === Tier.PRO) {
                    const { account: syncedAcc, rwUser } = await this.syncAccountProUser(device.account, proPlan);
                    return SubscriptionService.buildDto(proPlan, rwUser, 'PRO', syncedAcc.proExpiresAt, {
                        id: syncedAcc.id,
                        email: syncedAcc.email,
                    });
                }
            }
            const { rwUser } = await this.syncDeviceFreeUser(device, freePlan);
            const accInfo = device.account ? { id: device.account.id, email: device.account.email } : null;
            return SubscriptionService.buildDto(freePlan, rwUser, 'FREE', null, accInfo);
        }

        const account = await this.prisma.account.findUnique({
            where: { id: caller.id },
            include: { devices: { orderBy: { lastSeenAt: 'desc' }, take: 1 } },
        });
        if (!account) {
            throw new UnauthorizedException('Account not found');
        }

        const accountInfo: SubscriptionAccountInfo = { id: account.id, email: account.email };
        if (this.hasActivePro(account)) {
            const proPlan = account.planCode ? await this.plans.getPlanByCode(account.planCode) : null;
            if (proPlan && proPlan.tier === Tier.PRO) {
                const { account: syncedAcc, rwUser } = await this.syncAccountProUser(account, proPlan);
                return SubscriptionService.buildDto(proPlan, rwUser, 'PRO', syncedAcc.proExpiresAt, accountInfo);
            }
        }

        const linkedDevice = account.devices[0];
        if (linkedDevice) {
            const { rwUser } = await this.syncDeviceFreeUser(linkedDevice, freePlan);
            return SubscriptionService.buildDto(freePlan, rwUser, 'FREE', null, accountInfo);
        }

        const fallbackUsername = SubscriptionService.accountFallbackFreeUsername(account.id);
        const rwUser = await this.wrapRemnawave(() =>
            this.remnawave.upsertUser(
                fallbackUsername,
                PlansService.toRemnawaveParams(freePlan, this.freeExpireDate(), {
                    email: account.email,
                    tag: 'FREE',
                    description: `Account ${account.email} (free)`,
                }),
            ),
        );
        return SubscriptionService.buildDto(freePlan, rwUser, 'FREE', null, accountInfo);
    }
}
