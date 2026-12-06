import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { ConfigModule } from './config/config.module';
import { HealthController } from './health.controller';
import { PaymentsModule } from './payments/payments.module';
import { PlansModule } from './plans/plans.module';
import { PrismaModule } from './prisma/prisma.service';
import { RemnawaveModule } from './remnawave/remnawave.service';
import { SubscriptionModule } from './subscription/subscription.module';

@Module({
    imports: [
        ConfigModule,
        PrismaModule,
        RemnawaveModule,
        ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
        PlansModule,
        SubscriptionModule,
        AuthModule,
        PaymentsModule,
        AdminModule,
    ],
    controllers: [HealthController],
    providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
