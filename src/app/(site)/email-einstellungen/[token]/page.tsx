import type { Metadata } from "next";
import Link from "next/link";

import { EmailSettingsForm } from "@/components/email-settings-form";
import { findEmailSettings, preferenceView } from "@/lib/email-optout";
import { categoryLabel, isOptOutCategory } from "@/lib/email-optout-types";
import { setSingleEmailPreference } from "@/lib/email-settings-actions";

// Persoenlicher Link "Abmelden" bzw. "E-Mail-Einstellungen verwalten" unter jeder abbestellbaren
// Mail (ohne Login). Abgemeldet wird erst per Knopf, nicht schon beim Oeffnen: Virenscanner und
// Mailprogramme rufen Links oft vorab auf. Nicht zwischenspeichern und nicht indexieren.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "E-Mail-Einstellungen", robots: { index: false, follow: false } };

export default async function EmailSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ abmelden?: string }>;
}) {
  const { token } = await params;
  const { abmelden } = await searchParams;
  const row = await findEmailSettings(token);

  if (!row) {
    return (
      <div className="mx-auto max-w-md space-y-3">
        <h1 className="text-3xl font-semibold text-azure-800">Link ungültig</h1>
        <p className="text-brand-900/80">
          Dieser Link ist unvollständig. Bitte nutze den Link „E-Mail-Einstellungen verwalten“ aus einer aktuellen E-Mail
          oder melde dich an und öffne „Mein Konto“.
        </p>
        <Link href="/" className="font-medium text-azure-800 underline">
          Zur Startseite
        </Link>
      </div>
    );
  }

  const view = await preferenceView(row);
  const category = abmelden && isOptOutCategory(abmelden) && abmelden in view.wanted ? abmelden : null;
  const subscribed = category ? view.wanted[category] : false;

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div>
        <p className="text-xs uppercase tracking-[0.18em] text-azure-700">E-Mail-Einstellungen</p>
        <h1 className="mt-1 text-3xl font-semibold text-azure-800">Welche E-Mails möchtest du bekommen?</h1>
        <p className="mt-2 text-brand-900/80">
          Einstellungen für <span className="font-medium">{row.email}</span>. Wichtige Mails zu deinem Konto, zu
          Zahlungen und zu Änderungen an deinem Kurs (z. B. eine abgesagte Stunde) bekommst du immer.
        </p>
      </div>

      {category && (
        <section aria-live="polite" className="space-y-3 border border-gold-400/60 bg-gold-400/10 p-5">
          {subscribed ? (
            <>
              <p className="text-brand-900">
                Möchtest du <span className="font-medium">„{categoryLabel(category)}“</span> nicht mehr per E-Mail
                bekommen?
              </p>
              <form action={setSingleEmailPreference}>
                <input type="hidden" name="token" value={token} />
                <input type="hidden" name="category" value={category} />
                <input type="hidden" name="wanted" value="0" />
                <button type="submit" className="btn-primary px-4 py-2">
                  Abmelden
                </button>
              </form>
            </>
          ) : (
            <>
              <p className="text-brand-900">
                Du bist abgemeldet: <span className="font-medium">„{categoryLabel(category)}“</span> bekommst du nicht
                mehr per E-Mail.
              </p>
              <form action={setSingleEmailPreference}>
                <input type="hidden" name="token" value={token} />
                <input type="hidden" name="category" value={category} />
                <input type="hidden" name="wanted" value="1" />
                <button type="submit" className="text-sm font-medium text-azure-800 underline">
                  Doch wieder bekommen
                </button>
              </form>
            </>
          )}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-azure-800">Alle Einstellungen</h2>
        {/* key: nach "Abmelden" bzw. "Doch wieder bekommen" mit dem neuen Stand neu aufbauen */}
        <EmailSettingsForm key={category ? String(subscribed) : "form"} token={token} groups={view.groups} wanted={view.wanted} />
      </section>
    </div>
  );
}
