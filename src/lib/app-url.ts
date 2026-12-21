// "||" statt "??": eine leer gesetzte NEXT_PUBLIC_APP_URL (z.B. versehentlich
// mit leerem Wert gespeichert) soll ebenfalls auf den Fallback zurückfallen,
// nicht nur ein fehlendes/undefined env var.
//
// In Vercel-Vorschauen zeigt NEXT_PUBLIC_APP_URL meist auf die Live-Seite. Links in Mails
// (z. B. „Passwort zurücksetzen“, im Log der Vorschau) und Weiterleitungen sollen dort aber in der
// Vorschau bleiben, deren Datenbank die Tokens kennt. Deshalb gilt dort die feste Branch-Adresse
// von Vercel (nur serverseitig verfügbar).
export function getAppUrl() {
  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_BRANCH_URL) {
    return `https://${process.env.VERCEL_BRANCH_URL}`;
  }
  return process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
}
