import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

import { AuthService } from './auth.service';

export class AuthCredentialsDto {
    @IsEmail()
    @MaxLength(254)
    email: string;

    @IsString()
    @MinLength(8)
    @MaxLength(128)
    password: string;

    @IsOptional()
    @IsString()
    deviceToken?: string;
}

@Controller('auth')
export class AuthController {
    constructor(private readonly auth: AuthService) {}

    @Post('register')
    async register(@Body() dto: AuthCredentialsDto) {
        return this.auth.register(dto.email, dto.password, dto.deviceToken);
    }

    @Post('login')
    @HttpCode(200)
    async login(@Body() dto: AuthCredentialsDto) {
        return this.auth.login(dto.email, dto.password, dto.deviceToken);
    }
}
