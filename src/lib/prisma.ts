import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// Vorschau mit eigener Test-Datenbank: In Vercel ist fuer "Preview" eine zweite Datenbank mit dem
// Praefix TEST verbunden (TEST_DATABASE_URL) und PREVIEW_OWN_DATABASE=1 gesetzt. Dann nutzt die
// Vorschau diese statt DATABASE_URL (die auch fuer Preview auf die echte Datenbank zeigt).
// Production und lokale Entwicklung nutzen wie bisher DATABASE_URL.
export function databaseUrlOverride() {
  if (process.env.VERCEL_ENV === "production") return undefined;
  if (process.env.PREVIEW_OWN_DATABASE !== "1") return undefined;
  return process.env.TEST_DATABASE_URL || undefined;
}

const datasourceUrl = databaseUrlOverride();

export const prisma = globalForPrisma.prisma ?? new PrismaClient(datasourceUrl ? { datasourceUrl } : undefined);

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
