import { Controller, Get, Req, UseGuards } from '@nestjs/common';

import { AuthenticatedRequest, BearerAuthGuard } from '../auth/guards';
import { SubscriptionService } from './subscription.service';

@Controller('me')
@UseGuards(BearerAuthGuard)
export class MeController {
    constructor(private readonly subscription: SubscriptionService) {}

    @Get()
    async getMe(@Req() req: AuthenticatedRequest) {
        return this.subscription.getSubscriptionState(req.caller!);
    }
}
