import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';

import { hashPassword, verifyPassword } from '../common/password';
import { PrismaService } from '../prisma/prisma.service';
import { SubscriptionService, SubscriptionStateDto } from '../subscription/subscription.service';
import { TokensService } from './tokens.service';

export interface AuthResponse {
    accessToken: string;
    subscription: SubscriptionStateDto;
}

@Injectable()
export class AuthService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly tokens: TokensService,
        private readonly subscription: SubscriptionService,
    ) {}

    private static normalizeEmail(email: string): string {
        return email.trim().toLowerCase();
    }

    async register(emailRaw: string, password: string, deviceToken?: string): Promise<AuthResponse> {
        const email = AuthService.normalizeEmail(emailRaw);
        const existing = await this.prisma.account.findUnique({ where: { email } });
        if (existing) {
            throw new ConflictException('Email is already registered');
        }
        const passwordHash = await hashPassword(password);
        const account = await this.prisma.account.create({
            data: { email, passwordHash },
        });
        await this.subscription.linkDeviceByToken(deviceToken, account.id);
        const accessToken = await this.tokens.signAccessToken({ id: account.id, email: account.email });
        const subscription = await this.subscription.getSubscriptionState({
            kind: 'account',
            id: account.id,
            email: account.email,
        });
        return { accessToken, subscription };
    }

    async login(emailRaw: string, password: string, deviceToken?: string): Promise<AuthResponse> {
        const email = AuthService.normalizeEmail(emailRaw);
        const account = await this.prisma.account.findUnique({ where: { email } });
        if (!account || !(await verifyPassword(password, account.passwordHash))) {
            throw new UnauthorizedException('Invalid email or password');
        }
        await this.subscription.linkDeviceByToken(deviceToken, account.id);
        const accessToken = await this.tokens.signAccessToken({ id: account.id, email: account.email });
        const subscription = await this.subscription.getSubscriptionState({
            kind: 'account',
            id: account.id,
            email: account.email,
        });
        return { accessToken, subscription };
    }
}
