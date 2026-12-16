-- CreateEnum
CREATE TYPE "FundSource" AS ENUM ('SADAQA', 'SUPPORT');

-- AlterTable
ALTER TABLE "Enrollment" ADD COLUMN     "fundGrantId" TEXT;

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "sadaqaMonthlyCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sadaqaPlaces" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "FundIncome" (
    "id" TEXT NOT NULL,
    "source" "FundSource" NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "stripeInvoiceId" TEXT NOT NULL,
    "stripeSubscriptionId" TEXT,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FundIncome_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportMembership" (
    "id" TEXT NOT NULL,
    "stripeSubscriptionId" TEXT NOT NULL,
    "stripeCustomerId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "amountCents" INTEGER NOT NULL,
    "status" "SubscriptionStatus" NOT NULL,
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "currentPeriodEnd" TIMESTAMP(3),
    "manageTokenHash" TEXT NOT NULL,
    "welcomeSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupportMembership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FundGrant" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "invitationId" TEXT,
    "valueCents" INTEGER NOT NULL,
    "ownShareCents" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "grantedById" TEXT,
    "redeemedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FundGrant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FundIncome_paidAt_idx" ON "FundIncome"("paidAt");

-- CreateIndex
CREATE UNIQUE INDEX "FundIncome_stripeInvoiceId_source_key" ON "FundIncome"("stripeInvoiceId", "source");

-- CreateIndex
CREATE UNIQUE INDEX "SupportMembership_stripeSubscriptionId_key" ON "SupportMembership"("stripeSubscriptionId");

-- CreateIndex
CREATE UNIQUE INDEX "SupportMembership_manageTokenHash_key" ON "SupportMembership"("manageTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "FundGrant_invitationId_key" ON "FundGrant"("invitationId");

-- CreateIndex
CREATE INDEX "FundGrant_courseId_idx" ON "FundGrant"("courseId");

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_fundGrantId_fkey" FOREIGN KEY ("fundGrantId") REFERENCES "FundGrant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FundGrant" ADD CONSTRAINT "FundGrant_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FundGrant" ADD CONSTRAINT "FundGrant_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "Invitation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FundGrant" ADD CONSTRAINT "FundGrant_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

