-- CreateTable
CREATE TABLE "CalculationScenario" (
    "id" TEXT NOT NULL DEFAULT 'main',
    "data" JSONB NOT NULL DEFAULT '{}',
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CalculationScenario_pkey" PRIMARY KEY ("id")
);

