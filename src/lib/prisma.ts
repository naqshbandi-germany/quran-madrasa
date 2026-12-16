import { PrismaClient } from "@prisma/client";

import { previewDatabaseUrl } from "../../scripts/database-url.mjs";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// Vorschau-Builds (Branches und Pull Requests) nutzen bei PREVIEW_OWN_DATABASE=1 die eigene
// Test-Datenbank statt der echten (siehe scripts/database-url.mjs und README "Vorschau mit eigener
// Datenbank"). Sonst gilt wie bisher DATABASE_URL.
const datasourceUrl = previewDatabaseUrl();

export const prisma = globalForPrisma.prisma ?? new PrismaClient(datasourceUrl ? { datasourceUrl } : undefined);

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
