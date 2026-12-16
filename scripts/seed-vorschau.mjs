// Bringt die Test-Datenbank der Vorschauen auf den Stand der Migrationen und legt die
// Beispielkonten und -kurse aus prisma/seed.ts an (vorhandene Daten bleiben).
//
// Aufruf: TEST_DATABASE_URL (geheim, aus Vercel) in die lokale .env eintragen, dann
//   npm run seed:vorschau
// Die echte Datenbank wird dabei nie beruehrt.
import { spawnSync } from "node:child_process";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  console.error("TEST_DATABASE_URL fehlt in der .env (Adresse der Test-Datenbank aus Vercel).");
  process.exit(1);
}

const env = { ...process.env, DATABASE_URL: url, SEED_VORSCHAU: "1" };
for (const args of [["prisma", "migrate", "deploy"], ["tsx", "prisma/seed.ts"]]) {
  const result = spawnSync("npx", args, { stdio: "inherit", shell: true, env });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
