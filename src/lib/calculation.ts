// Kalkulation (Admin-Bereich /admin/kalkulation): Welcher Preis pro Platz deckt die Kosten?
// Rechnet im Browser, damit man an Kurszahlen, Teilnehmern und Kosten schrauben und das Ergebnis
// sofort sehen kann. Darf deshalb nichts Serverseitiges importieren.
//
// Simuliert werden drei Kursarten (Quran-Kurse, Wissenskurse, Einzelunterricht) mit einer Spanne
// der Kurse, die zustande kommen: Minimum ("schlechtes Jahr") bis Maximum ("gutes Jahr").
// Der Familienpreis der Quran-Kinderkurse ist bewusst nicht Teil der Simulation.
//
// Alle Betraege in Cent pro Monat. Die eigentlichen Zahlen (Stundensaetze, Fixkosten usw.) stehen
// nicht im Code (das Repo ist oeffentlich), sondern werden im Admin-Bereich eingetragen und in der
// Datenbank gespeichert (CalculationScenario).

export const WEEKS_PER_MONTH = 52 / 12;

// Quran-Kurse: Gruppen mit hoechstens so vielen Teilnehmern
export const QURAN_MAX_PARTICIPANTS = 10;

export const COURSE_KINDS = ["quran", "knowledge", "private"] as const;
export type CourseKind = (typeof COURSE_KINDS)[number];

export const COURSE_KIND_LABELS: Record<CourseKind, string> = {
  quran: "Quran-Kurse",
  knowledge: "Wissenskurse",
  private: "Einzelunterricht 1:1",
};

export type CourseKindInput = {
  coursesMin: number; // Kurse im schlechten Jahr
  coursesMax: number; // Kurse im guten Jahr
  participants: number; // durchschnittliche Teilnehmer pro Kurs (Einzelunterricht immer 1)
  teacherRateCents: number; // pro Stunde
  hoursPerWeek: number; // Unterrichtsstunden pro Woche je Kurs
  currentPriceCents: number | null; // aktueller Preis pro Platz und Monat (zum Vergleich)
};

export type FixedCostInterval = "month" | "year";
export type FixedCost = { label: string; cents: number; interval: FixedCostInterval };

export type CalcInput = {
  kinds: Record<CourseKind, CourseKindInput>;
  fixedCosts: FixedCost[];
  // Zahlungsgebuehren (z. B. Stripe): Prozent vom Betrag plus fester Betrag je Zahlung
  feePercent: number;
  feeFixedCents: number;
  // Erwartete Foerderung pro Monat (zurueckhaltend schaetzen)
  supportCents: number;
  sadaqaCents: number;
};

const EMPTY_KIND: CourseKindInput = {
  coursesMin: 0,
  coursesMax: 0,
  participants: 0,
  teacherRateCents: 0,
  hoursPerWeek: 0,
  currentPriceCents: null,
};

export const DEFAULT_FIXED_COSTS: FixedCost[] = [
  { label: "Server-Hosting", cents: 0, interval: "month" },
  { label: "Datenbank-Hosting", cents: 0, interval: "month" },
];

export const EMPTY_INPUT: CalcInput = {
  kinds: { quran: { ...EMPTY_KIND }, knowledge: { ...EMPTY_KIND }, private: { ...EMPTY_KIND, participants: 1 } },
  fixedCosts: DEFAULT_FIXED_COSTS,
  feePercent: 0,
  feeFixedCents: 0,
  supportCents: 0,
  sadaqaCents: 0,
};

// Teilnehmer, mit denen gerechnet wird: Einzelunterricht immer 1, Quran-Kurse hoechstens 10
export function effectiveParticipants(kind: CourseKind, participants: number) {
  if (kind === "private") return 1;
  const p = Number.isFinite(participants) ? Math.max(0, participants) : 0;
  return kind === "quran" ? Math.min(p, QURAN_MAX_PARTICIPANTS) : p;
}

export function monthlyCents(cost: FixedCost) {
  const cents = Number.isFinite(cost.cents) ? Math.max(0, cost.cents) : 0;
  return cost.interval === "year" ? cents / 12 : cents;
}

export type Scenario = "bad" | "mid" | "good";

export type KindScenarioResult = {
  courses: number;
  places: number; // zahlende Plaetze
  teacherCostCents: number;
  // Preis pro Platz und Monat, der Lehrkraft, Fixkostenanteil und Gebuehren deckt (null = nicht berechenbar)
  priceNeededCents: number | null;
};

export type ScenarioResult = {
  courses: number;
  places: number;
  teacherCostCents: number;
  fixedShareCents: number | null; // Fixkostenanteil je Platz (nach Foerderung), null = keine Plaetze
  kinds: Record<CourseKind, KindScenarioResult>;
  // Mit den aktuellen Preisen (null, wenn fuer eine angebotene Kursart kein Preis eingetragen ist)
  revenueCents: number | null;
  feesCents: number | null;
  resultCents: number | null;
};

export type KindResult = {
  kind: CourseKind;
  participants: number; // mit diesem Wert wird gerechnet
  capped: boolean; // Eingabe lag ueber der Hoechstzahl
  hoursPerMonth: number;
  teacherCostPerCourseCents: number;
  offered: boolean; // im guten Jahr mindestens ein Kurs mit Teilnehmern
  priceMinCents: number | null; // gutes Jahr
  priceMidCents: number | null;
  priceMaxCents: number | null; // schlechtes Jahr
};

export type CalcResult = {
  fixedCostCents: number; // pro Monat
  fundingCents: number; // Foerderung nach Gebuehren
  fixedNetCents: number; // Fixkosten minus Foerderung, nicht unter 0
  kinds: Record<CourseKind, KindResult>;
  scenarios: Record<Scenario, ScenarioResult>;
  missingCurrentPrice: CourseKind[];
};

const finite = (n: number) => (Number.isFinite(n) ? n : 0);

function coursesIn(k: CourseKindInput, scenario: Scenario) {
  const a = Math.max(0, finite(k.coursesMin));
  const b = Math.max(0, finite(k.coursesMax));
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return scenario === "bad" ? lo : scenario === "good" ? hi : (lo + hi) / 2;
}

// Bruttopreis, damit nach Gebuehren (Prozent + fester Betrag je monatlicher Zahlung) netCents bleibt
export function grossUpForFees(netCents: number, feePercent: number, feeFixedCents: number) {
  const keep = 1 - finite(feePercent) / 100;
  if (keep <= 0) return null;
  return (netCents + Math.max(0, finite(feeFixedCents))) / keep;
}

export function calculate(input: CalcInput): CalcResult {
  const feeRate = Math.min(1, Math.max(0, finite(input.feePercent) / 100));
  const feeFixed = Math.max(0, finite(input.feeFixedCents));
  const fixedCostCents = input.fixedCosts.reduce((sum, f) => sum + monthlyCents(f), 0);
  const fundingGross = Math.max(0, finite(input.supportCents)) + Math.max(0, finite(input.sadaqaCents));
  const fundingCents = fundingGross * (1 - feeRate);
  const fixedNetCents = Math.max(0, fixedCostCents - fundingCents);

  const base = Object.fromEntries(
    COURSE_KINDS.map((kind) => {
      const k = input.kinds[kind];
      const participants = effectiveParticipants(kind, k.participants);
      const hoursPerMonth = Math.max(0, finite(k.hoursPerWeek)) * WEEKS_PER_MONTH;
      return [
        kind,
        {
          participants,
          capped: kind === "quran" && finite(k.participants) > QURAN_MAX_PARTICIPANTS,
          hoursPerMonth,
          teacherCostPerCourseCents: Math.max(0, finite(k.teacherRateCents)) * hoursPerMonth,
        },
      ];
    }),
  ) as Record<CourseKind, Pick<KindResult, "participants" | "capped" | "hoursPerMonth" | "teacherCostPerCourseCents">>;

  const scenario = (s: Scenario): ScenarioResult => {
    const perKind = COURSE_KINDS.map((kind) => {
      const courses = base[kind].participants > 0 ? coursesIn(input.kinds[kind], s) : 0;
      return { kind, courses, places: courses * base[kind].participants };
    });
    const places = perKind.reduce((sum, k) => sum + k.places, 0);
    const fixedShareCents = places > 0 ? fixedNetCents / places : fixedNetCents === 0 ? 0 : null;

    const kinds = Object.fromEntries(
      perKind.map(({ kind, courses, places: kindPlaces }) => {
        const b = base[kind];
        const teacherPerPlace = b.participants > 0 ? b.teacherCostPerCourseCents / b.participants : null;
        const price =
          teacherPerPlace != null && fixedShareCents != null
            ? grossUpForFees(teacherPerPlace + fixedShareCents, input.feePercent, feeFixed)
            : null;
        return [
          kind,
          {
            courses,
            places: kindPlaces,
            teacherCostCents: courses * b.teacherCostPerCourseCents,
            priceNeededCents: price != null && Number.isFinite(price) ? Math.ceil(price) : null,
          },
        ];
      }),
    ) as Record<CourseKind, KindScenarioResult>;

    const teacherCostCents = COURSE_KINDS.reduce((sum, kind) => sum + kinds[kind].teacherCostCents, 0);
    const missing = COURSE_KINDS.some((kind) => kinds[kind].places > 0 && input.kinds[kind].currentPriceCents == null);
    let revenueCents: number | null = null;
    let feesCents: number | null = null;
    let resultCents: number | null = null;
    if (!missing) {
      revenueCents = COURSE_KINDS.reduce(
        (sum, kind) => sum + kinds[kind].places * Math.max(0, finite(input.kinds[kind].currentPriceCents ?? 0)),
        0,
      );
      feesCents = revenueCents * feeRate + places * feeFixed;
      resultCents = revenueCents - feesCents - teacherCostCents - fixedCostCents + fundingCents;
    }
    return {
      courses: perKind.reduce((sum, k) => sum + k.courses, 0),
      places,
      teacherCostCents,
      fixedShareCents,
      kinds,
      revenueCents,
      feesCents,
      resultCents,
    };
  };

  const scenarios = { bad: scenario("bad"), mid: scenario("mid"), good: scenario("good") };

  const kinds = Object.fromEntries(
    COURSE_KINDS.map((kind) => {
      const offered = scenarios.good.kinds[kind].courses > 0;
      const price = (s: Scenario) => (offered ? scenarios[s].kinds[kind].priceNeededCents : null);
      return [
        kind,
        {
          kind,
          ...base[kind],
          offered,
          priceMinCents: price("good"),
          priceMidCents: price("mid"),
          priceMaxCents: price("bad"),
        },
      ];
    }),
  ) as Record<CourseKind, KindResult>;

  const missingCurrentPrice = COURSE_KINDS.filter((kind) => kinds[kind].offered && input.kinds[kind].currentPriceCents == null);

  return { fixedCostCents, fundingCents, fixedNetCents, kinds, scenarios, missingCurrentPrice };
}

// Gespeicherten Stand tolerant einlesen, auch das alte Format (Einzelkurse, Fixkosten ohne Intervall).
// Alte Fixkosten gelten als monatlich, alles Uebrige bekommt Standardwerte.
export function normalizeInput(raw: unknown): CalcInput {
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown, fallback = 0) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : fallback);

  const rawKinds = (data.kinds && typeof data.kinds === "object" ? data.kinds : {}) as Record<string, unknown>;
  const kinds = Object.fromEntries(
    COURSE_KINDS.map((kind) => {
      const k = (rawKinds[kind] && typeof rawKinds[kind] === "object" ? rawKinds[kind] : {}) as Record<string, unknown>;
      const fallback = EMPTY_INPUT.kinds[kind];
      return [
        kind,
        {
          coursesMin: num(k.coursesMin, fallback.coursesMin),
          coursesMax: num(k.coursesMax, fallback.coursesMax),
          participants: kind === "private" ? 1 : num(k.participants, fallback.participants),
          teacherRateCents: num(k.teacherRateCents, fallback.teacherRateCents),
          hoursPerWeek: num(k.hoursPerWeek, fallback.hoursPerWeek),
          currentPriceCents: typeof k.currentPriceCents === "number" ? num(k.currentPriceCents) : null,
        },
      ];
    }),
  ) as Record<CourseKind, CourseKindInput>;

  const fixedCosts: FixedCost[] = Array.isArray(data.fixedCosts)
    ? data.fixedCosts
        .filter((f): f is Record<string, unknown> => !!f && typeof f === "object")
        .map((f) => ({
          label: typeof f.label === "string" ? f.label : "",
          cents: num(f.cents),
          interval: f.interval === "year" ? "year" : "month",
        }))
    : [];

  return {
    kinds,
    fixedCosts: fixedCosts.length > 0 ? fixedCosts : DEFAULT_FIXED_COSTS.map((f) => ({ ...f })),
    feePercent: Math.min(100, num(data.feePercent)),
    feeFixedCents: num(data.feeFixedCents),
    supportCents: num(data.supportCents),
    sadaqaCents: num(data.sadaqaCents),
  };
}
