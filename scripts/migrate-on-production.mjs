// Fuehrt die Datenbank-Migrationen aus, aber nicht bei Vorschau-Builds von Vercel (Branches und
// offene Pull Requests): Die teilen sich sonst die echte Datenbank, und noch nicht
// freigegebene Migrationen wuerden schon vor dem Merge dort angewendet.
// Bei Production-Builds und ausserhalb von Vercel (CI, lokal) laufen sie wie gewohnt.
// Hat die Vorschau eine eigene Test-Datenbank (Vercel, nur "Preview": mit Praefix TEST verbunden,
// also TEST_DATABASE_URL, und PREVIEW_OWN_DATABASE=1), laufen die Migrationen dort gegen diese
// Test-Datenbank, nie gegen die echte (siehe auch src/lib/prisma.ts).
import { spawnSync } from "node:child_process";

const env = process.env.VERCEL_ENV;
const ownPreviewDatabase =
  env && env !== "production" && process.env.PREVIEW_OWN_DATABASE === "1" && process.env.TEST_DATABASE_URL;
if (env && env !== "production" && !ownPreviewDatabase) {
  console.log(`Vorschau-Build (VERCEL_ENV=${env}): Migrationen werden übersprungen.`);
  process.exit(0);
}
if (ownPreviewDatabase) console.log("Vorschau mit eigener Test-Datenbank: Migrationen laufen gegen TEST_DATABASE_URL.");

const result = spawnSync("npx", ["prisma", "migrate", "deploy"], {
  stdio: "inherit",
  shell: true,
  env: ownPreviewDatabase ? { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL } : process.env,
});
process.exit(result.status ?? 1);
