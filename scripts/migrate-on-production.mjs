// Fuehrt die Datenbank-Migrationen beim Build aus:
// - Produktion sowie ausserhalb von Vercel (CI, lokal): auf DATABASE_URL, wie gewohnt.
// - Vorschau-Builds (Branches und offene Pull Requests) mit PREVIEW_OWN_DATABASE=1: auf der
//   eigenen Test-Datenbank (siehe scripts/database-url.mjs).
// - Vorschau-Builds ohne eigene Datenbank: gar nicht. Die teilen sich sonst die echte Datenbank,
//   und noch nicht freigegebene Migrationen wuerden schon vor dem Merge dort angewendet.
import { spawnSync } from "node:child_process";

import { previewDatabaseUrl } from "./database-url.mjs";

const vercelEnv = process.env.VERCEL_ENV;
const previewUrl = previewDatabaseUrl();

if (vercelEnv && vercelEnv !== "production" && !previewUrl) {
  console.log(`Vorschau-Build (VERCEL_ENV=${vercelEnv}) ohne eigene Datenbank: Migrationen werden übersprungen.`);
  process.exit(0);
}

const env = previewUrl ? { ...process.env, DATABASE_URL: previewUrl } : process.env;
if (previewUrl) console.log("Vorschau-Build mit eigener Datenbank: Migrationen laufen auf der Test-Datenbank.");

const result = spawnSync("npx", ["prisma", "migrate", "deploy"], { stdio: "inherit", shell: true, env });
process.exit(result.status ?? 1);
