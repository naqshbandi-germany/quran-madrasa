import Link from "next/link";

import { OrnamentDivider } from "@/components/ornament";
import { formatPrice } from "@/lib/course-labels";
import { openSupportPortal } from "@/lib/support-actions";
import { findMembershipByToken } from "@/lib/support-membership";

export const metadata = { title: "Förderung verwalten", robots: { index: false } };
export const dynamic = "force-dynamic";

function date(value: Date | null) {
  return value
    ? value.toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin" })
    : null;
}

// Persoenlicher Link aus der Mail: Stand der Foerdermitgliedschaft und Weg ins Stripe-Kundenportal.
export default async function ManageSupportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const membership = await findMembershipByToken(token);

  if (!membership) {
    return (
      <div className="max-w-2xl space-y-4">
        <h1 className="text-3xl font-semibold text-azure-800">Link nicht gültig</h1>
        <p className="text-brand-900">
          Dieser Link zum Verwalten ist nicht (mehr) gültig, zum Beispiel weil inzwischen ein neuer angefordert wurde.{" "}
          <Link href="/foerdern" className="font-medium text-azure-800 underline">
            Neuen Link anfordern
          </Link>
        </p>
      </div>
    );
  }

  const status =
    membership.status === "CANCELED"
      ? "beendet"
      : membership.cancelAtPeriodEnd
        ? `gekündigt, läuft bis ${date(membership.currentPeriodEnd)}`
        : membership.status === "PAST_DUE"
          ? "Zahlung offen, bitte Zahlungsart prüfen"
          : "aktiv";

  return (
    <div className="space-y-6">
      <section>
        <p className="text-xs uppercase tracking-[0.18em] text-azure-700">Fördermitgliedschaft</p>
        <h1 className="mt-1 text-3xl font-semibold text-azure-800">
          Salam alaykum{membership.name ? ` ${membership.name}` : ""}!
        </h1>
        <OrnamentDivider className="mt-3" />
      </section>
      <dl className="grid max-w-xl grid-cols-[auto_1fr] gap-x-6 gap-y-2 border border-gold-400/40 bg-white p-5 text-brand-900">
        <dt className="text-brand-900/70">Beitrag</dt>
        <dd className="font-semibold">{formatPrice(membership.amountCents, "eur")} im Monat</dd>
        <dt className="text-brand-900/70">Status</dt>
        <dd>{status}</dd>
        {membership.status !== "CANCELED" && !membership.cancelAtPeriodEnd && membership.currentPeriodEnd && (
          <>
            <dt className="text-brand-900/70">Nächste Zahlung</dt>
            <dd>{date(membership.currentPeriodEnd)}</dd>
          </>
        )}
        <dt className="text-brand-900/70">Seit</dt>
        <dd>{date(membership.createdAt)}</dd>
      </dl>
      {membership.status !== "CANCELED" ? (
        <form action={openSupportPortal} className="max-w-xl space-y-2">
          <input type="hidden" name="token" value={token} />
          <p className="text-sm text-brand-900/80">
            Zahlungsart ändern, Rechnungen ansehen oder die Förderung beenden kannst du im sicheren Kundenportal von
            Stripe. Einen anderen Betrag wählst du, indem du die Förderung beendest und{" "}
            <Link href="/foerdern" className="font-medium text-azure-800 underline">
              neu abschließt
            </Link>
            .
          </p>
          <button type="submit" className="btn-primary btn-display h-12 px-6">
            Zum Kundenportal
          </button>
        </form>
      ) : (
        <p className="max-w-xl text-brand-900">
          Danke für deine Unterstützung! Du kannst jederzeit{" "}
          <Link href="/foerdern" className="font-medium text-azure-800 underline">
            wieder Fördermitglied werden
          </Link>
          .
        </p>
      )}
    </div>
  );
}
