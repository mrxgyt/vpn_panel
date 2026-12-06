import { Controller, Get } from '@nestjs/common';

import { PlansService } from './plans.service';

@Controller('plans')
export class PlansController {
    constructor(private readonly plans: PlansService) {}

    @Get()
    async listPlans() {
        return { plans: await this.plans.listPublicPlans() };
    }
}
