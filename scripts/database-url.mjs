// Welche Datenbank ein Vorschau-Build von Vercel (Branch oder offener Pull Request) nutzt.
//
// Ohne weitere Einstellung teilen sich Vorschauen die echte Datenbank (DATABASE_URL). Dann
// duerfen dort keine Migrationen laufen, und Vorschauen mit neuen Tabellen oder Spalten
// funktionieren nicht. Ist in Vercel nur fuer die Umgebung "Preview" PREVIEW_OWN_DATABASE=1
// gesetzt, nutzen Vorschauen stattdessen die Test-Datenbank aus TEST_DATABASE_URL (bzw.
// TEST_POSTGRES_URL), und die Migrationen laufen dort.
//
// Sicherungen: In Produktion (VERCEL_ENV=production) und ausserhalb von Vercel (lokal, CI) hat
// PREVIEW_OWN_DATABASE keine Wirkung. Fehlt die Test-Adresse, bricht der Build ab, statt still
// auf die echte Datenbank auszuweichen.

export function wantsPreviewDatabase(env = process.env) {
  return env.VERCEL_ENV === "preview" && env.PREVIEW_OWN_DATABASE === "1";
}

export function previewDatabaseUrl(env = process.env) {
  if (!wantsPreviewDatabase(env)) return undefined;
  const url = env.TEST_DATABASE_URL || env.TEST_POSTGRES_URL;
  if (!url) {
    throw new Error(
      "PREVIEW_OWN_DATABASE=1, aber TEST_DATABASE_URL fehlt. In Vercel die Test-Datenbank mit der " +
        "Umgebung Preview verbinden (Präfix TEST_) oder PREVIEW_OWN_DATABASE entfernen.",
    );
  }
  if (url === env.DATABASE_URL) {
    throw new Error("TEST_DATABASE_URL ist gleich DATABASE_URL. Die Vorschau braucht eine eigene Datenbank.");
  }
  return url;
}
