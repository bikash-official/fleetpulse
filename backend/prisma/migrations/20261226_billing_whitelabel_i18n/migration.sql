-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "billingStatus" TEXT NOT NULL DEFAULT 'TRIAL',
ADD COLUMN     "brandColor" TEXT NOT NULL DEFAULT '#0B1E3B',
ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'AUD',
ADD COLUMN     "defaultAppTier" TEXT NOT NULL DEFAULT 'STANDARD',
ADD COLUMN     "failedPaymentCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "gstRegistered" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "locale" TEXT NOT NULL DEFAULT 'en',
ADD COLUMN     "pastDueSince" TIMESTAMPTZ(6),
ADD COLUMN     "planCode" TEXT NOT NULL DEFAULT 'PLAN-ENTERPRISE',
ADD COLUMN     "sidebarTitle" TEXT NOT NULL DEFAULT 'FleetPulse',
ADD COLUMN     "smsSenderId" TEXT NOT NULL DEFAULT 'FleetPulse',
ADD COLUMN     "stripeCustomerId" TEXT,
ADD COLUMN     "stripeSubscriptionId" TEXT,
ADD COLUMN     "termsAcceptedAt" TIMESTAMPTZ(6),
ADD COLUMN     "termsVersion" TEXT,
ADD COLUMN     "trialEndsAt" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "termsAcceptedAt" TIMESTAMPTZ(6),
ADD COLUMN     "termsVersion" TEXT;

