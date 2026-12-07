const { PrismaClient } = require('@prisma/client');
const { ensureBillingSchemaEnv } = require('./schema-env');

ensureBillingSchemaEnv();

// Идемпотентная инициализация таблиц app_billing_* в схеме public:
// 1) Не требует прав CREATE SCHEMA на базе (работает с обычным POSTGRES_URI в Northflank);
// 2) Не трогает таблицу _prisma_migrations панели Remnawave в схеме public;
// 3) Не запускает тяжёлый Prisma Schema Engine (~150 МБ RAM), экономя память на 512 МБ тарифе.
const STATEMENTS = [
    `DO $$ BEGIN
        CREATE TYPE "app_billing_tier" AS ENUM ('FREE', 'PRO');
     EXCEPTION WHEN duplicate_object THEN NULL;
     END $$;`,
    `DO $$ BEGIN
        CREATE TYPE "app_billing_payment_status" AS ENUM ('PENDING', 'SUCCEEDED', 'CANCELED');
     EXCEPTION WHEN duplicate_object THEN NULL;
     END $$;`,
    `CREATE TABLE IF NOT EXISTS "app_billing_plans" (
        "code" TEXT NOT NULL,
        "name" TEXT NOT NULL,
        "tier" "app_billing_tier" NOT NULL,
        "price" INTEGER NOT NULL DEFAULT 0,
        "currency" TEXT NOT NULL DEFAULT 'RUB',
        "durationDays" INTEGER NOT NULL DEFAULT 0,
        "trafficLimitGb" INTEGER NOT NULL DEFAULT 0,
        "trafficResetStrategy" TEXT NOT NULL DEFAULT 'NO_RESET',
        "deviceLimit" INTEGER NOT NULL DEFAULT 0,
        "internalSquadUuids" TEXT[] DEFAULT ARRAY[]::TEXT[],
        "externalSquadUuid" TEXT,
        "features" TEXT[] DEFAULT ARRAY[]::TEXT[],
        "isActive" BOOLEAN NOT NULL DEFAULT true,
        "sortOrder" INTEGER NOT NULL DEFAULT 0,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL,
        CONSTRAINT "app_billing_plans_pkey" PRIMARY KEY ("code")
    );`,
    `CREATE TABLE IF NOT EXISTS "app_billing_devices" (
        "id" TEXT NOT NULL,
        "hwid" TEXT NOT NULL,
        "os" TEXT,
        "osVersion" TEXT,
        "model" TEXT,
        "remnawaveUserId" INTEGER,
        "remnawaveUsername" TEXT NOT NULL,
        "subscriptionUrl" TEXT,
        "planSyncedAt" TIMESTAMP(3),
        "accountId" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "app_billing_devices_pkey" PRIMARY KEY ("id")
    );`,
    `CREATE TABLE IF NOT EXISTS "app_billing_accounts" (
        "id" TEXT NOT NULL,
        "email" TEXT NOT NULL,
        "passwordHash" TEXT NOT NULL,
        "remnawaveUserId" INTEGER,
        "remnawaveUsername" TEXT,
        "subscriptionUrl" TEXT,
        "planCode" TEXT,
        "proExpiresAt" TIMESTAMP(3),
        "planSyncedAt" TIMESTAMP(3),
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL,
        CONSTRAINT "app_billing_accounts_pkey" PRIMARY KEY ("id")
    );`,
    `CREATE TABLE IF NOT EXISTS "app_billing_payments" (
        "id" TEXT NOT NULL,
        "accountId" TEXT NOT NULL,
        "planCode" TEXT NOT NULL,
        "provider" TEXT NOT NULL,
        "amount" INTEGER NOT NULL,
        "currency" TEXT NOT NULL,
        "status" "app_billing_payment_status" NOT NULL DEFAULT 'PENDING',
        "externalId" TEXT,
        "confirmationUrl" TEXT,
        "meta" JSONB,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "paidAt" TIMESTAMP(3),
        CONSTRAINT "app_billing_payments_pkey" PRIMARY KEY ("id")
    );`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "app_billing_devices_hwid_key" ON "app_billing_devices"("hwid");`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "app_billing_devices_remnawaveUserId_key" ON "app_billing_devices"("remnawaveUserId");`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "app_billing_devices_remnawaveUsername_key" ON "app_billing_devices"("remnawaveUsername");`,
    `CREATE INDEX IF NOT EXISTS "app_billing_devices_accountId_idx" ON "app_billing_devices"("accountId");`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "app_billing_accounts_email_key" ON "app_billing_accounts"("email");`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "app_billing_accounts_remnawaveUserId_key" ON "app_billing_accounts"("remnawaveUserId");`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "app_billing_accounts_remnawaveUsername_key" ON "app_billing_accounts"("remnawaveUsername");`,
    `CREATE INDEX IF NOT EXISTS "app_billing_payments_accountId_idx" ON "app_billing_payments"("accountId");`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "app_billing_payments_provider_externalId_key" ON "app_billing_payments"("provider", "externalId");`,
    `DO $$ BEGIN
        ALTER TABLE "app_billing_devices"
            ADD CONSTRAINT "app_billing_devices_accountId_fkey"
            FOREIGN KEY ("accountId") REFERENCES "app_billing_accounts"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
     EXCEPTION WHEN duplicate_object THEN NULL;
     END $$;`,
    `DO $$ BEGIN
        ALTER TABLE "app_billing_payments"
            ADD CONSTRAINT "app_billing_payments_accountId_fkey"
            FOREIGN KEY ("accountId") REFERENCES "app_billing_accounts"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
     EXCEPTION WHEN duplicate_object THEN NULL;
     END $$;`,
];

async function main() {
    const prisma = new PrismaClient();
    try {
        for (const sql of STATEMENTS) {
            await prisma.$executeRawUnsafe(sql);
        }
        console.log('[billing-db] Tables app_billing_* verified/created in public schema');
    } finally {
        await prisma.$disconnect();
    }
}

main().catch((err) => {
    console.error('[billing-db] Schema bootstrap failed:', err);
    process.exit(1);
});
