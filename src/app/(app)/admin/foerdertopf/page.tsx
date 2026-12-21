import Link from "next/link";
import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { ACTION_BUTTON, PageHeader } from "@/components/page-header";
import { formatPrice } from "@/lib/course-labels";
import { fundOverview } from "@/lib/fund";
import { callName, fullName } from "@/lib/names";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Fördertopf" };
export const dynamic = "force-dynamic";

const euro = (cents: number) => formatPrice(cents, "eur");

function date(value: Date | null | undefined) {
  return value ? new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin" }).format(value) : "–";
}

const STATUS_LABEL = {
  offen: "Einladung offen",
  abgelaufen: "Einladung abgelaufen",
  aktiv: "aktiv",
  beendet: "beendet",
} as const;

const STATUS_CLASS = {
  offen: "bg-azure-50 text-azure-800",
  abgelaufen: "bg-brand-100 text-brand-700",
  aktiv: "bg-green-50 text-green-800",
  beendet: "bg-brand-100 text-brand-700",
} as const;

function Tile({ label, value, detail, strong = false }: { label: string; value: string; detail?: string; strong?: boolean }) {
  return (
    <div className={`border p-4 ${strong ? "border-brass bg-white" : "border-gold-400/40 bg-white"}`}>
      <p className="text-sm text-brand-700">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${strong ? "text-azure-800" : "text-brand-900"}`}>{value}</p>
      {detail && <p className="mt-1 text-xs text-brand-600">{detail}</p>}
    </div>
  );
}

// Foerdertopf (nur Admins): Sadaqa-Plaetze und Foerderbeitraege, vergebene Plaetze und Saldo.
// Wer einen Sadaqa-Platz verschenkt, erscheint hier nur als Zahl (anonym).
export default async function FundPage() {
  const session = await auth();
  if (session?.user.role !== "ADMIN") redirect("/dashboard");

  const [overview, members] = await Promise.all([
    fundOverview(),
    prisma.supportMembership.findMany({ where: { status: { not: "INCOMPLETE" } }, orderBy: { createdAt: "desc" } }),
  ]);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Fördertopf"
        description="Sadaqa-Plätze aus der Kursanmeldung und Beiträge der Fördermitglieder fließen in einen gemeinsamen Topf. Daraus vergeben Lehrkräfte und Admins kostenlose oder vergünstigte Plätze, nach persönlicher Absprache."
        actions={
          <Link href="/teacher/schueler/einladen?foerdertopf=1" className={ACTION_BUTTON}>
            Platz vergeben
          </Link>
        }
      />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-azure-800">Pro Monat</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Tile
            label="Zugesagt"
            value={euro(overview.pledgedMonthlyCents)}
            detail={`${overview.sadaqa.places} Sadaqa-${overview.sadaqa.places === 1 ? "Platz" : "Plätze"} (${euro(overview.sadaqa.monthlyCents)}), ${overview.support.members} ${overview.support.members === 1 ? "Fördermitglied" : "Fördermitglieder"} (${euro(overview.support.monthlyCents)})`}
          />
          <Tile label="Vergeben" value={euro(overview.grantedMonthlyCents)} detail="Wert der belegten Plätze aus dem Topf" />
          <Tile
            label="Reserviert"
            value={euro(overview.reservedMonthlyCents)}
            detail="Offene Einladungen, noch nicht eingelöst"
          />
          <Tile
            label="Noch frei"
            value={euro(overview.availableMonthlyCents)}
            detail={overview.availableMonthlyCents < 0 ? "Mehr vergeben als zugesagt" : "Zugesagt minus vergeben und reserviert"}
            strong
          />
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-azure-800">Seit Start</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Tile
            label="Eingänge"
            value={euro(overview.income.totalCents)}
            detail={`Sadaqa ${euro(overview.income.sadaqaCents)}, Förderbeiträge ${euro(overview.income.supportCents)} (bezahlte Rechnungen)`}
          />
          <Tile
            label="Verbraucht (geschätzt)"
            value={euro(overview.spentCents)}
            detail="Wert der vergebenen Plätze je angefangenem Monat"
          />
          <Tile label="Saldo" value={euro(overview.balanceCents)} strong />
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-azure-800">Vergebene Plätze</h2>
        {overview.grants.length === 0 ? (
          <p className="text-sm text-brand-700">
            Noch keine Plätze vergeben. Das geht unter „Schüler einladen“ mit der Option „Platz aus dem Fördertopf“.
          </p>
        ) : (
          <div className="overflow-x-auto border border-gold-400/40 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-brand-200 bg-brand-50 text-brand-700">
                <tr>
                  <th className="px-3 py-2 font-medium">Kurs</th>
                  <th className="px-3 py-2 font-medium">Für</th>
                  <th className="px-3 py-2 font-medium">Art</th>
                  <th className="px-3 py-2 font-medium">Wert / Monat</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Vergeben</th>
                  <th className="px-3 py-2 font-medium">Notiz</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-100">
                {overview.grants.map((grant) => {
                  const names = grant.enrollments.map((e) => fullName(e.participant));
                  const who =
                    names.length > 0
                      ? names.join(", ")
                      : grant.invitation?.name || grant.invitation?.email || "Link ohne Namen";
                  return (
                    <tr key={grant.id} className="align-top">
                      <td className="px-3 py-2">
                        <Link href={`/teacher/courses/${grant.course.id}`} className="text-azure-800 underline">
                          {grant.course.title}
                        </Link>
                      </td>
                      <td className="px-3 py-2">{who}</td>
                      <td className="px-3 py-2">
                        {grant.ownShareCents > 0 ? `Eigenanteil ${euro(grant.ownShareCents)}` : "kostenlos"}
                      </td>
                      <td className="px-3 py-2">
                        {euro(grant.valueCents)}
                        {grant.places > 1 && ` × ${grant.places}`}
                      </td>
                      <td className="px-3 py-2">
                        <span className={`inline-block px-2 py-0.5 text-xs ${STATUS_CLASS[grant.status]}`}>
                          {STATUS_LABEL[grant.status]}
                        </span>
                        {grant.redeemedAt && (
                          <span className="block text-xs text-brand-600">
                            seit {date(grant.redeemedAt)}
                            {grant.endedAt && ` bis ${date(grant.endedAt)}`}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {date(grant.createdAt)}
                        {grant.grantedBy && <span className="block text-xs text-brand-600">von {callName(grant.grantedBy)}</span>}
                      </td>
                      <td className="max-w-xs px-3 py-2 text-brand-700">{grant.note || "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-azure-800">Fördermitglieder</h2>
        <p className="text-sm text-brand-700">
          Monatliche Förderung über{" "}
          <Link href="/foerdern" className="text-azure-800 underline">
            /foerdern
          </Link>
          , ohne Konto. Kündigen und Zahlungsart ändern die Mitglieder selbst über ihren persönlichen Link.
        </p>
        {members.length === 0 ? (
          <p className="text-sm text-brand-700">Noch keine Fördermitglieder.</p>
        ) : (
          <div className="overflow-x-auto border border-gold-400/40 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-brand-200 bg-brand-50 text-brand-700">
                <tr>
                  <th className="px-3 py-2 font-medium">Name</th>
                  <th className="px-3 py-2 font-medium">E-Mail</th>
                  <th className="px-3 py-2 font-medium">Beitrag</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Seit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-100">
                {members.map((m) => (
                  <tr key={m.id}>
                    <td className="px-3 py-2">{m.name ?? "–"}</td>
                    <td className="px-3 py-2">{m.email}</td>
                    <td className="px-3 py-2">{euro(m.amountCents)} / Monat</td>
                    <td className="px-3 py-2">
                      {m.status === "CANCELED"
                        ? "beendet"
                        : m.cancelAtPeriodEnd
                          ? `gekündigt zum ${date(m.currentPeriodEnd)}`
                          : m.status === "PAST_DUE"
                            ? "Zahlung offen"
                            : "aktiv"}
                    </td>
                    <td className="px-3 py-2">{date(m.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
