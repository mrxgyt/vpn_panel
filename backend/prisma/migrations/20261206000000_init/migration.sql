-- CreateEnum
CREATE TYPE "app_billing_tier" AS ENUM ('FREE', 'PRO');

-- CreateEnum
CREATE TYPE "app_billing_payment_status" AS ENUM ('PENDING', 'SUCCEEDED', 'CANCELED');

-- CreateTable
CREATE TABLE "app_billing_plans" (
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
);

-- CreateTable
CREATE TABLE "app_billing_devices" (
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
);

-- CreateTable
CREATE TABLE "app_billing_accounts" (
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
);

-- CreateTable
CREATE TABLE "app_billing_payments" (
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
);

-- CreateIndex
CREATE UNIQUE INDEX "app_billing_devices_hwid_key" ON "app_billing_devices"("hwid");

-- CreateIndex
CREATE UNIQUE INDEX "app_billing_devices_remnawaveUserId_key" ON "app_billing_devices"("remnawaveUserId");

-- CreateIndex
CREATE UNIQUE INDEX "app_billing_devices_remnawaveUsername_key" ON "app_billing_devices"("remnawaveUsername");

-- CreateIndex
CREATE INDEX "app_billing_devices_accountId_idx" ON "app_billing_devices"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "app_billing_accounts_email_key" ON "app_billing_accounts"("email");

-- CreateIndex
CREATE UNIQUE INDEX "app_billing_accounts_remnawaveUserId_key" ON "app_billing_accounts"("remnawaveUserId");

-- CreateIndex
CREATE UNIQUE INDEX "app_billing_accounts_remnawaveUsername_key" ON "app_billing_accounts"("remnawaveUsername");

-- CreateIndex
CREATE INDEX "app_billing_payments_accountId_idx" ON "app_billing_payments"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "app_billing_payments_provider_externalId_key" ON "app_billing_payments"("provider", "externalId");

-- AddForeignKey
ALTER TABLE "app_billing_devices" ADD CONSTRAINT "app_billing_devices_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "app_billing_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "app_billing_payments" ADD CONSTRAINT "app_billing_payments_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "app_billing_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
