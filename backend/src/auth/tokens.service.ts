import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { ENV, Env } from '../config/env';

export type VerifiedCaller =
    | { kind: 'device'; id: string; hwid: string }
    | { kind: 'account'; id: string; email: string };

interface DevicePayload {
    typ: 'device';
    sub: string;
    hwid: string;
}

interface AccountPayload {
    typ: 'account';
    sub: string;
    email: string;
}

@Injectable()
export class TokensService {
    private readonly jwt: JwtService;

    constructor(@Inject(ENV) private readonly env: Env) {
        this.jwt = new JwtService({ secret: env.JWT_SECRET });
    }

    async signDeviceToken(device: { id: string; hwid: string }): Promise<string> {
        const payload: DevicePayload = { typ: 'device', sub: device.id, hwid: device.hwid };
        return this.jwt.signAsync(payload, { expiresIn: `${this.env.DEVICE_TOKEN_TTL_DAYS}d` });
    }

    async signAccessToken(account: { id: string; email: string }): Promise<string> {
        const payload: AccountPayload = { typ: 'account', sub: account.id, email: account.email };
        return this.jwt.signAsync(payload, { expiresIn: `${this.env.ACCESS_TOKEN_TTL_DAYS}d` });
    }

    async verifyToken(token: string): Promise<VerifiedCaller | null> {
        try {
            const decoded = await this.jwt.verifyAsync<DevicePayload | AccountPayload>(token);
            if (!decoded || typeof decoded.sub !== 'string') return null;
            if (decoded.typ === 'device' && typeof decoded.hwid === 'string') {
                return { kind: 'device', id: decoded.sub, hwid: decoded.hwid };
            }
            if (decoded.typ === 'account' && typeof decoded.email === 'string') {
                return { kind: 'account', id: decoded.sub, email: decoded.email };
            }
            return null;
        } catch {
            return null;
        }
    }
}
