import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { PageHeader } from "@/components/page-header";
import { EMPTY_INPUT, hoursPerMonthFromSlots, type CalcCourse, type CalcInput } from "@/lib/calculation";
import { loadFamilyTiers } from "@/lib/family-pricing";
import { familyTotalCents } from "@/lib/family-tiers";
import { fundOverview } from "@/lib/fund";
import { callName } from "@/lib/names";
import { prisma } from "@/lib/prisma";

import { Calculator, type LiveCourse } from "./calculator";

export const metadata = { title: "Kalkulation" };
export const dynamic = "force-dynamic";

// Kalkulation (nur Admins): Preise, Kosten und Teilnehmerzahlen je Kurs, Foerderung und Fixkosten.
// Live-Daten (Kurse, Preise, Teilnehmer, Foerdertopf) kommen aus der Datenbank bzw. Stripe; die
// Annahmen (Stundensaetze, Fixkosten, geplante Teilnehmer ...) speichert der Admin hier.
export default async function CalculationPage() {
  const session = await auth();
  if (session?.user.role !== "ADMIN") redirect("/dashboard");

  const [courses, saved, fund] = await Promise.all([
    prisma.course.findMany({
      where: { isPublished: true },
      orderBy: { title: "asc" },
      include: {
        teacher: { select: { name: true, muslimName: true } },
        scheduleSlots: { select: { startTime: true, endTime: true } },
        _count: { select: { enrollments: true } },
        enrollments: { where: { fundGrantId: { not: null } }, select: { id: true } },
      },
    }),
    prisma.calculationScenario.findUnique({ where: { id: "main" } }),
    fundOverview(),
  ]);

  // Staffel des Familienpreises aus Stripe (gemeinsamer Preis aller Familienpreis-Kurse)
  const familyPriceId = courses.find((c) => c.familyPricing && c.stripePriceId)?.stripePriceId ?? null;
  const tiers = familyPriceId ? await loadFamilyTiers(familyPriceId) : null;
  const liveTiers = tiers
    ? ([1, 2, 3, 4].map((n) => familyTotalCents(tiers, n) - familyTotalCents(tiers, n - 1)) as CalcInput["familyTierCents"])
    : null;

  const live: LiveCourse[] = courses.map((c) => ({
    courseId: c.id,
    title: c.title,
    teacher: callName(c.teacher),
    family: c.familyPricing,
    priceCents: c.priceCents,
    hoursPerMonth: hoursPerMonthFromSlots(c.scheduleSlots),
    participants: c._count.enrollments,
    fundedPlaces: c.enrollments.length,
    maxParticipants: c.maxParticipants,
    hidden: c.isHidden,
  }));

  const stored = { ...EMPTY_INPUT, ...((saved?.data ?? {}) as Partial<CalcInput>) };
  // Gespeicherte Annahmen mit den aktuellen Kursen zusammenfuehren: neue Kurse mit Live-Werten,
  // nur geplante Kurse (ohne courseId) aus dem gespeicherten Stand.
  const byId = new Map(stored.courses.filter((c) => c.courseId).map((c) => [c.courseId, c]));
  const merged: CalcCourse[] = [
    ...live.map((c) => {
      const s = byId.get(c.courseId);
      return {
        courseId: c.courseId,
        title: c.title,
        family: c.family,
        priceCents: s?.priceCents ?? c.priceCents,
        teacherRateCents: s?.teacherRateCents ?? 0,
        hoursPerMonth: s?.hoursPerMonth ?? c.hoursPerMonth,
        participants: s?.participants ?? c.participants,
        fundedPlaces: s?.fundedPlaces ?? c.fundedPlaces,
        maxParticipants: c.maxParticipants,
        active: s?.active ?? true,
      };
    }),
    ...stored.courses.filter((c) => !c.courseId),
  ];
  const initial: CalcInput = {
    ...stored,
    familyTierCents: saved ? stored.familyTierCents : (liveTiers ?? stored.familyTierCents),
    supportCents: saved ? stored.supportCents : fund.support.monthlyCents,
    sadaqaCents: saved ? stored.sadaqaCents : fund.sadaqa.monthlyCents,
    courses: merged,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kalkulation"
        description="Trägt sich das Projekt? Preise, Kosten und Teilnehmerzahlen ändern und sofort sehen, wo es ausgeglichen werden muss. Nur für Admins. Änderungen gelten erst nach „Speichern“ als gemeinsamer Stand, an den echten Preisen ändert sich nichts."
      />
      <Calculator
        initial={initial}
        live={live}
        liveTiers={liveTiers}
        liveFunding={{ supportCents: fund.support.monthlyCents, sadaqaCents: fund.sadaqa.monthlyCents }}
        savedAt={saved?.updatedAt.toISOString() ?? null}
      />
    </div>
  );
}
