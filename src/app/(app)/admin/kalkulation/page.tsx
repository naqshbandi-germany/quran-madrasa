import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { PageHeader } from "@/components/page-header";
import { normalizeInput, type CalcInput } from "@/lib/calculation";
import { fundOverview } from "@/lib/fund";
import { prisma } from "@/lib/prisma";

import { Calculator } from "./calculator";

export const metadata = { title: "Kalkulation" };
export const dynamic = "force-dynamic";

// Kalkulation (nur Admins): Simulation mit drei Kursarten (Quran-Kurse, Wissenskurse, Einzelunterricht)
// und einer Spanne der Kurse pro Jahr; ergibt einen empfohlenen Preis pro Platz als Spanne.
// Die Annahmen speichert der Admin hier (CalculationScenario); nur die Foerderung wird beim ersten
// Mal aus dem Foerdertopf vorbelegt. Der Familienpreis ist nicht Teil der Simulation.
export default async function CalculationPage() {
  const session = await auth();
  if (session?.user.role !== "ADMIN") redirect("/dashboard");

  const [saved, fund] = await Promise.all([
    prisma.calculationScenario.findUnique({ where: { id: "main" } }),
    fundOverview(),
  ]);

  // Auch ein Stand im alten Format (Einzelkurse) wird uebernommen: Fixkosten und Gebuehren bleiben.
  const stored = normalizeInput(saved?.data);
  const initial: CalcInput = {
    ...stored,
    supportCents: saved ? stored.supportCents : fund.support.monthlyCents,
    sadaqaCents: saved ? stored.sadaqaCents : fund.sadaqa.monthlyCents,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kalkulation"
        description="Welcher Preis pro Platz deckt die Kosten? Für Quran-Kurse, Wissenskurse und Einzelunterricht schätzen, wie viele Kurse in einem schlechten und in einem guten Jahr zustande kommen, und die empfohlene Preisspanne sofort sehen. Der Familienpreis der Kinderkurse ist nicht Teil der Simulation. Nur für Admins; Änderungen gelten erst nach „Speichern“ als gemeinsamer Stand, an den echten Preisen ändert sich nichts."
      />
      <Calculator
        initial={initial}
        liveFunding={{ supportCents: fund.support.monthlyCents, sadaqaCents: fund.sadaqa.monthlyCents }}
        savedAt={saved?.updatedAt.toISOString() ?? null}
      />
    </div>
  );
}
