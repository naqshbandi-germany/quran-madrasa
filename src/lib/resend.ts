import { Resend } from "resend";

import { htmlToText } from "@/lib/email-render";

// Lazy statt eager erzeugt, siehe Kommentar in src/lib/stripe.ts.
let resendInstance: Resend | null = null;

export function getResend() {
  if (!resendInstance) {
    if (!process.env.RESEND_API_KEY) {
      throw new Error("RESEND_API_KEY ist nicht gesetzt (siehe .env.example)");
    }
    resendInstance = new Resend(process.env.RESEND_API_KEY);
  }
  return resendInstance;
}

// Absender aus einer Umgebungsvariable: Anfuehrungszeichen am Rand und Leerzeichen werden
// entfernt. Passt der Wert danach nicht zu "adresse@domain" oder "Name <adresse@domain>", gilt er
// als nicht gesetzt (mit Hinweis im Log), damit der Versand nicht am Format scheitert.
function cleanSender(value: string | undefined) {
  const cleaned = (value ?? "").trim().replace(/^["'“„]+|["'”“]+$/g, "").trim();
  if (!cleaned) return "";
  const valid = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(cleaned) || /^[^<>]+ <[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>$/.test(cleaned);
  if (!valid) {
    console.error(`Ungültiger Absender in der Umgebung ("${cleaned}"), es gilt der Standard-Absender.`);
    return "";
  }
  return cleaned;
}

// z.B. "Islam unter Freunden <meeting@islamunterfreunden.de>" - die Domain muss bei
// Resend verifiziert sein (siehe README).
export const EMAIL_FROM = cleanSender(process.env.RESEND_FROM_EMAIL) || "onboarding@resend.dev";

// Eigener Absender fuer Kursmaterial-Mails vom Lehrer an die Kursteilnehmer, getrennt
// von EMAIL_FROM (automatische Sitzungs-Erinnerungen), damit Schueler beide Arten von
// Mails unterscheiden koennen. Faellt auf EMAIL_FROM zurueck, falls nicht gesetzt.
export const MATERIAL_EMAIL_FROM = cleanSender(process.env.RESEND_MATERIAL_FROM_EMAIL) || EMAIL_FROM;

type OutgoingEmail = {
  from: string;
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
  // z. B. List-Unsubscribe (siehe src/lib/email-optout.ts)
  headers?: Record<string, string>;
  attachments?: { filename: string; content: Buffer }[];
};

// Ohne RESEND_API_KEY werden lokal und in Vercel-Vorschauen (Branches, Pull Requests) keine Mails
// verschickt, sondern nur ins Log geschrieben. In Vercel deshalb RESEND_API_KEY nur fuer
// "Production" setzen, damit aus Vorschauen nie Mails an echte Personen gehen. In Produktion
// fuehrt ein fehlender Schluessel weiterhin zu einem Fehler.
export function emailSendingDisabled() {
  if (process.env.RESEND_API_KEY) return false;
  return process.env.NODE_ENV !== "production" || process.env.VERCEL_ENV === "preview";
}

// Verschickt eine E-Mail ueber Resend und wirft bei einem Fehler. Ist der Versand abgeschaltet
// (siehe emailSendingDisabled), wird die Mail nur ins Log geschrieben.
export async function deliverEmail(email: OutgoingEmail) {
  if (emailSendingDisabled()) {
    const files = (email.attachments ?? []).map((a) => `${a.filename} (${a.content.length} B)`);
    console.log(
      `[E-Mail nicht gesendet, kein RESEND_API_KEY] an ${email.to}: ${email.subject}`,
      files,
      `\n${htmlToText(email.html)}\n`,
    );
    return;
  }
  const { error } = await getResend().emails.send(email);
  if (error) throw new Error(error.message);
}
