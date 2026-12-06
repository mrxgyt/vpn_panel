import 'reflect-metadata';

import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';

import { AppModule } from './app.module';
import { loadEnv } from './config/env';

async function bootstrap() {
    const env = loadEnv();
    const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });

    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
        new ValidationPipe({
            whitelist: true,
            transform: true,
        }),
    );

    const origins =
        env.CORS_ORIGINS === '*'
            ? true
            : env.CORS_ORIGINS.split(',')
                  .map((s) => s.trim())
                  .filter(Boolean);

    app.enableCors({ origin: origins, credentials: true });

    await app.listen(env.PORT);
    Logger.log(`Billing backend listening on port ${env.PORT}`, 'Bootstrap');
}

bootstrap();
