import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { PageHeader } from "@/components/page-header";
import { hasStoredQuranFamily, normalizeInput, type CalcInput, type FamilyTiers } from "@/lib/calculation";
import { loadFamilyTiers } from "@/lib/family-pricing";
import { familyTotalCents } from "@/lib/family-tiers";
import { fundOverview } from "@/lib/fund";
import { prisma } from "@/lib/prisma";

import { Calculator } from "./calculator";

export const metadata = { title: "Kalkulation" };
export const dynamic = "force-dynamic";

// Kalkulation (nur Admins), preisorientiert: Eingabe sind die Preise (Einzelpreis, Familienstaffel fuer
// Quran- und Wissenskurse, Madrasa-Paket), Ergebnis die noetigen Teilnehmer je Kurs (Break-even) mit
// einer Spanne schlechtes/gutes Jahr. Die Annahmen speichert der Admin hier
// (CalculationScenario); Foerderung und Staffel des Quran-Familienpreises (Stripe) werden vorbelegt,
// solange dafuer nichts gespeichert ist; die Staffel ist danach frei ueberschreibbar.
export default async function CalculationPage() {
  const session = await auth();
  if (session?.user.role !== "ADMIN") redirect("/dashboard");

  const [saved, fund, familyCourse] = await Promise.all([
    prisma.calculationScenario.findUnique({ where: { id: "main" } }),
    fundOverview(),
    prisma.course.findFirst({
      where: { isPublished: true, familyPricing: true, stripePriceId: { not: null } },
      orderBy: { title: "asc" },
      select: { stripePriceId: true },
    }),
  ]);

  // Staffel des Familienpreises aus Stripe (gemeinsamer Preis aller Familienpreis-Kurse = Quran-Kurse)
  const tiers = familyCourse?.stripePriceId ? await loadFamilyTiers(familyCourse.stripePriceId) : null;
  const liveTiers = tiers
    ? ([1, 2, 3, 4].map((n) => familyTotalCents(tiers, n) - familyTotalCents(tiers, n - 1)) as FamilyTiers)
    : null;

  // Auch ein Stand in einem aelteren Format wird uebernommen (siehe normalizeInput).
  const stored = normalizeInput(saved?.data);
  const prefillTiers = liveTiers && !hasStoredQuranFamily(saved?.data);
  const initial: CalcInput = {
    ...stored,
    family: prefillTiers
      ? { ...stored.family, quran: { ...stored.family.quran, enabled: true, tierCents: liveTiers } }
      : stored.family,
    supportCents: saved ? stored.supportCents : fund.support.monthlyCents,
    sadaqaCents: saved ? stored.sadaqaCents : fund.sadaqa.monthlyCents,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kalkulation"
        description="Wie viele Teilnehmer braucht ein Kurs, damit unsere Preise die Kosten decken? Preise eintragen (Einzelpreis, Familienstaffel für Quran- und Wissenskurse, Madrasa-Paket), dazu schätzen, wie viele Kurse in einem schlechten und in einem guten Jahr zustande kommen, und die nötigen Teilnehmer je Kurs sofort sehen. Nur für Admins; Änderungen gelten erst nach „Speichern“ als gemeinsamer Stand, an den echten Preisen ändert sich nichts."
      />
      <Calculator
        initial={initial}
        liveTiers={liveTiers}
        liveFunding={{ supportCents: fund.support.monthlyCents, sadaqaCents: fund.sadaqa.monthlyCents }}
        savedAt={saved?.updatedAt.toISOString() ?? null}
      />
    </div>
  );
}
