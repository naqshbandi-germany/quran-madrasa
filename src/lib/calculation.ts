// Kalkulation (Admin-Bereich /admin/kalkulation): Wie viele Teilnehmer braucht ein Kurs, damit die
// Preise die Kosten decken? Die Maske ist preisorientiert: Eingabe sind die Preise (Einzelpreis,
// Familienstaffel, Madrasa-Paket), Ergebnis sind die noetigen Teilnehmer je Kurs (Break-even).
// Rechnet im Browser, damit man an Preisen, Kurszahlen und Kosten schrauben und das Ergebnis
// sofort sehen kann. Darf deshalb nichts Serverseitiges importieren.
//
// Drei Kursarten (Quran-Kurse, Wissenskurse, Einzelunterricht) mit einer Spanne der Kurse, die
// zustande kommen: Minimum ("schlechtes Jahr") bis Maximum ("gutes Jahr"). Quran- und Wissenskurse
// koennen einen Familienpreis haben (Staffel je Platz einer Familie, Durchschnitt nach Familienmix,
// gemischt mit dem Einzelpreis nach Anteil der Familien). Madrasa-Paket: eine Person belegt einen
// Platz in einem Quran-Kurs und zwei Plaetze in Wissenskursen und zahlt dafuer einen Paketpreis.
//
// Alle Betraege in Cent pro Monat. Die eigentlichen Zahlen (Preise, Stundensaetze, Fixkosten usw.)
// stehen nicht im Code (das Repo ist oeffentlich), sondern werden im Admin-Bereich eingetragen und
// in der Datenbank gespeichert (CalculationScenario).

export const WEEKS_PER_MONTH = 52 / 12;

// Quran-Kurse: Ziel ist, unter so vielen Teilnehmern zu bleiben (weicher Hinweis, keine Grenze)
export const QURAN_TARGET_PARTICIPANTS = 10;

export const COURSE_KINDS = ["quran", "knowledge", "private"] as const;
export type CourseKind = (typeof COURSE_KINDS)[number];

export const COURSE_KIND_LABELS: Record<CourseKind, string> = {
  quran: "Quran-Kurse",
  knowledge: "Wissenskurse",
  private: "Einzelunterricht 1:1",
};

// Kursarten, fuer die es einen Familienpreis geben kann
export const FAMILY_KINDS = ["quran", "knowledge"] as const;
export type FamilyKind = (typeof FAMILY_KINDS)[number];

// Madrasa-Paket: Plaetze, die eine Paket-Person je Kursart belegt
export const PACKAGE_PLACES: Record<CourseKind, number> = { quran: 1, knowledge: 2, private: 0 };
export const PACKAGE_LABEL = "Madrasa-Paket";

export type CourseKindInput = {
  coursesMin: number; // Kurse im schlechten Jahr
  coursesMax: number; // Kurse im guten Jahr
  participants: number; // geplante durchschnittliche Teilnehmer pro Kurs (Einzelunterricht immer 1)
  teacherRateCents: number; // pro Stunde
  hoursPerWeek: number; // Unterrichtsstunden pro Woche je Kurs
  currentPriceCents: number | null; // Einzelpreis pro Platz und Monat (Einzelpersonen)
};

export type FamilyTiers = [number, number, number, number];
export type FamilyMix = [number, number, number];

export type FamilyPricing = {
  enabled: boolean;
  // Betrag fuer den 1., 2., 3. und jeden weiteren Platz einer Familie
  tierCents: FamilyTiers;
  // Anteil der Familien mit 1, 2 und 3 (oder mehr) Plaetzen in Prozent (muss nicht 100 ergeben)
  mix: FamilyMix;
  // Anteil der Plaetze (ohne Paket), die ueber den Familienpreis zahlen; der Rest zahlt den Einzelpreis
  sharePercent: number;
};

export type PackageInput = {
  personsMin: number; // Paket-Personen im schlechten Jahr
  personsMax: number; // Paket-Personen im guten Jahr
  currentPriceCents: number | null; // Paketpreis pro Person und Monat
};

export type FixedCostInterval = "month" | "year";
export type FixedCost = { label: string; cents: number; interval: FixedCostInterval };

export type CalcInput = {
  kinds: Record<CourseKind, CourseKindInput>;
  family: Record<FamilyKind, FamilyPricing>;
  package: PackageInput;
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

export const EMPTY_FAMILY: FamilyPricing = { enabled: false, tierCents: [0, 0, 0, 0], mix: [100, 0, 0], sharePercent: 100 };
export const EMPTY_PACKAGE: PackageInput = { personsMin: 0, personsMax: 0, currentPriceCents: null };

export const DEFAULT_FIXED_COSTS: FixedCost[] = [
  { label: "Server-Hosting", cents: 0, interval: "month" },
  { label: "Datenbank-Hosting", cents: 0, interval: "month" },
];

export const EMPTY_INPUT: CalcInput = {
  kinds: { quran: { ...EMPTY_KIND }, knowledge: { ...EMPTY_KIND }, private: { ...EMPTY_KIND, participants: 1 } },
  family: { quran: { ...EMPTY_FAMILY }, knowledge: { ...EMPTY_FAMILY } },
  package: { ...EMPTY_PACKAGE },
  fixedCosts: DEFAULT_FIXED_COSTS,
  feePercent: 0,
  feeFixedCents: 0,
  supportCents: 0,
  sadaqaCents: 0,
};

export function isFamilyKind(kind: CourseKind): kind is FamilyKind {
  return (FAMILY_KINDS as readonly string[]).includes(kind);
}

const finite = (n: number) => (Number.isFinite(n) ? n : 0);
const ceilCount = (n: number) => Math.max(0, Math.ceil(n - 1e-9));

// Teilnehmer, mit denen gerechnet wird: Einzelunterricht immer 1
export function effectiveParticipants(kind: CourseKind, participants: number) {
  if (kind === "private") return 1;
  return Math.max(0, finite(participants));
}

export function monthlyCents(cost: FixedCost) {
  const cents = Math.max(0, finite(cost.cents));
  return cost.interval === "year" ? cents / 12 : cents;
}

// Familienpreis fuer n Plaetze einer Familie
export function familyTotal(tiers: FamilyTiers, places: number) {
  let total = 0;
  for (let i = 0; i < places; i++) total += Math.max(0, finite(tiers[Math.min(i, 3)]));
  return total;
}

// Durchschnitt beim Familienpreis: Erloes pro Platz und Plaetze pro Zahlung (Familie).
// Ohne Familienmix (alles 0) wie lauter Familien mit einem Platz.
export function familyAverages(family: Pick<FamilyPricing, "tierCents" | "mix">) {
  const weights = family.mix.map((w) => Math.max(0, finite(w)));
  const families = weights.reduce((a, b) => a + b, 0);
  if (families <= 0) return { perPlaceCents: familyTotal(family.tierCents, 1), placesPerPayment: 1 };
  const places = weights.reduce((sum, w, i) => sum + w * (i + 1), 0);
  const revenue = weights.reduce((sum, w, i) => sum + w * familyTotal(family.tierCents, i + 1), 0);
  return { perPlaceCents: revenue / places, placesPerPayment: places / families };
}

export type Scenario = "bad" | "mid" | "good";
const SCENARIO_KEYS: Scenario[] = ["bad", "mid", "good"];

// Warum ein Break-even nicht berechenbar ist
export type BreakEvenIssue = "price-missing" | "package-price-missing" | "net-not-positive" | null;

export type KindScenarioResult = {
  courses: number;
  places: number; // geplante Plaetze (Kurse x Ø Teilnehmer)
  packagePlaces: number; // davon ueber das Madrasa-Paket (hoechstens die geplanten Plaetze)
  singlePlaces: number; // davon mit Einzel- bzw. Familienpreis
  packagePerCourse: number; // Paket-Plaetze je Kurs
  teacherCostCents: number;
  fixedPerCourseCents: number | null; // Fixkostenanteil je Kurs
  // Noetige Teilnehmer je Kurs (inklusive Paket-Plaetze), damit Lehrkraft + Fixkostenanteil bzw.
  // nur die Lehrkraft gedeckt sind; null = nicht berechenbar (siehe issue)
  breakEven: number | null;
  breakEvenTeacher: number | null;
  issue: BreakEvenIssue;
  // Nebeninfo: noetiger Ø-Preis je Platz (ohne Paket) bei den geplanten Teilnehmern
  priceNeededCents: number | null;
};

export type ScenarioResult = {
  courses: number;
  places: number;
  packagePersons: number;
  teacherCostCents: number;
  fixedPerCourseCents: number | null; // Fixkosten nach Foerderung je Kurs, null = keine Kurse
  kinds: Record<CourseKind, KindScenarioResult>;
  overbooked: CourseKind[]; // Pakete belegen mehr Plaetze als geplant
  // Mit den geplanten Teilnehmern und den eingetragenen Preisen (null, wenn ein Preis fehlt)
  revenueCents: number | null;
  feesCents: number | null;
  resultCents: number | null;
};

export type KindResult = {
  kind: CourseKind;
  participants: number; // geplanter Ø
  overTarget: boolean; // Quran: geplanter Ø ueber dem Ziel
  hoursPerMonth: number;
  teacherCostPerCourseCents: number;
  offered: boolean; // im guten Jahr mindestens ein Kurs mit Teilnehmern
  family: boolean; // Familienpreis an
  familyAvgCents: number | null; // Ø der Familienstaffel nach Familienmix
  placesPerFamily: number;
  // Ø Erloes pro Platz ohne Paket (brutto) und nach Gebuehren; null = Preis fehlt
  avgPerPlaceCents: number | null;
  netPerPlaceCents: number | null;
  paymentsPerPlace: number; // Zahlungen je Platz (feste Gebuehr)
  packageGrossPerPlaceCents: number | null; // anteiliger Paketpreis je Paket-Platz
  packageNetPerPlaceCents: number | null;
  breakEvenMin: number | null; // gutes Jahr
  breakEvenMid: number | null;
  breakEvenMax: number | null; // schlechtes Jahr
  breakEvenTeacherMin: number | null;
  breakEvenTeacherMax: number | null;
  issue: BreakEvenIssue;
  breakEvenOverTarget: boolean; // Quran: Break-even ueber dem Ziel
  priceNeededMinCents: number | null; // gutes Jahr
  priceNeededMaxCents: number | null; // schlechtes Jahr
};

export type PackageResult = {
  offered: boolean; // im guten Jahr mindestens eine Paket-Person
  priceCents: number | null;
  // Einzelpreise einer Person (1 Quran-Platz + 2 Wissens-Plaetze) und Rabatt des Pakets
  singleSumCents: number | null;
  discountPercent: number | null;
  splitByPrices: boolean; // Aufteilung nach Einzelpreisen (sonst zu gleichen Teilen)
};

export type MissingPrice = CourseKind | "package";

export type CalcResult = {
  fixedCostCents: number; // pro Monat
  fundingCents: number; // Foerderung nach Gebuehren
  fixedNetCents: number; // Fixkosten minus Foerderung, nicht unter 0
  kinds: Record<CourseKind, KindResult>;
  package: PackageResult;
  scenarios: Record<Scenario, ScenarioResult>;
  missingPrice: MissingPrice[];
};

function between(min: number, max: number, scenario: Scenario) {
  const a = Math.max(0, finite(min));
  const b = Math.max(0, finite(max));
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return scenario === "bad" ? lo : scenario === "good" ? hi : (lo + hi) / 2;
}

export function calculate(input: CalcInput): CalcResult {
  const feeRate = Math.min(1, Math.max(0, finite(input.feePercent) / 100));
  const feeFixed = Math.max(0, finite(input.feeFixedCents));
  const fixedCostCents = input.fixedCosts.reduce((sum, f) => sum + monthlyCents(f), 0);
  const fundingGross = Math.max(0, finite(input.supportCents)) + Math.max(0, finite(input.sadaqaCents));
  const fundingCents = fundingGross * (1 - feeRate);
  const fixedNetCents = Math.max(0, fixedCostCents - fundingCents);
  const familyOf = (kind: CourseKind) => (isFamilyKind(kind) && input.family[kind].enabled ? input.family[kind] : null);
  const singlePrice = (kind: CourseKind) => {
    const p = input.kinds[kind].currentPriceCents;
    return p == null ? null : Math.max(0, finite(p));
  };

  // Madrasa-Paket: Preis auf die 3 Plaetze aufteilen, anteilig nach den Einzelpreisen
  // (fehlt einer oder sind beide 0: zu gleichen Teilen). Gebuehr einmal je Paket und Person.
  const packagePrice = input.package.currentPriceCents == null ? null : Math.max(0, finite(input.package.currentPriceCents));
  const weightQ = singlePrice("quran");
  const weightK = singlePrice("knowledge");
  const splitByPrices = weightQ != null && weightK != null && weightQ + 2 * weightK > 0;
  const packageShare = (kind: CourseKind) => {
    if (PACKAGE_PLACES[kind] === 0) return 0;
    if (!splitByPrices) return 1 / 3;
    return (kind === "quran" ? weightQ! : weightK!) / (weightQ! + 2 * weightK!);
  };
  const packageNetPerPerson = packagePrice == null ? null : packagePrice * (1 - feeRate) - feeFixed;

  const base = Object.fromEntries(
    COURSE_KINDS.map((kind) => {
      const k = input.kinds[kind];
      const participants = effectiveParticipants(kind, k.participants);
      const hoursPerMonth = Math.max(0, finite(k.hoursPerWeek)) * WEEKS_PER_MONTH;
      const family = familyOf(kind);
      const single = singlePrice(kind);
      let familyAvgCents: number | null = null;
      let placesPerFamily = 1;
      let avgPerPlaceCents: number | null = single;
      let paymentsPerPlace = 1;
      if (family) {
        const avg = familyAverages(family);
        familyAvgCents = avg.perPlaceCents > 0 ? avg.perPlaceCents : null;
        placesPerFamily = avg.placesPerPayment;
        const share = Math.min(1, Math.max(0, finite(family.sharePercent) / 100));
        const famPart = share > 0 ? (familyAvgCents == null ? null : share * familyAvgCents) : 0;
        const singlePart = share < 1 ? (single == null ? null : (1 - share) * single) : 0;
        avgPerPlaceCents = famPart == null || singlePart == null ? null : famPart + singlePart;
        paymentsPerPlace = share / placesPerFamily + (1 - share);
      }
      const netPerPlaceCents = avgPerPlaceCents == null ? null : avgPerPlaceCents * (1 - feeRate) - feeFixed * paymentsPerPlace;
      const share = packageShare(kind);
      return [
        kind,
        {
          participants,
          overTarget: kind === "quran" && participants > QURAN_TARGET_PARTICIPANTS,
          hoursPerMonth,
          teacherCostPerCourseCents: Math.max(0, finite(k.teacherRateCents)) * hoursPerMonth,
          family: family != null,
          familyAvgCents,
          placesPerFamily,
          avgPerPlaceCents,
          netPerPlaceCents,
          paymentsPerPlace,
          packageGrossPerPlaceCents: packagePrice == null || share === 0 ? null : packagePrice * share,
          packageNetPerPlaceCents: packageNetPerPerson == null || share === 0 ? null : packageNetPerPerson * share,
        },
      ];
    }),
  ) as Record<
    CourseKind,
    Pick<
      KindResult,
      | "participants"
      | "overTarget"
      | "hoursPerMonth"
      | "teacherCostPerCourseCents"
      | "family"
      | "familyAvgCents"
      | "placesPerFamily"
      | "avgPerPlaceCents"
      | "netPerPlaceCents"
      | "paymentsPerPlace"
      | "packageGrossPerPlaceCents"
      | "packageNetPerPlaceCents"
    >
  >;

  const scenario = (s: Scenario): ScenarioResult => {
    const persons = between(input.package.personsMin, input.package.personsMax, s);
    const perKind = COURSE_KINDS.map((kind) => {
      const courses = base[kind].participants > 0 ? between(input.kinds[kind].coursesMin, input.kinds[kind].coursesMax, s) : 0;
      return { kind, courses, places: courses * base[kind].participants, packageNeed: persons * PACKAGE_PLACES[kind] };
    });
    const totalCourses = perKind.reduce((sum, k) => sum + k.courses, 0);
    // Fixkosten nach Foerderung gleichmaessig auf alle Kurse des Szenarios
    const fixedPerCourseCents = totalCourses > 0 ? fixedNetCents / totalCourses : null;

    const kinds = Object.fromEntries(
      perKind.map(({ kind, courses, places, packageNeed }) => {
        const b = base[kind];
        const packagePerCourse = courses > 0 ? packageNeed / courses : 0;
        const packageNet = packagePerCourse > 0 ? b.packageNetPerPlaceCents : 0;
        // Noetige Teilnehmer je Kurs: Paket-Plaetze bringen ihren Anteil, der Rest den Ø-Erloes
        const needed = (cost: number): { n: number | null; issue: BreakEvenIssue } => {
          if (packageNet == null) return { n: null, issue: "package-price-missing" };
          const rest = cost - packagePerCourse * packageNet;
          if (rest <= 0) return { n: ceilCount(packagePerCourse), issue: null };
          if (b.netPerPlaceCents == null) return { n: null, issue: "price-missing" };
          if (b.netPerPlaceCents <= 0) return { n: null, issue: "net-not-positive" };
          return { n: ceilCount(packagePerCourse + rest / b.netPerPlaceCents), issue: null };
        };
        const full = courses > 0 && fixedPerCourseCents != null ? needed(b.teacherCostPerCourseCents + fixedPerCourseCents) : null;
        const teacher = courses > 0 ? needed(b.teacherCostPerCourseCents) : null;

        // Nebeninfo: noetiger Ø-Preis je Platz (ohne Paket) bei den geplanten Teilnehmern
        let priceNeededCents: number | null = null;
        const singlePerCourse = b.participants - packagePerCourse;
        const keep = 1 - feeRate;
        if (courses > 0 && fixedPerCourseCents != null && packageNet != null && singlePerCourse > 0 && keep > 0) {
          const rest = b.teacherCostPerCourseCents + fixedPerCourseCents - packagePerCourse * packageNet;
          const gross = (Math.max(0, rest) / singlePerCourse + feeFixed * b.paymentsPerPlace) / keep;
          priceNeededCents = Number.isFinite(gross) ? Math.ceil(gross - 1e-9) : null;
        }

        const packagePlaces = Math.min(places, packageNeed);
        return [
          kind,
          {
            courses,
            places,
            packagePlaces,
            singlePlaces: Math.max(0, places - packageNeed),
            packagePerCourse,
            teacherCostCents: courses * b.teacherCostPerCourseCents,
            fixedPerCourseCents: courses > 0 ? fixedPerCourseCents : null,
            breakEven: full?.n ?? null,
            breakEvenTeacher: teacher?.n ?? null,
            issue: full?.issue ?? teacher?.issue ?? null,
            priceNeededCents,
          },
        ];
      }),
    ) as Record<CourseKind, KindScenarioResult>;

    const teacherCostCents = COURSE_KINDS.reduce((sum, kind) => sum + kinds[kind].teacherCostCents, 0);
    const missing =
      COURSE_KINDS.some((kind) => kinds[kind].singlePlaces > 0 && base[kind].avgPerPlaceCents == null) ||
      (persons > 0 && packagePrice == null);
    let revenueCents: number | null = null;
    let feesCents: number | null = null;
    let resultCents: number | null = null;
    if (!missing) {
      revenueCents =
        COURSE_KINDS.reduce((sum, kind) => sum + kinds[kind].singlePlaces * (base[kind].avgPerPlaceCents ?? 0), 0) +
        persons * (packagePrice ?? 0);
      const payments =
        COURSE_KINDS.reduce((sum, kind) => sum + kinds[kind].singlePlaces * base[kind].paymentsPerPlace, 0) + persons;
      feesCents = revenueCents * feeRate + payments * feeFixed;
      resultCents = revenueCents - feesCents - teacherCostCents - fixedCostCents + fundingCents;
    }
    return {
      courses: totalCourses,
      places: perKind.reduce((sum, k) => sum + k.places, 0),
      packagePersons: persons,
      teacherCostCents,
      fixedPerCourseCents,
      kinds,
      overbooked: perKind.filter((k) => k.packageNeed > k.places + 1e-9).map((k) => k.kind),
      revenueCents,
      feesCents,
      resultCents,
    };
  };

  const scenarios = { bad: scenario("bad"), mid: scenario("mid"), good: scenario("good") };

  const kinds = Object.fromEntries(
    COURSE_KINDS.map((kind) => {
      const offered = scenarios.good.kinds[kind].courses > 0;
      const pick = <T,>(s: Scenario, f: (r: KindScenarioResult) => T | null) => (offered ? f(scenarios[s].kinds[kind]) : null);
      const breakEvenMax = pick("bad", (r) => r.breakEven);
      return [
        kind,
        {
          kind,
          ...base[kind],
          offered,
          breakEvenMin: pick("good", (r) => r.breakEven),
          breakEvenMid: pick("mid", (r) => r.breakEven),
          breakEvenMax,
          breakEvenTeacherMin: pick("good", (r) => r.breakEvenTeacher),
          breakEvenTeacherMax: pick("bad", (r) => r.breakEvenTeacher),
          issue: offered ? (SCENARIO_KEYS.map((s) => scenarios[s].kinds[kind].issue).find((i) => i != null) ?? null) : null,
          breakEvenOverTarget:
            kind === "quran" &&
            offered &&
            SCENARIO_KEYS.some((s) => (scenarios[s].kinds[kind].breakEven ?? 0) > QURAN_TARGET_PARTICIPANTS),
          priceNeededMinCents: pick("good", (r) => r.priceNeededCents),
          priceNeededMaxCents: pick("bad", (r) => r.priceNeededCents),
        },
      ];
    }),
  ) as Record<CourseKind, KindResult>;

  const singleSumCents = weightQ != null && weightK != null ? weightQ + 2 * weightK : null;
  const packageResult: PackageResult = {
    offered: scenarios.good.packagePersons > 0,
    priceCents: packagePrice,
    singleSumCents,
    discountPercent:
      packagePrice != null && singleSumCents != null && singleSumCents > 0 ? (1 - packagePrice / singleSumCents) * 100 : null,
    splitByPrices,
  };

  const missingPrice: MissingPrice[] = COURSE_KINDS.filter(
    (kind) => kinds[kind].offered && kinds[kind].avgPerPlaceCents == null && SCENARIO_KEYS.some((s) => scenarios[s].kinds[kind].singlePlaces > 0),
  );
  if (packageResult.offered && packagePrice == null) missingPrice.push("package");

  return { fixedCostCents, fundingCents, fixedNetCents, kinds, package: packageResult, scenarios, missingPrice };
}

// Gespeicherten Stand tolerant einlesen. Drei Formate:
// - aktuell: kinds, family, package
// - ohne family/package (erste Fassung mit Kursarten): Familienpreis aus, kein Paket
// - ganz alt (Einzelkurse): familyTierCents/familyMix oben -> Quran-Familienpreis an,
//   Fixkosten ohne Intervall gelten als monatlich, alles Uebrige bekommt Standardwerte.
export function normalizeInput(raw: unknown): CalcInput {
  const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
  const data = obj(raw);
  const num = (v: unknown, fallback = 0) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : fallback);
  const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

  const rawKinds = obj(data.kinds);
  const kinds = Object.fromEntries(
    COURSE_KINDS.map((kind) => {
      const k = obj(rawKinds[kind]);
      const fallback = EMPTY_INPUT.kinds[kind];
      return [
        kind,
        {
          coursesMin: num(k.coursesMin, fallback.coursesMin),
          coursesMax: num(k.coursesMax, fallback.coursesMax),
          participants: kind === "private" ? 1 : num(k.participants, fallback.participants),
          teacherRateCents: num(k.teacherRateCents, fallback.teacherRateCents),
          hoursPerWeek: num(k.hoursPerWeek, fallback.hoursPerWeek),
          currentPriceCents: numOrNull(k.currentPriceCents),
        },
      ];
    }),
  ) as Record<CourseKind, CourseKindInput>;

  const tiersFrom = (v: unknown): FamilyTiers => [0, 1, 2, 3].map((i) => (Array.isArray(v) ? num(v[i]) : 0)) as FamilyTiers;
  const mixFrom = (v: unknown): FamilyMix =>
    Array.isArray(v) ? ([0, 1, 2].map((i) => Math.min(100, num(v[i]))) as FamilyMix) : [...EMPTY_FAMILY.mix];
  const rawFamily = obj(data.family);
  const family = Object.fromEntries(
    FAMILY_KINDS.map((kind): [FamilyKind, FamilyPricing] => {
      const f = obj(rawFamily[kind]);
      if (Object.keys(f).length > 0) {
        return [
          kind,
          {
            enabled: f.enabled === true,
            tierCents: tiersFrom(f.tierCents),
            mix: mixFrom(f.mix),
            sharePercent: Math.min(100, num(f.sharePercent, 100)),
          },
        ];
      }
      // Ganz altes Format: eine Staffel fuer die Kinderkurse = Quran-Familienpreis
      if (kind === "quran" && Array.isArray(data.familyTierCents)) {
        return [kind, { enabled: true, tierCents: tiersFrom(data.familyTierCents), mix: mixFrom(data.familyMix), sharePercent: 100 }];
      }
      return [kind, { ...EMPTY_FAMILY, tierCents: [...EMPTY_FAMILY.tierCents], mix: [...EMPTY_FAMILY.mix] }];
    }),
  ) as Record<FamilyKind, FamilyPricing>;

  const p = obj(data.package);
  const pkg: PackageInput = {
    personsMin: num(p.personsMin),
    personsMax: num(p.personsMax),
    currentPriceCents: numOrNull(p.currentPriceCents),
  };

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
    family,
    package: pkg,
    fixedCosts: fixedCosts.length > 0 ? fixedCosts : DEFAULT_FIXED_COSTS.map((f) => ({ ...f })),
    feePercent: Math.min(100, num(data.feePercent)),
    feeFixedCents: num(data.feeFixedCents),
    supportCents: num(data.supportCents),
    sadaqaCents: num(data.sadaqaCents),
  };
}

// Ob ein gespeicherter Stand schon eine Staffel fuer den Quran-Familienpreis enthaelt
export function hasStoredQuranFamily(raw: unknown) {
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const family = (data.family && typeof data.family === "object" ? data.family : {}) as Record<string, unknown>;
  return !!family.quran || Array.isArray(data.familyTierCents);
}
