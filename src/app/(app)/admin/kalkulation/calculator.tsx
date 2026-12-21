"use client";

import { useMemo, useState, useTransition } from "react";

import { TrashIcon } from "@/components/icons";
import { ROW_ACTION_DANGER } from "@/components/row-action";
import {
  COURSE_KIND_LABELS,
  COURSE_KINDS,
  FAMILY_KINDS,
  PACKAGE_LABEL,
  QURAN_TARGET_PARTICIPANTS,
  WEEKS_PER_MONTH,
  calculate,
  familyTotal,
  isFamilyKind,
  monthlyCents,
  type BreakEvenIssue,
  type CalcInput,
  type CalcResult,
  type CourseKind,
  type CourseKindInput,
  type FamilyKind,
  type FamilyMix,
  type FamilyPricing,
  type FamilyTiers,
  type FixedCost,
  type MissingPrice,
  type PackageInput,
  type Scenario,
} from "@/lib/calculation";
import { saveCalculation } from "@/lib/calculation-actions";

const euro = (cents: number, digits = 2) =>
  new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(cents / 100);
const euroOrDash = (cents: number | null, digits = 2) => (cents == null ? "–" : euro(cents, digits));
const decimal = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");

const INPUT = "w-full min-w-0 border border-brand-300 bg-white px-2 py-1 text-right text-sm tabular-nums";
const CARD = "border border-gold-400/40 bg-white p-4";

const KIND_HINTS: Record<CourseKind, string> = {
  quran: `Gruppe, Ziel: unter ${QURAN_TARGET_PARTICIPANTS} Teilnehmern`,
  knowledge: "Frontalunterricht, größere Gruppen möglich",
  private: "immer 1 Teilnehmer",
};

const SCENARIOS: { key: Scenario; label: string; detail: string }[] = [
  { key: "bad", label: "Schlechtes Jahr", detail: "Mindestzahl der Kurse" },
  { key: "mid", label: "Mitte", detail: "Durchschnitt" },
  { key: "good", label: "Gutes Jahr", detail: "Höchstzahl der Kurse" },
];

const TIER_LABELS = ["1. Platz", "2. Platz", "3. Platz", "ab 4."] as const;
const MIX_LABELS = ["mit 1 Platz", "mit 2 Plätzen", "mit 3+ Plätzen"] as const;

const ISSUE_TEXT: Record<Exclude<BreakEvenIssue, null>, string> = {
  "price-missing": "Preis fehlt",
  "package-price-missing": "Paketpreis fehlt",
  "net-not-positive": "Erlös pro Platz nach Gebühren ist 0 oder weniger",
};
const missingLabel = (m: MissingPrice) => (m === "package" ? PACKAGE_LABEL : COURSE_KIND_LABELS[m]);
const countOrDash = (n: number | null) => (n == null ? "–" : String(n));
const sameTiers = (a: FamilyTiers, b: FamilyTiers) => a.every((v, i) => v === b[i]);

function countRange(min: number | null, max: number | null) {
  if (min == null && max == null) return "–";
  if (min == null || max == null || min === max) return String(min ?? max);
  return `${min} – ${max}`;
}
function priceRange(min: number | null, max: number | null) {
  if (min == null && max == null) return "–";
  if (min == null || max == null || min === max) return euro((min ?? max) as number);
  return `${euro(min)} – ${euro(max)}`;
}

// Zahlenfeld mit deutschem Komma; meldet jede gueltige Eingabe sofort (Live-Rechnung).
// Mit onClear darf das Feld leer bleiben (Wert null).
function NumberField({
  value,
  onChange,
  onClear,
  scale = 1,
  label,
  placeholder,
  className = "",
}: {
  value: number | null;
  onChange: (value: number) => void;
  onClear?: () => void;
  scale?: number; // 100 fuer Euro-Felder (Wert in Cent)
  label: string;
  placeholder?: string;
  className?: string;
}) {
  const format = (v: number | null) => (v == null ? "" : decimal(v / scale));
  const [text, setText] = useState(format(value));
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    setText(format(value));
  }
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={label}
      title={label}
      placeholder={placeholder}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        if (e.target.value.trim() === "") {
          if (onClear) {
            setLastValue(null);
            onClear();
          }
          return;
        }
        const parsed = Number(e.target.value.replace(/\./g, "").replace(",", "."));
        if (Number.isFinite(parsed) && parsed >= 0) {
          const next = Math.round(parsed * scale);
          setLastValue(next);
          onChange(next);
        }
      }}
      onBlur={() => setText(format(value))}
      className={`${INPUT} ${className}`}
    />
  );
}

function Tile({
  label,
  value,
  detail,
  tone,
  children,
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: "good" | "bad";
  children?: React.ReactNode;
}) {
  const toneClass =
    tone === "good" ? "border-green-600 bg-green-50" : tone === "bad" ? "border-red-600 bg-red-50" : "border-gold-400/40 bg-white";
  return (
    <div className={`border p-3 ${toneClass}`}>
      <p className="text-xs text-brand-700">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-brand-900">{value}</p>
      {detail && <p className="mt-0.5 text-xs text-brand-600">{detail}</p>}
      {children}
    </div>
  );
}

function csvCell(value: string | number) {
  const text = typeof value === "number" ? String(value).replace(".", ",") : value;
  return /[;"\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// Tabelle fuer Excel (Semikolon, Komma als Dezimalzeichen, UTF-8 mit BOM)
function downloadCsv(input: CalcInput, r: CalcResult) {
  const e = (c: number | null) => (c == null ? "" : Math.round(c) / 100);
  const n = (x: number | null) => (x == null ? "" : Math.round(x * 100) / 100);
  const lines: (string | number)[][] = [
    ["Preise", "Einzelpreis", "Familienpreis", "Anteil Familien (%)", "Staffel 1. Platz", "2. Platz", "3. Platz", "ab 4.", "Familien mit 1 (%)", "mit 2 (%)", "mit 3+ (%)", "Ø Familienpreis je Platz", "Ø Plätze je Familie", "Ø Erlös je Platz", "Ø Erlös je Platz nach Gebühren", "Paket-Anteil je Platz"],
    ...COURSE_KINDS.map((kind) => {
      const res = r.kinds[kind];
      const f = isFamilyKind(kind) && input.family[kind].enabled ? input.family[kind] : null;
      return [
        COURSE_KIND_LABELS[kind],
        e(input.kinds[kind].currentPriceCents),
        f ? "ja" : "nein",
        f ? n(f.sharePercent) : "",
        ...(f ? f.tierCents.map((c) => e(c)) : ["", "", "", ""]),
        ...(f ? f.mix.map(n) : ["", "", ""]),
        f ? e(res.familyAvgCents) : "",
        f ? n(res.placesPerFamily) : "",
        e(res.avgPerPlaceCents),
        e(res.netPerPlaceCents),
        e(res.packageGrossPerPlaceCents),
      ];
    }),
    [],
    [PACKAGE_LABEL, "Pakete min. (schlechtes Jahr)", "Pakete max. (gutes Jahr)", "Paketpreis", "Einzelpreise (1 Quran + 2 Wissen)", "Rabatt (%)", "Aufteilung"],
    [
      "1 Quran-Platz + 2 Wissens-Plätze",
      input.package.personsMin,
      input.package.personsMax,
      e(input.package.currentPriceCents),
      e(r.package.singleSumCents),
      n(r.package.discountPercent),
      r.package.splitByPrices ? "nach Einzelpreisen" : "zu gleichen Teilen",
    ],
    [],
    ["Kursart", "Kurse min. (schlechtes Jahr)", "Kurse max. (gutes Jahr)", "Ø Teilnehmer geplant", "Stundensatz", "Std./Woche", "Std./Monat", "Lehrkraft je Kurs/Monat", "Teilnehmer nötig gutes Jahr", "Teilnehmer nötig Mitte", "Teilnehmer nötig schlechtes Jahr", "nur Lehrkraft gutes Jahr", "nur Lehrkraft schlechtes Jahr", "Ø Preis nötig gutes Jahr", "Ø Preis nötig schlechtes Jahr"],
    ...COURSE_KINDS.map((kind) => {
      const k = input.kinds[kind];
      const res = r.kinds[kind];
      return [
        COURSE_KIND_LABELS[kind],
        k.coursesMin,
        k.coursesMax,
        n(res.participants),
        e(k.teacherRateCents),
        n(k.hoursPerWeek),
        n(res.hoursPerMonth),
        e(res.teacherCostPerCourseCents),
        n(res.breakEvenMin),
        n(res.breakEvenMid),
        n(res.breakEvenMax),
        n(res.breakEvenTeacherMin),
        n(res.breakEvenTeacherMax),
        e(res.priceNeededMinCents),
        e(res.priceNeededMaxCents),
      ];
    }),
    [],
    ["Szenario", "Kurse", "Plätze geplant", "Pakete", "Lehrkräfte/Monat", "Fixkostenanteil je Kurs", "Einnahmen", "Gebühren", "Ergebnis/Monat", "Ergebnis/Jahr"],
    ...SCENARIOS.map(({ key, label }) => {
      const s = r.scenarios[key];
      return [
        label,
        n(s.courses),
        n(s.places),
        n(s.packagePersons),
        e(s.teacherCostCents),
        e(s.fixedPerCourseCents),
        e(s.revenueCents),
        e(s.feesCents),
        e(s.resultCents),
        e(s.resultCents == null ? null : s.resultCents * 12),
      ];
    }),
    [],
    ["Fixkosten", "Betrag", "Intervall", "pro Monat"],
    ...input.fixedCosts.map((f) => [f.label, e(f.cents), f.interval === "year" ? "jährlich" : "monatlich", e(monthlyCents(f))]),
    ["Summe", "", "", e(r.fixedCostCents)],
    [],
    ["Zahlungsgebühren Prozent", n(input.feePercent)],
    ["Zahlungsgebühren fest je Zahlung", e(input.feeFixedCents)],
    ["Förderung Fördermitglieder/Monat", e(input.supportCents)],
    ["Förderung Sadaqa/Monat", e(input.sadaqaCents)],
    ["Förderung nach Gebühren/Monat", e(r.fundingCents)],
  ];
  const csv = "\uFEFF" + lines.map((l) => l.map(csvCell).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `kalkulation-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// Familienpreis einer Kursart: Staffel je Platz einer Familie, Familienmix, Anteil Familien
function FamilySection({
  kind,
  family,
  result,
  liveTiers,
  onChange,
}: {
  kind: FamilyKind;
  family: FamilyPricing;
  result: CalcResult;
  liveTiers: FamilyTiers | null;
  onChange: (patch: Partial<FamilyPricing>) => void;
}) {
  const name = COURSE_KIND_LABELS[kind];
  const res = result.kinds[kind];
  const fromStripe = liveTiers != null && sameTiers(family.tierCents, liveTiers);
  return (
    <section className={`${CARD} space-y-3`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-azure-800">Familienpreis {name}</h2>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={family.enabled} onChange={(e) => onChange({ enabled: e.target.checked })} />
          {family.enabled ? "an" : "aus"}
        </label>
      </div>
      {!family.enabled ? (
        <p className="text-xs text-brand-600">Aus: Alle zahlen den Einzelpreis.</p>
      ) : (
        <>
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm text-brand-800">Staffel: Betrag pro Platz einer Familie (Euro)</p>
              {liveTiers && (
                <p className="text-xs">
                  {fromStripe ? (
                    <span className="text-green-800">Wert aus Stripe</span>
                  ) : (
                    <>
                      <span className="font-medium text-brand-900">überschrieben</span>{" "}
                      <button
                        type="button"
                        onClick={() => onChange({ tierCents: liveTiers })}
                        className="font-medium text-azure-800 underline underline-offset-2"
                      >
                        auf Stripe-Wert zurücksetzen
                      </button>
                    </>
                  )}
                </p>
              )}
            </div>
            <div className="mt-1 grid grid-cols-4 gap-2 text-xs text-brand-700">
              {TIER_LABELS.map((label, i) => (
                <label key={label} className="space-y-1">
                  <span>
                    {label}
                    {liveTiers && family.tierCents[i] !== liveTiers[i] && (
                      <span className="block text-brand-500">Stripe {euro(liveTiers[i])}</span>
                    )}
                  </span>
                  <NumberField
                    label={`Familienpreis ${name} ${label}`}
                    value={family.tierCents[i]}
                    scale={100}
                    onChange={(v) => {
                      const next = [...family.tierCents] as FamilyTiers;
                      next[i] = v;
                      onChange({ tierCents: next });
                    }}
                  />
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-brand-600">
              Familie zahlt: 1 Platz {euro(familyTotal(family.tierCents, 1))}, 2 Plätze{" "}
              {euro(familyTotal(family.tierCents, 2))}, 3 Plätze {euro(familyTotal(family.tierCents, 3))}.
            </p>
          </div>
          <div>
            <p className="text-sm text-brand-800">Familienmix: Anteil der Familien (Prozent)</p>
            <div className="mt-1 grid grid-cols-3 gap-2 text-xs text-brand-700">
              {MIX_LABELS.map((label, i) => (
                <label key={label} className="space-y-1">
                  <span>{label}</span>
                  <NumberField
                    label={`${name}: Familien ${label} in Prozent`}
                    value={family.mix[i]}
                    onChange={(v) => {
                      const next = [...family.mix] as FamilyMix;
                      next[i] = Math.min(100, v);
                      onChange({ mix: next });
                    }}
                  />
                </label>
              ))}
            </div>
          </div>
          <label className="grid grid-cols-[1fr_6rem] items-center gap-2 text-xs text-brand-700">
            <span>Anteil der Plätze mit Familienpreis (Prozent); der Rest zahlt den Einzelpreis</span>
            <NumberField
              label={`${name}: Anteil der Plätze mit Familienpreis in Prozent`}
              value={family.sharePercent}
              onChange={(v) => onChange({ sharePercent: Math.min(100, v) })}
            />
          </label>
          <p className="text-sm text-brand-900">
            Ø Familienpreis pro Platz: <strong>{euroOrDash(res.familyAvgCents)}</strong> ({decimal(res.placesPerFamily)}{" "}
            Plätze pro Familie)
          </p>
          <p className="text-xs text-brand-600">
            Vereinfacht: Jeder Platz einer Familie zählt in der Staffel, auch ein Kind in zwei Kursen. Der Familienmix
            muss nicht 100 ergeben. Die feste Gebühr fällt einmal je Familie an.
          </p>
        </>
      )}
    </section>
  );
}

export function Calculator({
  initial,
  liveTiers,
  liveFunding,
  savedAt,
}: {
  initial: CalcInput;
  liveTiers: FamilyTiers | null;
  liveFunding: { supportCents: number; sadaqaCents: number };
  savedAt: string | null;
}) {
  const [input, setInput] = useState<CalcInput>(initial);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, startSaving] = useTransition();
  const result = useMemo(() => calculate(input), [input]);

  function update(patch: Partial<CalcInput>) {
    setInput((current) => ({ ...current, ...patch }));
    setDirty(true);
    setMessage(null);
  }
  function updateKind(kind: CourseKind, patch: Partial<CourseKindInput>) {
    update({ kinds: { ...input.kinds, [kind]: { ...input.kinds[kind], ...patch } } });
  }
  function updateFamily(kind: FamilyKind, patch: Partial<FamilyPricing>) {
    update({ family: { ...input.family, [kind]: { ...input.family[kind], ...patch } } });
  }
  function updatePackage(patch: Partial<PackageInput>) {
    update({ package: { ...input.package, ...patch } });
  }
  function updateFixed(index: number, patch: Partial<FixedCost>) {
    update({ fixedCosts: input.fixedCosts.map((f, i) => (i === index ? { ...f, ...patch } : f)) });
  }

  function save() {
    startSaving(async () => {
      const res = await saveCalculation(input);
      setMessage({ ok: res.ok, text: res.message });
      if (res.ok) setDirty(false);
    });
  }

  const offered = COURSE_KINDS.filter((kind) => result.kinds[kind].offered);
  const overbooked = SCENARIOS.some((s) => result.scenarios[s.key].overbooked.length > 0);

  return (
    <div className="space-y-6">
      {/* Hauptergebnis: noetige Teilnehmer je Kurs */}
      <section className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          {COURSE_KINDS.map((kind) => {
            const k = result.kinds[kind];
            const planned = k.participants;
            const tone =
              !k.offered || k.breakEvenMin == null || k.breakEvenMax == null
                ? undefined
                : planned >= k.breakEvenMax
                  ? "good"
                  : planned < k.breakEvenMin
                    ? "bad"
                    : undefined;
            return (
              <Tile
                key={kind}
                label={`${COURSE_KIND_LABELS[kind]}: nötige Teilnehmer je Kurs`}
                value={k.offered ? countRange(k.breakEvenMin, k.breakEvenMax) : "nicht geplant"}
                detail={
                  k.offered
                    ? [
                        `nur Lehrkraft ${countRange(k.breakEvenTeacherMin, k.breakEvenTeacherMax)}`,
                        kind === "private" ? null : `geplant Ø ${decimal(planned)}`,
                        `Ø Erlös/Platz ${euroOrDash(k.avgPerPlaceCents)}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : "Im guten Jahr keine Kurse eingetragen."
                }
                tone={tone}
              >
                {k.offered && k.issue && <p className="mt-1 text-xs text-red-800">„–“: {ISSUE_TEXT[k.issue]}.</p>}
                {k.breakEvenOverTarget && (
                  <p className="mt-1 text-xs font-medium text-red-800">
                    Über dem Ziel von {QURAN_TARGET_PARTICIPANTS} Teilnehmern: Preise oder Kosten prüfen.
                  </p>
                )}
                {kind === "private" && k.offered && (k.breakEvenMax ?? 0) > 1 && (
                  <p className="mt-1 text-xs text-red-800">Über 1: Der Preis deckt die Kosten nicht.</p>
                )}
                {k.offered && kind !== "private" && k.priceNeededMinCents != null && (
                  <p className="mt-1 text-xs text-brand-500">
                    Bei Ø {decimal(planned)} geplanten Teilnehmern bräuchte es Ø{" "}
                    {priceRange(k.priceNeededMinCents, k.priceNeededMaxCents)} pro Platz.
                  </p>
                )}
              </Tile>
            );
          })}
        </div>
        <p className="text-xs text-brand-600">
          Nötige Teilnehmer = aufgerundet (Lehrkraft je Kurs + Fixkostenanteil je Kurs) ÷ Erlös pro Platz nach Gebühren.
          Der Fixkostenanteil sind die Fixkosten nach Abzug der Förderung, gleichmäßig auf alle Kurse des Jahres
          verteilt. Der niedrige Wert gilt für ein gutes Jahr (Fixkosten auf mehr Kurse), der hohe für ein schlechtes.
          Paket-Plätze zählen mit ihrem Anteil am Paketpreis. Grün: die geplanten Teilnehmer reichen auch im schlechten
          Jahr, rot: nicht einmal im guten.
        </p>
      </section>

      {/* Preise */}
      <section className={`${CARD} space-y-3`}>
        <h2 className="font-semibold text-azure-800">Preise pro Platz und Monat</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="border-b border-brand-200 text-xs text-brand-700">
              <tr>
                <th className="py-2 pr-2 font-medium">Kursart</th>
                <th className="w-28 py-2 pr-2 font-medium">Einzelpreis (Euro)</th>
                <th className="w-32 py-2 pr-2 font-medium">Familienpreis</th>
                <th className="w-28 py-2 pr-2 text-right font-medium">Ø Erlös je Platz</th>
                <th className="w-28 py-2 pr-2 text-right font-medium">nach Gebühren</th>
                <th className="w-28 py-2 pr-2 text-right font-medium">Anteil am Paket</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-100 tabular-nums">
              {COURSE_KINDS.map((kind) => {
                const res = result.kinds[kind];
                const name = COURSE_KIND_LABELS[kind];
                return (
                  <tr key={kind}>
                    <td className="py-2 pr-2 font-medium text-brand-900">{name}</td>
                    <td className="py-2 pr-2">
                      <NumberField
                        label={`${name}: Einzelpreis pro Platz und Monat in Euro`}
                        value={input.kinds[kind].currentPriceCents}
                        scale={100}
                        placeholder="–"
                        onChange={(v) => updateKind(kind, { currentPriceCents: v })}
                        onClear={() => updateKind(kind, { currentPriceCents: null })}
                      />
                    </td>
                    <td className="py-2 pr-2">
                      {isFamilyKind(kind) ? (
                        <label className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={input.family[kind].enabled}
                            onChange={(e) => updateFamily(kind, { enabled: e.target.checked })}
                          />
                          {input.family[kind].enabled ? `an (${decimal(input.family[kind].sharePercent)} %)` : "aus"}
                        </label>
                      ) : (
                        <span className="text-brand-500">–</span>
                      )}
                    </td>
                    <td className="py-2 pr-2 text-right">{euroOrDash(res.avgPerPlaceCents)}</td>
                    <td
                      className={`py-2 pr-2 text-right ${res.netPerPlaceCents != null && res.netPerPlaceCents <= 0 ? "text-red-800" : ""}`}
                    >
                      {euroOrDash(res.netPerPlaceCents)}
                    </td>
                    <td className="py-2 pr-2 text-right">{euroOrDash(res.packageGrossPerPlaceCents)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-brand-600">
          Ø Erlös je Platz: beim Familienpreis der Durchschnitt der Staffel nach Familienmix, gemischt mit dem Einzelpreis
          nach dem Anteil der Plätze mit Familienpreis. Ohne Familienpreis zahlen alle den Einzelpreis.
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        {FAMILY_KINDS.map((kind) => (
          <FamilySection
            key={kind}
            kind={kind}
            family={input.family[kind]}
            result={result}
            liveTiers={kind === "quran" ? liveTiers : null}
            onChange={(patch) => updateFamily(kind, patch)}
          />
        ))}

        {/* Madrasa-Paket */}
        <section className={`${CARD} space-y-3`}>
          <h2 className="font-semibold text-azure-800">{PACKAGE_LABEL}</h2>
          <p className="text-xs text-brand-600">
            Eine Person belegt einen Platz in einem Quran-Kurs und zwei Plätze in Wissenskursen und zahlt dafür den
            Paketpreis. Diese Plätze sind Teil der Kurse unten, sie kommen nicht dazu.
          </p>
          <div className="grid grid-cols-3 gap-2 text-xs text-brand-700">
            <label className="space-y-1">
              <span>Paketpreis (Euro / Monat)</span>
              <NumberField
                label={`${PACKAGE_LABEL}: Preis pro Person und Monat in Euro`}
                value={input.package.currentPriceCents}
                scale={100}
                placeholder="–"
                onChange={(v) => updatePackage({ currentPriceCents: v })}
                onClear={() => updatePackage({ currentPriceCents: null })}
              />
            </label>
            <label className="space-y-1">
              <span>Pakete min. (schlechtes Jahr)</span>
              <NumberField
                label={`${PACKAGE_LABEL}: Personen im schlechten Jahr`}
                value={input.package.personsMin}
                onChange={(v) => {
                  const min = Math.round(v);
                  updatePackage({ personsMin: min, personsMax: Math.max(min, input.package.personsMax) });
                }}
              />
            </label>
            <label className="space-y-1">
              <span>Pakete max. (gutes Jahr)</span>
              <NumberField
                label={`${PACKAGE_LABEL}: Personen im guten Jahr`}
                value={input.package.personsMax}
                onChange={(v) => {
                  const max = Math.round(v);
                  updatePackage({ personsMax: max, personsMin: Math.min(max, input.package.personsMin) });
                }}
              />
            </label>
          </div>
          <p className="text-sm text-brand-900">
            Einzelpreise (1 Quran + 2 Wissen): {euroOrDash(result.package.singleSumCents)}
            {result.package.discountPercent != null &&
              ` · Paket ${decimal(Math.abs(Math.round(result.package.discountPercent * 10) / 10))} % ${result.package.discountPercent >= 0 ? "günstiger" : "teurer"}`}
          </p>
          {overbooked && (
            <p className="text-xs text-red-800">
              Die Pakete belegen mehr Plätze, als die Kurse unten geplant haben. Mehr Kurse oder Teilnehmer eintragen oder
              weniger Pakete.
            </p>
          )}
          <p className="text-xs text-brand-600">
            Für die nötigen Teilnehmer wird der Paketpreis nach Gebühren auf die drei Plätze aufgeteilt,{" "}
            {result.package.splitByPrices
              ? "anteilig nach den Einzelpreisen von Quran- und Wissenskursen."
              : "zu gleichen Teilen (Einzelpreise fehlen)."}
          </p>
        </section>
      </div>

      {/* Kursarten */}
      <section className={`${CARD} space-y-3`}>
        <h2 className="font-semibold text-azure-800">Kurse und Kosten</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[48rem] text-left text-sm">
            <thead className="border-b border-brand-200 text-xs text-brand-700">
              <tr>
                <th className="py-2 pr-2 font-medium">Kursart</th>
                <th className="w-24 py-2 pr-2 font-medium">Kurse min. (schlechtes Jahr)</th>
                <th className="w-24 py-2 pr-2 font-medium">Kurse max. (gutes Jahr)</th>
                <th className="w-24 py-2 pr-2 font-medium">Ø Teilnehmer geplant</th>
                <th className="w-24 py-2 pr-2 font-medium">Lehrkraft € / Std.</th>
                <th className="w-24 py-2 pr-2 font-medium">Std. / Woche je Kurs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-100">
              {COURSE_KINDS.map((kind) => {
                const k = input.kinds[kind];
                const res = result.kinds[kind];
                const name = COURSE_KIND_LABELS[kind];
                return (
                  <tr key={kind}>
                    <td className="py-2 pr-2 align-top">
                      <p className="font-medium text-brand-900">{name}</p>
                      <p className="text-xs text-brand-600">{KIND_HINTS[kind]}</p>
                    </td>
                    <td className="py-2 pr-2 align-top">
                      <NumberField
                        label={`${name}: Kurse im schlechten Jahr`}
                        value={k.coursesMin}
                        onChange={(v) => {
                          const min = Math.round(v);
                          updateKind(kind, { coursesMin: min, coursesMax: Math.max(min, k.coursesMax) });
                        }}
                      />
                    </td>
                    <td className="py-2 pr-2 align-top">
                      <NumberField
                        label={`${name}: Kurse im guten Jahr`}
                        value={k.coursesMax}
                        onChange={(v) => {
                          const max = Math.round(v);
                          updateKind(kind, { coursesMax: max, coursesMin: Math.min(max, k.coursesMin) });
                        }}
                      />
                    </td>
                    <td className="py-2 pr-2 align-top">
                      {kind === "private" ? (
                        <p className="py-1 text-right text-sm tabular-nums">1</p>
                      ) : (
                        <NumberField
                          label={`${name}: geplante durchschnittliche Teilnehmer pro Kurs`}
                          value={Math.round(k.participants * 100)}
                          scale={100}
                          onChange={(v) => updateKind(kind, { participants: v / 100 })}
                        />
                      )}
                      {kind === "quran" && (
                        <p className={`text-right text-xs ${res.overTarget ? "font-medium text-red-800" : "text-brand-500"}`}>
                          Ziel: unter {QURAN_TARGET_PARTICIPANTS}
                        </p>
                      )}
                    </td>
                    <td className="py-2 pr-2 align-top">
                      <NumberField
                        label={`${name}: Stundensatz der Lehrkraft in Euro`}
                        value={k.teacherRateCents}
                        scale={100}
                        onChange={(v) => updateKind(kind, { teacherRateCents: v })}
                      />
                    </td>
                    <td className="py-2 pr-2 align-top">
                      <NumberField
                        label={`${name}: Unterrichtsstunden pro Woche je Kurs`}
                        value={Math.round(k.hoursPerWeek * 100)}
                        scale={100}
                        onChange={(v) => updateKind(kind, { hoursPerWeek: Math.min(168, v / 100) })}
                      />
                      <p className="text-right text-xs text-brand-500">
                        {decimal(res.hoursPerMonth)} / Monat · {euro(res.teacherCostPerCourseCents, 0)}
                      </p>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-brand-600">
          Stunden pro Monat = Stunden pro Woche × {decimal(WEEKS_PER_MONTH)} (52 Wochen / 12 Monate). Die geplanten
          Teilnehmer zählen nur für das Ergebnis unten und den Vergleich (grün/rot); die nötigen Teilnehmer hängen nicht
          davon ab.
        </p>
      </section>

      {/* Szenarien */}
      <section className={`${CARD} space-y-3`}>
        <h2 className="font-semibold text-azure-800">Schlechtes und gutes Jahr</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="border-b border-brand-200 text-xs text-brand-700">
              <tr>
                <th className="py-2 pr-2 font-medium" />
                {SCENARIOS.map((s) => (
                  <th key={s.key} className="py-2 pr-2 text-right font-medium">
                    {s.label}
                    <span className="block font-normal text-brand-600">{s.detail}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-100 tabular-nums">
              <tr>
                <td className="py-2 pr-2">Kurse</td>
                {SCENARIOS.map((s) => (
                  <td key={s.key} className="py-2 pr-2 text-right">
                    {decimal(result.scenarios[s.key].courses)}
                    <span className="block text-xs text-brand-600">
                      {offered.map((kind) => `${decimal(result.scenarios[s.key].kinds[kind].courses)} ${COURSE_KIND_LABELS[kind]}`).join(", ")}
                    </span>
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2 pr-2">Fixkostenanteil je Kurs</td>
                {SCENARIOS.map((s) => (
                  <td key={s.key} className="py-2 pr-2 text-right">
                    {euroOrDash(result.scenarios[s.key].fixedPerCourseCents)}
                  </td>
                ))}
              </tr>
              {offered.map((kind) => (
                <tr key={kind}>
                  <td className="py-2 pr-2">Nötige Teilnehmer {COURSE_KIND_LABELS[kind]}</td>
                  {SCENARIOS.map((s) => {
                    const r = result.scenarios[s.key].kinds[kind];
                    const over = kind === "quran" && (r.breakEven ?? 0) > QURAN_TARGET_PARTICIPANTS;
                    return (
                      <td key={s.key} className={`py-2 pr-2 text-right ${over ? "font-medium text-red-800" : ""}`}>
                        {countOrDash(r.breakEven)}
                        <span className="block text-xs font-normal text-brand-600">
                          nur Lehrkraft {countOrDash(r.breakEvenTeacher)}
                          {r.packagePerCourse > 0 && ` · davon Paket Ø ${decimal(r.packagePerCourse)}`}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr>
                <td className="py-2 pr-2">Plätze geplant</td>
                {SCENARIOS.map((s) => {
                  const sc = result.scenarios[s.key];
                  return (
                    <td key={s.key} className="py-2 pr-2 text-right">
                      {decimal(sc.places)}
                      {sc.packagePersons > 0 && (
                        <span className="block text-xs text-brand-600">{decimal(sc.packagePersons)} Pakete</span>
                      )}
                      {sc.overbooked.length > 0 && (
                        <span className="block text-xs text-red-800">
                          zu wenige Plätze für Pakete: {sc.overbooked.map((k) => COURSE_KIND_LABELS[k]).join(", ")}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="py-2 pr-2">Lehrkräfte pro Monat</td>
                {SCENARIOS.map((s) => (
                  <td key={s.key} className="py-2 pr-2 text-right">
                    {euro(result.scenarios[s.key].teacherCostCents, 0)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2 pr-2">Einnahmen mit geplanten Teilnehmern</td>
                {SCENARIOS.map((s) => (
                  <td key={s.key} className="py-2 pr-2 text-right">
                    {euroOrDash(result.scenarios[s.key].revenueCents, 0)}
                  </td>
                ))}
              </tr>
              <tr className="font-medium">
                <td className="py-2 pr-2">Ergebnis</td>
                {SCENARIOS.map((s) => {
                  const r = result.scenarios[s.key].resultCents;
                  return (
                    <td
                      key={s.key}
                      className={`py-2 pr-2 text-right ${r == null ? "" : r >= 0 ? "text-green-800" : "text-red-800"}`}
                    >
                      {r == null ? "–" : `${euro(r, 0)} / Monat`}
                      {r != null && <span className="block text-xs font-normal">{euro(r * 12, 0)} / Jahr</span>}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-xs text-brand-600">
          Ergebnis = Einnahmen − Zahlungsgebühren − Lehrkräfte − Fixkosten + Förderung, mit den geplanten Ø Teilnehmern.
          Paket-Plätze zahlen den Paketpreis, nicht den Einzel- oder Familienpreis.
          {result.missingPrice.length > 0 && ` Es fehlt der Preis bei: ${result.missingPrice.map(missingLabel).join(", ")}.`}
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Fixkosten */}
        <section className={`${CARD} space-y-2`}>
          <h2 className="font-semibold text-azure-800">Fixkosten</h2>
          {input.fixedCosts.map((f, index) => (
            <div key={index} className="grid grid-cols-[1fr_6rem_7rem_auto] items-center gap-2">
              <input
                type="text"
                value={f.label}
                placeholder="Wofür? z. B. Zoom, Domain"
                aria-label="Bezeichnung der Fixkosten"
                onChange={(e) => updateFixed(index, { label: e.target.value })}
                className="min-w-0 border border-brand-300 bg-white px-2 py-1 text-sm"
              />
              <NumberField
                label={`Betrag in Euro: ${f.label}`}
                value={f.cents}
                scale={100}
                onChange={(v) => updateFixed(index, { cents: v })}
              />
              <select
                value={f.interval}
                aria-label={`Intervall: ${f.label}`}
                onChange={(e) => updateFixed(index, { interval: e.target.value === "year" ? "year" : "month" })}
                className="border border-brand-300 bg-white px-2 py-1 text-sm"
              >
                <option value="month">monatlich</option>
                <option value="year">jährlich</option>
              </select>
              <button
                type="button"
                onClick={() => update({ fixedCosts: input.fixedCosts.filter((_, i) => i !== index) })}
                className={ROW_ACTION_DANGER}
                aria-label={`Fixkosten ${f.label} entfernen`}
              >
                <TrashIcon className="h-4 w-4" />
              </button>
            </div>
          ))}
          <div className="flex items-center justify-between text-sm">
            <button
              type="button"
              onClick={() => update({ fixedCosts: [...input.fixedCosts, { label: "", cents: 0, interval: "month" }] })}
              className="font-medium text-azure-800 underline underline-offset-2"
            >
              Posten hinzufügen
            </button>
            <span className="tabular-nums text-brand-900">
              Summe {euro(result.fixedCostCents)} / Monat ({euro(result.fixedCostCents * 12, 0)} / Jahr)
            </span>
          </div>
          <p className="text-xs text-brand-600">Jährliche Beträge werden durch 12 geteilt.</p>
        </section>

        {/* Gebuehren, Foerderung */}
        <section className={`${CARD} space-y-4`}>
          <div className="space-y-2">
            <h2 className="font-semibold text-azure-800">Zahlungsgebühren</h2>
            <div className="grid grid-cols-2 gap-2 text-xs text-brand-700">
              <label className="space-y-1">
                <span>Prozent vom Betrag</span>
                <NumberField
                  label="Gebühr in Prozent"
                  value={Math.round(input.feePercent * 100)}
                  scale={100}
                  onChange={(v) => update({ feePercent: Math.min(100, v / 100) })}
                />
              </label>
              <label className="space-y-1">
                <span>fest je Zahlung (Euro)</span>
                <NumberField
                  label="Feste Gebühr je Zahlung in Euro"
                  value={input.feeFixedCents}
                  scale={100}
                  onChange={(v) => update({ feeFixedCents: v })}
                />
              </label>
            </div>
            <p className="text-xs text-brand-600">
              Laut Stripe-Preisliste für die meistgenutzte Zahlungsart eintragen. Gerechnet wird mit einer Zahlung pro
              Platz und Monat, beim Familienpreis einer je Familie, beim Paket einer je Person.
            </p>
          </div>

          <div className="space-y-2 border-t border-brand-200 pt-3">
            <h2 className="font-semibold text-azure-800">Förderung pro Monat</h2>
            <p className="text-xs text-brand-600">
              Lieber zurückhaltend schätzen. Aktuell laufen Fördermitgliedschaften über {euro(liveFunding.supportCents)}{" "}
              und Sadaqa-Plätze über {euro(liveFunding.sadaqaCents)} im Monat. Die Förderung senkt die Fixkosten, die
              auf die Kurse umgelegt werden.
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs text-brand-700">
              <label className="space-y-1">
                <span>Fördermitglieder (Euro)</span>
                <NumberField
                  label="Erwartete Fördermitgliedschaften pro Monat in Euro"
                  value={input.supportCents}
                  scale={100}
                  onChange={(v) => update({ supportCents: v })}
                />
              </label>
              <label className="space-y-1">
                <span>Sadaqa-Plätze (Euro)</span>
                <NumberField
                  label="Erwartete Sadaqa-Plätze pro Monat in Euro"
                  value={input.sadaqaCents}
                  scale={100}
                  onChange={(v) => update({ sadaqaCents: v })}
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <button
                type="button"
                onClick={() => update({ supportCents: liveFunding.supportCents, sadaqaCents: liveFunding.sadaqaCents })}
                className="font-medium text-azure-800 underline underline-offset-2"
              >
                Aktuellen Stand übernehmen
              </button>
              <span className="tabular-nums text-brand-900">nach Gebühren {euro(result.fundingCents)}</span>
            </div>
          </div>
        </section>
      </div>

      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-brand-200 bg-brand-50/95 py-3">
        <button type="button" onClick={save} disabled={saving || !dirty} className="btn-primary px-4 py-2 text-sm disabled:opacity-60">
          {saving ? "Wird gespeichert …" : "Speichern"}
        </button>
        <button
          type="button"
          onClick={() => {
            setInput(initial);
            setDirty(false);
            setMessage(null);
          }}
          disabled={!dirty}
          className="border border-brand-300 bg-white px-4 py-2 text-sm font-medium text-brand-900 hover:bg-brand-50 disabled:opacity-60"
        >
          Änderungen verwerfen
        </button>
        <button
          type="button"
          onClick={() => downloadCsv(input, result)}
          className="border border-brand-300 bg-white px-4 py-2 text-sm font-medium text-brand-900 hover:bg-brand-50"
        >
          Als Excel-Tabelle (CSV)
        </button>
        <span role="status" className={`text-sm ${message ? (message.ok ? "text-green-800" : "text-red-800") : "text-brand-600"}`}>
          {message?.text ??
            (dirty
              ? "Nicht gespeichert"
              : savedAt
                ? `Gespeichert am ${new Date(savedAt).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })}`
                : "Noch nichts gespeichert")}
        </span>
      </div>
    </div>
  );
}
