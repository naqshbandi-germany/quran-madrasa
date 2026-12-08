// Kalkulation (Admin-Bereich /admin/kalkulation): Traegt sich das Projekt bei den aktuellen Preisen?
// Rechnet im Browser, damit man an Preisen, Teilnehmerzahlen und Kosten schrauben und das
// Ergebnis sofort sehen kann. Darf deshalb nichts Serverseitiges importieren.
//
// Alle Betraege in Cent pro Monat. Die eigentlichen Zahlen (Stundensaetze, Fixkosten usw.) stehen
// nicht im Code (das Repo ist oeffentlich), sondern werden im Admin-Bereich eingetragen und in der
// Datenbank gespeichert (CalculationScenario).

export const WEEKS_PER_MONTH = 52 / 12;

export type CalcCourse = {
  // Kurs aus der Datenbank; leer bei einem nur geplanten Kurs
  courseId: string | null;
  title: string;
  // Familienpreis (gestaffelt, Durchschnitt nach Familienmix) oder fester Preis pro Platz
  family: boolean;
  priceCents: number;
  teacherRateCents: number; // pro Stunde
  hoursPerMonth: number;
  participants: number; // geplante Teilnehmer (inklusive Plaetze aus dem Foerdertopf)
  fundedPlaces: number; // davon kostenlos aus dem Foerdertopf (zahlen nicht selbst)
  maxParticipants: number | null;
  active: boolean; // in die Rechnung einbeziehen
};

export type CalcInput = {
  courses: CalcCourse[];
  fixedCosts: { label: string; cents: number }[];
  // Zahlungsgebuehren (z. B. Stripe): Prozent vom Betrag plus fester Betrag je Zahlung
  feePercent: number;
  feeFixedCents: number;
  // Familienpreis: Betrag fuer den 1., 2., 3. und jeden weiteren Platz einer Familie
  familyTierCents: [number, number, number, number];
  // Familienmix: Anteil der Familien mit 1, 2 und 3 Kindern (Prozent, muss nicht 100 ergeben)
  familyMix: [number, number, number];
  // Erwartete Foerderung pro Monat (zurueckhaltend schaetzen)
  supportCents: number;
  sadaqaCents: number;
};

export const EMPTY_INPUT: CalcInput = {
  courses: [],
  fixedCosts: [],
  feePercent: 0,
  feeFixedCents: 0,
  familyTierCents: [0, 0, 0, 0],
  familyMix: [100, 0, 0],
  supportCents: 0,
  sadaqaCents: 0,
};

// Familienpreis fuer n Plaetze einer Familie
export function familyTotal(tiers: CalcInput["familyTierCents"], places: number) {
  let total = 0;
  for (let i = 0; i < places; i++) total += tiers[Math.min(i, 3)];
  return total;
}

// Durchschnitt beim Familienpreis: Einnahme pro Platz und Plaetze pro Zahlung (Familie)
export function familyAverages(input: Pick<CalcInput, "familyTierCents" | "familyMix">) {
  const weights = input.familyMix.map((w) => Math.max(0, w));
  const families = weights.reduce((a, b) => a + b, 0) || 1;
  const places = weights.reduce((sum, w, i) => sum + w * (i + 1), 0) || 1;
  const revenue = weights.reduce((sum, w, i) => sum + w * familyTotal(input.familyTierCents, i + 1), 0);
  return { perPlaceCents: revenue / places, placesPerPayment: places / families };
}

export type CourseResult = CalcCourse & {
  perPlaceCents: number; // Einnahme pro zahlendem Platz (brutto)
  netPerPlaceCents: number; // nach Zahlungsgebuehren
  payingPlaces: number;
  revenueCents: number;
  feesCents: number;
  teacherCostCents: number;
  fixedShareCents: number; // Anteil an den Fixkosten (gleichmaessig auf aktive Kurse)
  marginCents: number; // Einnahmen - Gebuehren - Lehrkraft
  // Noetige Teilnehmer (inklusive Foerderplaetze), um die Lehrkraft bzw. zusaetzlich den
  // Fixkostenanteil zu decken; null, wenn ein Platz nichts einbringt.
  breakEvenTeacher: number | null;
  breakEvenFull: number | null;
  // Preis pro Platz, der bei den geplanten Teilnehmern Lehrkraft und Fixkostenanteil deckt
  priceNeededCents: number | null;
  // Bei einem Minus insgesamt: so viele zusaetzliche zahlende Teilnehmer allein in diesem Kurs
  // gleichen es aus (null = kein Minus oder ein Platz bringt nichts ein)
  extraToBalance: number | null;
};

export type CalcResult = {
  courses: CourseResult[];
  revenueCents: number;
  feesCents: number;
  teacherCostCents: number;
  fixedCostCents: number;
  fundingCents: number; // Foerderung nach Gebuehren
  resultCents: number;
  // Ausgleich bei einem Minus: so viele zusaetzliche zahlende Plaetze waeren noetig
  gap: { familyPlaces: number | null; fixedPlaces: number | null } | null;
  family: { perPlaceCents: number; placesPerPayment: number };
};

function net(perPlaceCents: number, placesPerPayment: number, input: CalcInput) {
  return perPlaceCents * (1 - input.feePercent / 100) - input.feeFixedCents / placesPerPayment;
}

export function calculate(input: CalcInput): CalcResult {
  const family = familyAverages(input);
  const active = input.courses.filter((c) => c.active);
  const fixedCostCents = input.fixedCosts.reduce((sum, f) => sum + Math.max(0, f.cents), 0);
  const fixedShare = active.length > 0 ? fixedCostCents / active.length : 0;

  const courses: CourseResult[] = input.courses.map((course) => {
    const perPlaceCents = course.family ? family.perPlaceCents : course.priceCents;
    const placesPerPayment = course.family ? family.placesPerPayment : 1;
    const netPerPlaceCents = net(perPlaceCents, placesPerPayment, input);
    const funded = Math.min(Math.max(0, course.fundedPlaces), Math.max(0, course.participants));
    const payingPlaces = Math.max(0, course.participants - funded);
    const revenueCents = payingPlaces * perPlaceCents;
    const feesCents = revenueCents - payingPlaces * netPerPlaceCents;
    const teacherCostCents = course.teacherRateCents * course.hoursPerMonth;
    const fixedShareCents = course.active ? fixedShare : 0;
    const breakEven = (cost: number) =>
      netPerPlaceCents > 0 ? Math.ceil(cost / netPerPlaceCents - 1e-9) + funded : null;
    const priceNeeded =
      payingPlaces > 0
        ? Math.ceil(
            ((teacherCostCents + fixedShareCents) / payingPlaces + input.feeFixedCents / placesPerPayment) /
              (1 - input.feePercent / 100),
          )
        : null;
    return {
      ...course,
      perPlaceCents,
      netPerPlaceCents,
      payingPlaces,
      revenueCents,
      feesCents,
      teacherCostCents,
      fixedShareCents,
      marginCents: revenueCents - feesCents - teacherCostCents,
      breakEvenTeacher: breakEven(teacherCostCents),
      breakEvenFull: breakEven(teacherCostCents + fixedShareCents),
      priceNeededCents: priceNeeded,
      extraToBalance: null,
    };
  });

  const counted = courses.filter((c) => c.active);
  const revenueCents = counted.reduce((s, c) => s + c.revenueCents, 0);
  const feesCents = counted.reduce((s, c) => s + c.feesCents, 0);
  const teacherCostCents = counted.reduce((s, c) => s + c.teacherCostCents, 0);
  const fundingGross = Math.max(0, input.supportCents) + Math.max(0, input.sadaqaCents);
  const fundingCents = fundingGross * (1 - input.feePercent / 100);
  const resultCents = revenueCents - feesCents - teacherCostCents - fixedCostCents + fundingCents;

  let gap: CalcResult["gap"] = null;
  if (resultCents < 0) {
    for (const c of courses) {
      if (c.active && c.netPerPlaceCents > 0) c.extraToBalance = Math.ceil(-resultCents / c.netPerPlaceCents - 1e-9);
    }
    const familyNet = net(family.perPlaceCents, family.placesPerPayment, input);
    const fixed = counted.filter((c) => !c.family && c.netPerPlaceCents > 0);
    const fixedNet = fixed.length > 0 ? fixed.reduce((s, c) => s + c.netPerPlaceCents, 0) / fixed.length : 0;
    gap = {
      familyPlaces: familyNet > 0 ? Math.ceil(-resultCents / familyNet) : null,
      fixedPlaces: fixedNet > 0 ? Math.ceil(-resultCents / fixedNet) : null,
    };
  }

  return { courses, revenueCents, feesCents, teacherCostCents, fixedCostCents, fundingCents, resultCents, gap, family };
}

// Stunden pro Monat aus dem Stundenplan (Wochenzeiten "HH:MM")
export function hoursPerMonthFromSlots(slots: { startTime: string; endTime: string }[]) {
  const minutes = slots.reduce((sum, slot) => {
    const [sh, sm] = slot.startTime.split(":").map(Number);
    const [eh, em] = slot.endTime.split(":").map(Number);
    const diff = eh * 60 + em - (sh * 60 + sm);
    return sum + (Number.isFinite(diff) && diff > 0 ? diff : 0);
  }, 0);
  return Math.round(((minutes / 60) * WEEKS_PER_MONTH) * 100) / 100;
}
