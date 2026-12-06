import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

import { ENV, Env } from '../config/env';
import { TokensService, VerifiedCaller } from './tokens.service';

export interface AuthenticatedRequest extends Request {
    caller?: VerifiedCaller;
}

function extractBearer(req: Request): string | null {
    const auth = req.headers.authorization;
    if (!auth || typeof auth !== 'string') return null;
    const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
    return match ? match[1].trim() : null;
}

@Injectable()
export class BearerAuthGuard implements CanActivate {
    constructor(private readonly tokens: TokensService) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
        const token = extractBearer(req);
        if (!token) {
            throw new UnauthorizedException('Missing bearer token');
        }
        const caller = await this.tokens.verifyToken(token);
        if (!caller) {
            throw new UnauthorizedException('Invalid or expired token');
        }
        req.caller = caller;
        return true;
    }
}

@Injectable()
export class AccountAuthGuard implements CanActivate {
    constructor(private readonly tokens: TokensService) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
        const token = extractBearer(req);
        if (!token) {
            throw new UnauthorizedException('Missing bearer token');
        }
        const caller = await this.tokens.verifyToken(token);
        if (!caller || caller.kind !== 'account') {
            throw new UnauthorizedException('Account token required');
        }
        req.caller = caller;
        return true;
    }
}

@Injectable()
export class AdminGuard implements CanActivate {
    constructor(@Inject(ENV) private readonly env: Env) {}

    canActivate(context: ExecutionContext): boolean {
        const req = context.switchToHttp().getRequest<Request>();
        const header = req.headers['x-admin-token'];
        const token = Array.isArray(header) ? header[0] : header;
        if (!token || typeof token !== 'string') {
            throw new UnauthorizedException('Missing X-Admin-Token');
        }
        const expected = Buffer.from(this.env.ADMIN_TOKEN, 'utf8');
        const actual = Buffer.from(token, 'utf8');
        if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
            throw new UnauthorizedException('Invalid admin token');
        }
        return true;
    }
}
