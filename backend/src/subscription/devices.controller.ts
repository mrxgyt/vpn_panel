import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

import { SubscriptionService } from './subscription.service';

export class RegisterDeviceDto {
    @IsString()
    @Matches(/^[a-zA-Z0-9=-]{10,64}$/, {
        message: 'hwid must be 10-64 chars of [a-zA-Z0-9=-]',
    })
    hwid: string;

    @IsOptional()
    @IsString()
    @MaxLength(64)
    os?: string;

    @IsOptional()
    @IsString()
    @MaxLength(64)
    osVersion?: string;

    @IsOptional()
    @IsString()
    @MaxLength(128)
    model?: string;
}

@Controller('device')
export class DevicesController {
    constructor(private readonly subscription: SubscriptionService) {}

    @Post('register')
    @HttpCode(200)
    async register(@Body() dto: RegisterDeviceDto) {
        return this.subscription.registerDevice(dto);
    }
}
