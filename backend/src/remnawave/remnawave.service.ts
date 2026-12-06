import { Global, Inject, Injectable, Logger, Module, ServiceUnavailableException } from '@nestjs/common';
import {
    CreateUserCommand,
    GetUserByIdCommand,
    GetUserByUsernameCommand,
    ResetUserTrafficCommand,
    UpdateUserCommand,
} from '@remnawave/backend-contract';
import axios, { AxiosError, AxiosInstance, Method } from 'axios';

import { ENV, Env } from '../config/env';

export type RemnawaveUser = CreateUserCommand.Response['response'];

/** Поля, которые мы задаём при создании/обновлении пользователя */
export interface RemnawaveUserParams {
    status?: 'ACTIVE' | 'DISABLED';
    trafficLimitBytes: number;
    trafficLimitStrategy: string;
    expireAt: Date;
    hwidDeviceLimit: number | null;
    activeInternalSquads: string[];
    externalSquadUuid: string | null;
    description?: string;
    email?: string | null;
    tag?: string | null;
}

export class RemnawaveApiError extends Error {
    constructor(
        message: string,
        readonly status?: number,
        readonly body?: unknown,
    ) {
        super(message);
    }
}

/**
 * Тонкий клиент к REST API панели Remnawave.
 * URL и методы берутся из официального контракта @remnawave/backend-contract
 * (версия должна соответствовать версии панели — см. README).
 */
@Injectable()
export class RemnawaveService {
    private readonly logger = new Logger(RemnawaveService.name);
    private readonly http: AxiosInstance;
    private readonly configured: boolean;

    constructor(@Inject(ENV) env: Env) {
        const token = env.REMNAWAVE_API_TOKEN.trim();
        this.configured = token.length > 0 && token !== 'pending_setup' && token !== 'paste_remnawave_api_token_here';
        if (!this.configured) {
            this.logger.warn(
                'REMNAWAVE_API_TOKEN is not configured yet — health & plans endpoints work, user provisioning will return 503 until token is set.',
            );
        }
        this.http = axios.create({
            baseURL: env.REMNAWAVE_PANEL_URL.replace(/\/+$/, ''),
            timeout: 30_000,
            headers: {
                Authorization: `Bearer ${token}`,
                // Позволяют обращаться к панели напрямую по внутренней сети (http://remnawave:3000)
                'x-forwarded-for': '127.0.0.1',
                'x-forwarded-proto': 'https',
                ...(env.REMNAWAVE_CADDY_API_KEY ? { 'X-Api-Key': env.REMNAWAVE_CADDY_API_KEY } : {}),
            },
        });
    }

    private async request<T>(method: string, url: string, data?: unknown): Promise<T> {
        if (!this.configured) {
            throw new RemnawaveApiError('REMNAWAVE_API_TOKEN is not configured', 503);
        }
        try {
            const res = await this.http.request<T>({ method: method as Method, url, data });
            return res.data;
        } catch (e) {
            if (e instanceof AxiosError) {
                const status = e.response?.status;
                const body = e.response?.data;
                this.logger.warn(`Remnawave ${method.toUpperCase()} ${url} failed: ${status} ${JSON.stringify(body)}`);
                throw new RemnawaveApiError(`Remnawave API error ${status ?? e.code}`, status, body);
            }
            throw e;
        }
    }

    private static serialize(params: Partial<RemnawaveUserParams>): Record<string, unknown> {
        const { expireAt, ...rest } = params;
        return { ...rest, ...(expireAt ? { expireAt: expireAt.toISOString() } : {}) };
    }

    async createUser(username: string, params: RemnawaveUserParams): Promise<RemnawaveUser> {
        const res = await this.request<CreateUserCommand.Response>(
            CreateUserCommand.endpointDetails.REQUEST_METHOD,
            CreateUserCommand.url,
            { username, ...RemnawaveService.serialize(params) },
        );
        return res.response;
    }

    async updateUser(id: number, params: Partial<RemnawaveUserParams>): Promise<RemnawaveUser> {
        const res = await this.request<UpdateUserCommand.Response>(
            UpdateUserCommand.endpointDetails.REQUEST_METHOD,
            UpdateUserCommand.url,
            { id, ...RemnawaveService.serialize(params) },
        );
        return res.response;
    }

    async getUserById(id: number): Promise<RemnawaveUser | null> {
        try {
            const res = await this.request<GetUserByIdCommand.Response>(
                GetUserByIdCommand.endpointDetails.REQUEST_METHOD,
                GetUserByIdCommand.url(String(id)),
            );
            return res.response;
        } catch (e) {
            if (e instanceof RemnawaveApiError && e.status === 404) return null;
            throw e;
        }
    }

    async getUserByUsername(username: string): Promise<RemnawaveUser | null> {
        try {
            const res = await this.request<GetUserByUsernameCommand.Response>(
                GetUserByUsernameCommand.endpointDetails.REQUEST_METHOD,
                GetUserByUsernameCommand.url(encodeURIComponent(username)),
            );
            return res.response;
        } catch (e) {
            if (e instanceof RemnawaveApiError && e.status === 404) return null;
            throw e;
        }
    }

    async resetTraffic(id: number): Promise<void> {
        await this.request<ResetUserTrafficCommand.Response>(
            ResetUserTrafficCommand.endpointDetails.REQUEST_METHOD,
            ResetUserTrafficCommand.url(String(id)),
        );
    }

    /** Создать пользователя, а если такой username уже есть — обновить его (идемпотентно). */
    async upsertUser(username: string, params: RemnawaveUserParams): Promise<RemnawaveUser> {
        const existing = await this.getUserByUsername(username);
        if (existing) return this.updateUser(existing.id, params);
        try {
            return await this.createUser(username, params);
        } catch (e) {
            // гонка: пользователь мог быть создан параллельным запросом
            const again = await this.getUserByUsername(username);
            if (again) return this.updateUser(again.id, params);
            throw e;
        }
    }

    static unavailable(e: unknown): ServiceUnavailableException {
        return new ServiceUnavailableException(
            e instanceof RemnawaveApiError ? 'VPN panel is temporarily unavailable' : 'Internal error',
        );
    }
}

@Global()
@Module({
    providers: [RemnawaveService],
    exports: [RemnawaveService],
})
export class RemnawaveModule {}
