import { OrnamentDivider } from "@/components/ornament";
import { SUPPORT_MAX_CENTS, SUPPORT_MIN_CENTS, SUPPORT_TIERS_CENTS, supportProductId } from "@/lib/fund";
import { SITE_NAME } from "@/lib/site";

import { ResendLinkForm, SupportForm } from "./support-form";

export const metadata = { title: "Fördermitglied werden" };

// Liest die Umgebung (Stripe-Produkt) zur Laufzeit.
export const dynamic = "force-dynamic";

export default async function SupportPage({
  searchParams,
}: {
  searchParams: Promise<{ abgebrochen?: string; link?: string }>;
}) {
  const { abgebrochen, link } = await searchParams;
  const available = Boolean(supportProductId());

  return (
    <div className="space-y-8">
      <section>
        <p className="text-xs uppercase tracking-[0.18em] text-azure-700">Fördermitgliedschaft</p>
        <h1 className="mt-1 text-4xl font-semibold text-azure-800">Fördermitglied werden</h1>
        <OrnamentDivider className="mt-3" />
      </section>

      <div className="max-w-3xl space-y-4 text-brand-900">
        <p>
          Bei {SITE_NAME} soll niemand vom Quran- und Islamunterricht ausgeschlossen sein, nur weil das Geld knapp
          ist. Mit einem monatlichen Beitrag deiner Wahl unterstützt du unseren gemeinsamen <strong>Fördertopf</strong>.
          Daraus vergeben unsere Lehrkräfte kostenlose oder vergünstigte Plätze an Kinder und Erwachsene aus Familien
          mit wenig Geld, nach persönlicher Absprache und ohne dass jemand davon erfährt.
        </p>
        <p>
          Wer sein Kind oder sich selbst zu einem Kurs anmeldet, kann dort außerdem einen weiteren Platz als{" "}
          <strong>Sadaqa</strong> verschenken. Auch diese Plätze fließen in denselben Topf.
        </p>
      </div>

      <div className="max-w-3xl space-y-4">
        {abgebrochen && (
          <p role="status" className="border border-azure-200 bg-azure-50 p-3 text-sm text-azure-900">
            Die Zahlung wurde abgebrochen, es wurde nichts abgebucht. Du kannst es jederzeit noch einmal versuchen.
          </p>
        )}
        {link === "ungueltig" && (
          <p role="alert" className="border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            Dieser Link zum Verwalten ist nicht mehr gültig. Unten kannst du einen neuen anfordern.
          </p>
        )}
        {available ? (
          <SupportForm tiers={SUPPORT_TIERS_CENTS} minCents={SUPPORT_MIN_CENTS} maxCents={SUPPORT_MAX_CENTS} />
        ) : (
          <p className="border border-brand-200 bg-white p-5 text-brand-900">
            Die Fördermitgliedschaft ist bald hier möglich. Bis dahin freuen wir uns über eine Nachricht über die{" "}
            <a href="/kontakt" className="font-medium text-azure-800 underline">
              Kontaktseite
            </a>
            .
          </p>
        )}
      </div>

      <section className="max-w-3xl space-y-2 border-t border-brand-200 pt-6">
        <h2 className="text-xl font-semibold text-azure-800">Schon Fördermitglied?</h2>
        <p className="text-sm text-brand-900/80">
          Über den persönlichen Link aus deiner Bestätigungsmail kannst du den Betrag ansehen, die Zahlungsart ändern
          oder die Förderung beenden. Mail nicht mehr da? Dann schicken wir dir einen neuen Link.
        </p>
        <ResendLinkForm />
      </section>
    </div>
  );
}
