import 'reflect-metadata';

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { PaymentStatus, Tier } from '@prisma/client';

import { AppModule } from '../src/app.module';
import { withDatabaseSchema } from '../src/config/db-url';
import { ENV, Env } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';
import { RemnawaveService, RemnawaveUserParams } from '../src/remnawave/remnawave.service';

class InMemoryPrisma {
    plans = new Map<string, any>();
    devices = new Map<string, any>();
    accounts = new Map<string, any>();
    payments = new Map<string, any>();

    plan = {
        findUnique: async ({ where }: any) => this.plans.get(where.code) ?? null,
        findFirst: async ({ where }: any) => {
            for (const p of this.plans.values()) {
                if (!where?.tier || p.tier === where.tier) return p;
            }
            return null;
        },
        findMany: async ({ where }: any) => {
            return [...this.plans.values()]
                .filter((p) => (where?.isActive === undefined ? true : p.isActive === where.isActive))
                .sort((a, b) => a.sortOrder - b.sortOrder || a.price - b.price);
        },
        create: async ({ data }: any) => {
            const now = new Date();
            const row = { internalSquadUuids: [], externalSquadUuid: null, features: [], isActive: true, sortOrder: 0, ...data, createdAt: now, updatedAt: now };
            this.plans.set(row.code, row);
            return row;
        },
        upsert: async ({ where, create, update }: any) => {
            const existing = this.plans.get(where.code);
            const now = new Date();
            if (existing) {
                const row = { ...existing, ...update, updatedAt: now };
                this.plans.set(where.code, row);
                return row;
            }
            const row = { internalSquadUuids: [], externalSquadUuid: null, features: [], isActive: true, sortOrder: 0, ...create, createdAt: now, updatedAt: now };
            this.plans.set(where.code, row);
            return row;
        },
    };

    device = {
        upsert: async ({ where, create, update }: any) => {
            for (const d of this.devices.values()) {
                if (d.hwid === where.hwid) {
                    const updated = {
                        ...d,
                        ...(update.os !== undefined ? { os: update.os } : {}),
                        ...(update.osVersion !== undefined ? { osVersion: update.osVersion } : {}),
                        ...(update.model !== undefined ? { model: update.model } : {}),
                        lastSeenAt: update.lastSeenAt ?? new Date(),
                    };
                    this.devices.set(updated.id, updated);
                    return updated;
                }
            }
            const now = new Date();
            const row = {
                id: randomUUID(),
                remnawaveUserId: null,
                subscriptionUrl: null,
                planSyncedAt: null,
                accountId: null,
                createdAt: now,
                lastSeenAt: now,
                ...create,
            };
            this.devices.set(row.id, row);
            return row;
        },
        findUnique: async ({ where, include }: any) => {
            const d = this.devices.get(where.id) ?? null;
            if (!d) return null;
            if (include?.account) {
                return { ...d, account: d.accountId ? (this.accounts.get(d.accountId) ?? null) : null };
            }
            return d;
        },
        update: async ({ where, data }: any) => {
            const d = this.devices.get(where.id);
            const updated = { ...d, ...data };
            this.devices.set(where.id, updated);
            return updated;
        },
        updateMany: async ({ where, data }: any) => {
            let count = 0;
            for (const [id, d] of this.devices.entries()) {
                if (d.id === where.id) {
                    this.devices.set(id, { ...d, ...data });
                    count++;
                }
            }
            return { count };
        },
    };

    account = {
        findUnique: async ({ where, include }: any) => {
            let acc: any = null;
            if (where.id) acc = this.accounts.get(where.id) ?? null;
            else if (where.email) {
                acc = [...this.accounts.values()].find((a) => a.email === where.email) ?? null;
            }
            if (!acc) return null;
            if (include?.devices) {
                const devs = [...this.devices.values()]
                    .filter((d) => d.accountId === acc.id)
                    .sort((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime());
                return { ...acc, devices: devs };
            }
            return acc;
        },
        findMany: async () => [...this.accounts.values()],
        create: async ({ data }: any) => {
            const now = new Date();
            const row = {
                id: randomUUID(),
                remnawaveUserId: null,
                remnawaveUsername: null,
                subscriptionUrl: null,
                planCode: null,
                proExpiresAt: null,
                planSyncedAt: null,
                createdAt: now,
                updatedAt: now,
                ...data,
            };
            this.accounts.set(row.id, row);
            return row;
        },
        update: async ({ where, data }: any) => {
            const existing = this.accounts.get(where.id);
            const updated = { ...existing, ...data, updatedAt: new Date() };
            this.accounts.set(where.id, updated);
            return updated;
        },
    };

    payment = {
        create: async ({ data }: any) => {
            const row = {
                id: randomUUID(),
                externalId: null,
                confirmationUrl: null,
                meta: null,
                createdAt: new Date(),
                paidAt: null,
                ...data,
            };
            this.payments.set(row.id, row);
            return row;
        },
        findUnique: async ({ where }: any) => this.payments.get(where.id) ?? null,
        update: async ({ where, data }: any) => {
            const existing = this.payments.get(where.id);
            const updated = { ...existing, ...data };
            this.payments.set(where.id, updated);
            return updated;
        },
        updateMany: async ({ where, data }: any) => {
            let count = 0;
            for (const [id, p] of this.payments.entries()) {
                if (p.id === where.id && (!where.status || p.status === where.status)) {
                    this.payments.set(id, { ...p, ...data });
                    count++;
                }
            }
            return { count };
        },
    };
}

class FakeRemnawaveService {
    private nextId = 100;
    private usersById = new Map<number, any>();
    private usersByUsername = new Map<string, any>();
    resetCalls = 0;

    async getUserById(id: number) {
        return this.usersById.get(id) ?? null;
    }

    async getUserByUsername(username: string) {
        return this.usersByUsername.get(username) ?? null;
    }

    async upsertUser(username: string, params: RemnawaveUserParams) {
        const existing = this.usersByUsername.get(username);
        if (existing) {
            const updated = {
                ...existing,
                status: params.status ?? existing.status,
                trafficLimitBytes: params.trafficLimitBytes,
                trafficLimitStrategy: params.trafficLimitStrategy,
                expireAt: params.expireAt,
                hwidDeviceLimit: params.hwidDeviceLimit,
            };
            this.usersById.set(updated.id, updated);
            this.usersByUsername.set(username, updated);
            return updated;
        }
        const id = this.nextId++;
        const shortUuid = `sub_${id}_${username.slice(0, 6)}`;
        const created = {
            id,
            shortUuid,
            username,
            status: params.status ?? 'ACTIVE',
            trafficLimitBytes: params.trafficLimitBytes,
            trafficLimitStrategy: params.trafficLimitStrategy,
            expireAt: params.expireAt,
            hwidDeviceLimit: params.hwidDeviceLimit,
            subscriptionUrl: `https://panel.test/api/sub/${shortUuid}`,
            userTraffic: { usedTrafficBytes: 1024, lifetimeUsedTrafficBytes: 1024 },
        };
        this.usersById.set(id, created);
        this.usersByUsername.set(username, created);
        return created;
    }

    async resetTraffic(_id: number) {
        this.resetCalls++;
    }
}

describe('Billing API E2E', () => {
    let app: NestExpressApplication;
    let baseUrl: string;
    const fakeRw = new FakeRemnawaveService();
    const fakePrisma = new InMemoryPrisma();

    const testEnv: Env = {
        NODE_ENV: 'test',
        PORT: 0,
        CORS_ORIGINS: '*',
        DATABASE_URL: 'postgresql://unused',
        DB_SCHEMA: 'billing',
        JWT_SECRET: 'test-jwt-secret-must-be-at-least-32-chars-long',
        DEVICE_TOKEN_TTL_DAYS: 365,
        ACCESS_TOKEN_TTL_DAYS: 30,
        ADMIN_TOKEN: 'test-admin-token-24-chars-min',
        REMNAWAVE_PANEL_URL: 'http://panel.local',
        REMNAWAVE_API_TOKEN: 'rw-token',
        FREE_PLAN_CODE: 'free',
        FREE_SQUAD_UUIDS: '',
        PRO_SQUAD_UUIDS: '',
        FREE_EXPIRE_AT: '2099-12-31T00:00:00.000Z',
        PLANS_FILE: 'config/plans.json',
        PLANS_OVERWRITE_ON_START: false,
        RESET_TRAFFIC_ON_RENEW: false,
        PUBLIC_URL: 'http://localhost:4000',
        PAYMENT_PROVIDERS: 'manual,yookassa',
        PAYMENT_DEFAULT_PROVIDER: 'manual',
        PAYMENT_MANUAL_INSTRUCTIONS: 'Pay order {paymentId}',
        CRYPTOBOT_API_URL: 'https://pay.crypt.bot/api',
    };

    before(async () => {
        const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
            .overrideProvider(ENV)
            .useValue(testEnv)
            .overrideProvider(PrismaService)
            .useValue(fakePrisma)
            .overrideProvider(RemnawaveService)
            .useValue(fakeRw)
            .compile();

        app = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true });
        app.setGlobalPrefix('api/v1');
        app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
        await app.listen(0);
        const addr = app.getHttpServer().address();
        if (!addr) throw new Error('Server address is null');
        const port = typeof addr === 'string' ? 4000 : addr.port;
        baseUrl = `http://127.0.0.1:${port}/api/v1`;
    });

    after(async () => {
        await app?.close();
    });

    async function jsonFetch(path: string, opts?: RequestInit): Promise<{ status: number; data: any }> {
        const res = await fetch(`${baseUrl}${path}`, {
            ...opts,
            headers: { 'Content-Type': 'application/json', ...(opts?.headers ?? {}) },
        });
        const data: any = await res.json();
        return { status: res.status, data };
    }

    it('uses public schema safely for app_billing_* tables when sharing a single Postgres addon', () => {
        assert.equal(
            withDatabaseSchema('postgresql://u:p@host:5432/nfdb?sslmode=require', 'billing'),
            'postgresql://u:p@host:5432/nfdb?sslmode=require&schema=public',
        );
        assert.equal(
            withDatabaseSchema('postgresql://u:p@host:5432/nfdb?schema=custom', 'billing'),
            'postgresql://u:p@host:5432/nfdb?schema=custom',
        );
    });

    it('covers full Free -> Register -> Pay -> Admin Confirm -> Pro flow', async () => {
        // 1. Public plans
        const plansRes = await jsonFetch('/plans');
        assert.equal(plansRes.status, 200);
        assert.ok(plansRes.data.plans.some((p: any) => p.code === 'free' && p.tier === Tier.FREE));
        assert.ok(plansRes.data.plans.some((p: any) => p.code === 'pro_month' && p.tier === Tier.PRO));

        // 2. Invalid HWID rejected
        const badDevice = await jsonFetch('/device/register', {
            method: 'POST',
            body: JSON.stringify({ hwid: 'short!' }),
        });
        assert.equal(badDevice.status, 400);

        // 3. Register device (Free) + idempotency
        const reg1 = await jsonFetch('/device/register', {
            method: 'POST',
            body: JSON.stringify({ hwid: 'A1B2C3D4E5F60718', os: 'Android', model: 'Pixel 8' }),
        });
        assert.equal(reg1.status, 200);
        assert.equal(reg1.data.subscription.tier, 'FREE');
        assert.match(reg1.data.subscription.subscriptionUrl, /^https:\/\/panel\.test\/api\/sub\//);
        const deviceToken = reg1.data.deviceToken;
        const freeUrl = reg1.data.subscription.subscriptionUrl;

        const reg2 = await jsonFetch('/device/register', {
            method: 'POST',
            body: JSON.stringify({ hwid: 'A1B2C3D4E5F60718' }),
        });
        assert.equal(reg2.status, 200);
        assert.equal(reg2.data.subscription.subscriptionUrl, freeUrl);

        // 4. GET /me with deviceToken returns FREE
        const meFree = await jsonFetch('/me', { headers: { Authorization: `Bearer ${deviceToken}` } });
        assert.equal(meFree.status, 200);
        assert.equal(meFree.data.tier, 'FREE');
        assert.equal(meFree.data.account, null);

        // 5. Register account linking deviceToken
        const authReg = await jsonFetch('/auth/register', {
            method: 'POST',
            body: JSON.stringify({ email: 'User@Example.com', password: 'password123', deviceToken }),
        });
        assert.equal(authReg.status, 201);
        assert.equal(authReg.data.subscription.tier, 'FREE');
        assert.equal(authReg.data.subscription.account.email, 'user@example.com');
        const accessToken = authReg.data.accessToken;

        // 6. Duplicate email -> 409, wrong password -> 401
        const dup = await jsonFetch('/auth/register', {
            method: 'POST',
            body: JSON.stringify({ email: 'user@example.com', password: 'password123' }),
        });
        assert.equal(dup.status, 409);

        const badLogin = await jsonFetch('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: 'user@example.com', password: 'wrongpassword' }),
        });
        assert.equal(badLogin.status, 401);

        const goodLogin = await jsonFetch('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: 'user@example.com', password: 'password123', deviceToken }),
        });
        assert.equal(goodLogin.status, 200);

        // 7. Payment providers & create manual payment
        const provRes = await jsonFetch('/payments/providers');
        assert.equal(provRes.status, 200);
        assert.equal(provRes.data.providers.length, 2);

        const payRes = await jsonFetch('/payments', {
            method: 'POST',
            headers: { Authorization: `Bearer ${accessToken}` },
            body: JSON.stringify({ planCode: 'pro_month', provider: 'manual' }),
        });
        assert.equal(payRes.status, 201);
        assert.equal(payRes.data.status, PaymentStatus.PENDING);
        assert.ok(payRes.data.instructions.includes(payRes.data.paymentId));

        // 8. Admin confirm payment -> upgrades user to PRO (idempotent)
        const confirm1 = await jsonFetch(`/admin/payments/${payRes.data.paymentId}/confirm`, {
            method: 'POST',
            headers: { 'X-Admin-Token': testEnv.ADMIN_TOKEN },
        });
        assert.equal(confirm1.status, 200);
        assert.equal(confirm1.data.status, PaymentStatus.SUCCEEDED);

        const confirm2 = await jsonFetch(`/admin/payments/${payRes.data.paymentId}/confirm`, {
            method: 'POST',
            headers: { 'X-Admin-Token': testEnv.ADMIN_TOKEN },
        });
        assert.equal(confirm2.status, 200);

        // 9. Poll payment & /me shows PRO with new subscriptionUrl for both tokens
        const statusRes = await jsonFetch(`/payments/${payRes.data.paymentId}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
        });
        assert.equal(statusRes.status, 200);
        assert.equal(statusRes.data.status, 'SUCCEEDED');

        const mePro = await jsonFetch('/me', { headers: { Authorization: `Bearer ${accessToken}` } });
        assert.equal(mePro.status, 200);
        assert.equal(mePro.data.tier, 'PRO');
        assert.equal(mePro.data.planCode, 'pro_month');
        assert.notEqual(mePro.data.subscriptionUrl, freeUrl);
        assert.ok(mePro.data.expiresAt);

        const meViaDevice = await jsonFetch('/me', { headers: { Authorization: `Bearer ${deviceToken}` } });
        assert.equal(meViaDevice.status, 200);
        assert.equal(meViaDevice.data.tier, 'PRO');
        assert.equal(meViaDevice.data.subscriptionUrl, mePro.data.subscriptionUrl);
    });
});
