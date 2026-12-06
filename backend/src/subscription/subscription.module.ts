import { Global, Module } from '@nestjs/common';

import { AccountAuthGuard, AdminGuard, BearerAuthGuard } from '../auth/guards';
import { TokensService } from '../auth/tokens.service';
import { DevicesController } from './devices.controller';
import { MeController } from './me.controller';
import { SubscriptionService } from './subscription.service';

@Global()
@Module({
    controllers: [DevicesController, MeController],
    providers: [TokensService, BearerAuthGuard, AccountAuthGuard, AdminGuard, SubscriptionService],
    exports: [TokensService, BearerAuthGuard, AccountAuthGuard, AdminGuard, SubscriptionService],
})
export class SubscriptionModule {}
