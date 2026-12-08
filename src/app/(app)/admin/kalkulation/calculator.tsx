"use client";

import { useMemo, useState, useTransition } from "react";

import { TrashIcon } from "@/components/icons";
import { ROW_ACTION_DANGER } from "@/components/row-action";
import { calculate, familyTotal, type CalcCourse, type CalcInput, type CourseResult } from "@/lib/calculation";
import { saveCalculation } from "@/lib/calculation-actions";

export type LiveCourse = {
  courseId: string;
  title: string;
  teacher: string;
  family: boolean;
  priceCents: number;
  hoursPerMonth: number;
  participants: number;
  fundedPlaces: number;
  maxParticipants: number | null;
  hidden: boolean;
};

const euro = (cents: number, digits = 2) =>
  new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(cents / 100);

const INPUT = "w-full min-w-0 border border-brand-300 bg-white px-2 py-1 text-right text-sm tabular-nums";
const CARD = "border border-gold-400/40 bg-white p-4";

// Zahlenfeld mit deutschem Komma; meldet jede gueltige Eingabe sofort (Live-Rechnung).
function NumberField({
  value,
  onChange,
  scale = 1,
  label,
  className = "",
  step,
}: {
  value: number;
  onChange: (value: number) => void;
  scale?: number; // 100 fuer Euro-Felder (Wert in Cent)
  label: string;
  className?: string;
  step?: string;
}) {
  const format = (v: number) => String(Math.round((v / scale) * 100) / 100).replace(".", ",");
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
      value={text}
      data-step={step}
      onChange={(e) => {
        setText(e.target.value);
        const parsed = Number(e.target.value.replace(/\./g, "").replace(",", "."));
        if (e.target.value.trim() !== "" && Number.isFinite(parsed) && parsed >= 0) {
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

function Tile({ label, value, detail, tone }: { label: string; value: string; detail?: string; tone?: "good" | "bad" }) {
  const toneClass =
    tone === "good" ? "border-green-600 bg-green-50" : tone === "bad" ? "border-red-600 bg-red-50" : "border-gold-400/40 bg-white";
  return (
    <div className={`border p-3 ${toneClass}`}>
      <p className="text-xs text-brand-700">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-brand-900">{value}</p>
      {detail && <p className="mt-0.5 text-xs text-brand-600">{detail}</p>}
    </div>
  );
}

// Je Kurs: geplante Teilnehmer (Balken) gegen die noetige Zahl (Strich: Lehrkraft gedeckt,
// gestrichelt: zusaetzlich Anteil an den Fixkosten) und die Hoechstzahl (Kappe).
function ParticipantsChart({ courses }: { courses: CourseResult[] }) {
  const rows = courses.filter((c) => c.active);
  if (rows.length === 0) return null;
  const scaleMax = Math.max(
    5,
    ...rows.map((c) => Math.max(c.participants, c.breakEvenFull ?? 0, c.breakEvenTeacher ?? 0, c.maxParticipants ?? 0)),
  );
  const pct = (n: number) => `${Math.min(100, (n / scaleMax) * 100)}%`;
  return (
    <div className={CARD}>
      <h2 className="font-semibold text-azure-800">Teilnehmer je Kurs: geplant und nötig</h2>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-brand-700">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 rounded-sm bg-green-700" /> geplant, trägt sich
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 rounded-sm bg-red-700" /> geplant, reicht nicht
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-0.5 bg-brand-900" /> nötig für die Lehrkraft
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-0 border-l-2 border-dashed border-azure-800" /> nötig mit Fixkostenanteil
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-1.5 bg-brand-300" /> Höchstzahl
        </span>
      </div>
      <ul className="mt-4 space-y-3">
        {rows.map((c) => {
          const needed = c.breakEvenFull ?? c.breakEvenTeacher;
          const ok = needed != null && c.participants >= needed;
          const missing = needed != null ? Math.max(0, needed - c.participants) : null;
          const overCap = needed != null && c.maxParticipants != null && needed > c.maxParticipants;
          const tip = `${c.title}: ${c.participants} geplant, nötig ${c.breakEvenTeacher ?? "–"} (Lehrkraft) bzw. ${c.breakEvenFull ?? "–"} (mit Fixkosten)${c.maxParticipants != null ? `, höchstens ${c.maxParticipants}` : ""}`;
          return (
            <li key={`${c.courseId ?? "plan"}-${c.title}`} className="grid gap-1 sm:grid-cols-[14rem_1fr] sm:items-center sm:gap-3" title={tip}>
              <div className="min-w-0 text-sm">
                <p className="truncate font-medium text-brand-900">{c.title || "Geplanter Kurs"}</p>
                <p className="text-xs text-brand-700">
                  {needed == null
                    ? "Preis 0 €: trägt sich nie"
                    : ok
                      ? `trägt sich (${c.participants} von nötig ${needed})`
                      : `fehlen ${missing} (${c.participants} von nötig ${needed})`}
                  {overCap && " · mehr als Höchstzahl"}
                </p>
              </div>
              <div className="relative h-6 bg-brand-50" role="img" aria-label={tip}>
                <div
                  className={`absolute inset-y-1 left-0 rounded-r ${ok ? "bg-green-700" : "bg-red-700"}`}
                  style={{ width: pct(c.participants) }}
                />
                {c.maxParticipants != null && (
                  <div className="absolute inset-y-0 w-1.5 bg-brand-300" style={{ left: pct(c.maxParticipants) }} />
                )}
                {c.breakEvenTeacher != null && (
                  <div className="absolute -inset-y-0.5 w-0.5 bg-brand-900" style={{ left: pct(c.breakEvenTeacher) }} />
                )}
                {c.breakEvenFull != null && (
                  <div
                    className="absolute -inset-y-0.5 border-l-2 border-dashed border-azure-800"
                    style={{ left: pct(c.breakEvenFull) }}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-1 grid sm:grid-cols-[14rem_1fr] sm:gap-3">
        <span />
        <div className="flex justify-between text-xs tabular-nums text-brand-600">
          <span>0</span>
          <span>{Math.round(scaleMax / 2)}</span>
          <span>{scaleMax} Teilnehmer</span>
        </div>
      </div>
    </div>
  );
}

function csvCell(value: string | number) {
  const text = typeof value === "number" ? String(value).replace(".", ",") : value;
  return /[;"\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// Tabelle fuer Excel (Semikolon, Komma als Dezimalzeichen, UTF-8 mit BOM)
function downloadCsv(input: CalcInput) {
  const r = calculate(input);
  const e = (c: number | null) => (c == null ? "" : Math.round(c) / 100);
  const lines: (string | number)[][] = [
    ["Kurs", "aktiv", "Preis/Platz (Ø)", "Stundensatz", "Stunden/Monat", "Teilnehmer", "davon Förderplätze", "Höchstzahl", "Einnahmen", "Gebühren", "Lehrkraft", "Fixkostenanteil", "Ergebnis inkl. Fixkosten", "nötig (Lehrkraft)", "nötig (mit Fixkosten)", "Preis nötig", "Ausgleich allein hier"],
    ...r.courses.map((c) => [
      c.title,
      c.active ? "ja" : "nein",
      e(c.perPlaceCents),
      e(c.teacherRateCents),
      c.hoursPerMonth,
      c.participants,
      c.fundedPlaces,
      c.maxParticipants ?? "",
      e(c.revenueCents),
      e(c.feesCents),
      e(c.teacherCostCents),
      e(c.fixedShareCents),
      e(c.marginCents - c.fixedShareCents),
      c.breakEvenTeacher ?? "",
      c.breakEvenFull ?? "",
      e(c.priceNeededCents),
      c.extraToBalance ?? "",
    ]),
    [],
    ["Fixkosten"],
    ...input.fixedCosts.map((f) => [f.label, "", e(f.cents)]),
    [],
    ["Summe pro Monat"],
    ["Einnahmen Kurse", "", e(r.revenueCents)],
    ["Zahlungsgebühren", "", e(-r.feesCents)],
    ["Lehrkräfte", "", e(-r.teacherCostCents)],
    ["Fixkosten", "", e(-r.fixedCostCents)],
    ["Förderung (Fördermitglieder, Sadaqa)", "", e(r.fundingCents)],
    ["Ergebnis", "", e(r.resultCents)],
  ];
  const csv = "﻿" + lines.map((l) => l.map(csvCell).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `kalkulation-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function Calculator({
  initial,
  live,
  liveTiers,
  liveFunding,
  savedAt,
}: {
  initial: CalcInput;
  live: LiveCourse[];
  liveTiers: CalcInput["familyTierCents"] | null;
  liveFunding: { supportCents: number; sadaqaCents: number };
  savedAt: string | null;
}) {
  const [input, setInput] = useState<CalcInput>(initial);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, startSaving] = useTransition();
  const result = useMemo(() => calculate(input), [input]);
  const liveById = new Map(live.map((c) => [c.courseId, c]));

  function update(patch: Partial<CalcInput>) {
    setInput((current) => ({ ...current, ...patch }));
    setDirty(true);
    setMessage(null);
  }
  function updateCourse(index: number, patch: Partial<CalcCourse>) {
    update({ courses: input.courses.map((c, i) => (i === index ? { ...c, ...patch } : c)) });
  }

  function save() {
    startSaving(async () => {
      const res = await saveCalculation(input);
      setMessage({ ok: res.ok, text: res.message });
      if (res.ok) setDirty(false);
    });
  }

  const good = result.resultCents >= 0;
  const familyAvg = result.family;

  return (
    <div className="space-y-6">
      {/* Ergebnis */}
      <section className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Tile label="Einnahmen Kurse" value={euro(result.revenueCents, 0)} />
          <Tile label="Lehrkräfte" value={`− ${euro(result.teacherCostCents, 0)}`} />
          <Tile label="Fixkosten" value={`− ${euro(result.fixedCostCents, 0)}`} />
          <Tile label="Zahlungsgebühren" value={`− ${euro(result.feesCents, 0)}`} />
          <Tile label="Förderung" value={`+ ${euro(result.fundingCents, 0)}`} detail="Fördermitglieder und Sadaqa" />
          <Tile
            label="Ergebnis pro Monat"
            value={euro(result.resultCents, 0)}
            detail={good ? "Das Projekt trägt sich." : "Das Projekt trägt sich noch nicht."}
            tone={good ? "good" : "bad"}
          />
        </div>
        {result.gap && (
          <p role="status" className="border border-red-200 bg-red-50 p-3 text-sm text-red-900">
            Zum Ausgleich fehlen <strong>{euro(-result.resultCents, 0)} im Monat</strong>. Das entspricht etwa{" "}
            {[
              result.gap.familyPlaces != null && `${result.gap.familyPlaces} weiteren Kinderplätzen (Familienpreis)`,
              result.gap.fixedPlaces != null && `${result.gap.fixedPlaces} weiteren Plätzen in Kursen mit festem Preis`,
            ]
              .filter(Boolean)
              .join(" oder ")}
            . Die Spalte „Ausgleich hier“ zeigt, wie viele Teilnehmer zusätzlich allein in einem Kurs reichen würden,
            zum Beispiel in einem Wissenskurs statt in den Kinderkursen.
          </p>
        )}
      </section>

      <ParticipantsChart courses={result.courses} />

      {/* Kurse */}
      <section className={`${CARD} space-y-3`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold text-azure-800">Kurse</h2>
          <p className="text-xs text-brand-600">
            Graue Zahlen: aktueller Stand in der Datenbank. Stunden pro Monat aus dem Stundenplan (Wochenzeiten × 4,33).
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[66rem] text-left text-sm">
            <thead className="border-b border-brand-200 text-xs text-brand-700">
              <tr>
                <th className="py-2 pr-2 font-medium">Mit</th>
                <th className="py-2 pr-2 font-medium">Kurs</th>
                <th className="w-24 py-2 pr-2 font-medium">Preis / Platz</th>
                <th className="w-24 py-2 pr-2 font-medium">Lehrkraft € / Std.</th>
                <th className="w-20 py-2 pr-2 font-medium">Std. / Monat</th>
                <th className="w-20 py-2 pr-2 font-medium">Teilnehmer</th>
                <th className="w-20 py-2 pr-2 font-medium">davon Förder&shy;plätze</th>
                <th className="py-2 pr-2 text-right font-medium">Ergebnis / Monat</th>
                <th className="py-2 pr-2 text-right font-medium">nötig</th>
                <th className="py-2 pr-2 text-right font-medium">Preis nötig</th>
                <th className="py-2 pr-2 text-right font-medium" title="Zusätzliche zahlende Teilnehmer allein in diesem Kurs, die das Minus insgesamt ausgleichen">
                  Ausgleich hier
                </th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-100">
              {result.courses.map((c, index) => {
                const lc = c.courseId ? liveById.get(c.courseId) : undefined;
                const after = c.marginCents - c.fixedShareCents;
                return (
                  <tr key={`${c.courseId ?? "plan"}-${index}`} className={c.active ? "" : "opacity-50"}>
                    <td className="py-2 pr-2 align-top">
                      <input
                        type="checkbox"
                        checked={c.active}
                        onChange={(e) => updateCourse(index, { active: e.target.checked })}
                        aria-label={`${c.title} in die Rechnung einbeziehen`}
                        className="mt-1 h-4 w-4"
                      />
                    </td>
                    <td className="py-2 pr-2 align-top">
                      {c.courseId ? (
                        <>
                          <p className="font-medium text-brand-900">{c.title}</p>
                          <p className="text-xs text-brand-600">
                            {lc?.teacher}
                            {lc?.hidden && " · versteckt"}
                            {c.maxParticipants != null && ` · höchstens ${c.maxParticipants}`}
                          </p>
                        </>
                      ) : (
                        <input
                          type="text"
                          value={c.title}
                          placeholder="Geplanter Kurs"
                          aria-label="Name des geplanten Kurses"
                          onChange={(e) => updateCourse(index, { title: e.target.value })}
                          className="w-full border border-brand-300 bg-white px-2 py-1 text-sm"
                        />
                      )}
                      {!c.courseId && (
                        <label className="mt-1 flex items-center gap-1 text-xs text-brand-700">
                          <input
                            type="checkbox"
                            checked={c.family}
                            onChange={(e) => updateCourse(index, { family: e.target.checked })}
                          />
                          Familienpreis
                        </label>
                      )}
                    </td>
                    <td className="py-2 pr-2 align-top">
                      {c.family ? (
                        <p className="py-1 text-right text-sm tabular-nums" title="Durchschnitt nach Familienmix (unten)">
                          Ø {euro(familyAvg.perPlaceCents)}
                        </p>
                      ) : (
                        <NumberField
                          label={`Preis pro Platz in Euro: ${c.title}`}
                          value={c.priceCents}
                          scale={100}
                          onChange={(v) => updateCourse(index, { priceCents: v })}
                        />
                      )}
                      {lc && !c.family && lc.priceCents !== c.priceCents && (
                        <p className="text-right text-xs text-brand-500">aktuell {euro(lc.priceCents)}</p>
                      )}
                    </td>
                    <td className="py-2 pr-2 align-top">
                      <NumberField
                        label={`Stundensatz der Lehrkraft in Euro: ${c.title}`}
                        value={c.teacherRateCents}
                        scale={100}
                        onChange={(v) => updateCourse(index, { teacherRateCents: v })}
                      />
                    </td>
                    <td className="py-2 pr-2 align-top">
                      <NumberField
                        label={`Unterrichtsstunden pro Monat: ${c.title}`}
                        value={Math.round(c.hoursPerMonth * 100)}
                        scale={100}
                        onChange={(v) => updateCourse(index, { hoursPerMonth: v / 100 })}
                      />
                      {lc && lc.hoursPerMonth !== c.hoursPerMonth && (
                        <p className="text-right text-xs text-brand-500">Plan {String(lc.hoursPerMonth).replace(".", ",")}</p>
                      )}
                    </td>
                    <td className="py-2 pr-2 align-top">
                      <NumberField
                        label={`Geplante Teilnehmer: ${c.title}`}
                        value={c.participants}
                        onChange={(v) => updateCourse(index, { participants: Math.round(v) })}
                      />
                      {lc && <p className="text-right text-xs text-brand-500">aktuell {lc.participants}</p>}
                    </td>
                    <td className="py-2 pr-2 align-top">
                      <NumberField
                        label={`Davon Plätze aus dem Fördertopf: ${c.title}`}
                        value={c.fundedPlaces}
                        onChange={(v) => updateCourse(index, { fundedPlaces: Math.round(v) })}
                      />
                      {lc && lc.fundedPlaces > 0 && (
                        <p className="text-right text-xs text-brand-500">aktuell {lc.fundedPlaces}</p>
                      )}
                    </td>
                    <td
                      className={`py-2 pr-2 text-right align-top font-medium tabular-nums ${after >= 0 ? "text-green-800" : "text-red-800"}`}
                      title={`Einnahmen ${euro(c.revenueCents)} − Gebühren ${euro(c.feesCents)} − Lehrkraft ${euro(c.teacherCostCents)} − Fixkostenanteil ${euro(c.fixedShareCents)}`}
                    >
                      {euro(after, 0)}
                      <span className="block text-xs font-normal text-brand-600">ohne Fixk. {euro(c.marginCents, 0)}</span>
                    </td>
                    <td className="py-2 pr-2 text-right align-top tabular-nums">
                      {c.breakEvenFull ?? "–"}
                      <span className="block text-xs text-brand-600">nur Lehrkr. {c.breakEvenTeacher ?? "–"}</span>
                    </td>
                    <td className="py-2 pr-2 text-right align-top tabular-nums" title="Preis pro Platz, bei dem sich der Kurs mit den geplanten Teilnehmern trägt (inkl. Fixkostenanteil)">
                      {c.priceNeededCents != null ? euro(c.priceNeededCents) : "–"}
                    </td>
                    <td className="py-2 pr-2 text-right align-top tabular-nums">
                      {c.extraToBalance != null ? `+${c.extraToBalance}` : "–"}
                      {c.extraToBalance != null && (
                        <span className="block text-xs text-brand-600">
                          {c.maxParticipants != null && c.participants + c.extraToBalance > c.maxParticipants
                            ? "über Höchstzahl"
                            : `dann ${c.participants + c.extraToBalance}`}
                        </span>
                      )}
                    </td>
                    <td className="py-2 text-right align-top">
                      {!c.courseId && (
                        <button
                          type="button"
                          onClick={() => update({ courses: input.courses.filter((_, i) => i !== index) })}
                          className={ROW_ACTION_DANGER}
                          aria-label="Geplanten Kurs entfernen"
                        >
                          <TrashIcon className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <button
          type="button"
          onClick={() =>
            update({
              courses: [
                ...input.courses,
                {
                  courseId: null,
                  title: "",
                  family: false,
                  priceCents: 0,
                  teacherRateCents: 0,
                  hoursPerMonth: 0,
                  participants: 0,
                  fundedPlaces: 0,
                  maxParticipants: null,
                  active: true,
                },
              ],
            })
          }
          className="text-sm font-medium text-azure-800 underline underline-offset-2"
        >
          Geplanten Kurs hinzufügen
        </button>
        <p className="text-xs text-brand-600">
          „nötig“: Teilnehmer (inklusive Förderplätze), ab denen der Kurs Lehrkraft und seinen gleichen Anteil an den
          Fixkosten deckt. „Preis nötig“: Preis pro Platz, bei dem das mit den geplanten Teilnehmern klappt.
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Familienpreis */}
        <section className={`${CARD} space-y-3`}>
          <h2 className="font-semibold text-azure-800">Familienpreis</h2>
          <div>
            <p className="text-sm text-brand-800">Betrag pro Platz einer Familie (Euro)</p>
            <div className="mt-1 grid grid-cols-4 gap-2 text-xs text-brand-700">
              {(["1. Platz", "2. Platz", "3. Platz", "ab 4."] as const).map((label, i) => (
                <label key={label} className="space-y-1">
                  <span>{label}</span>
                  <NumberField
                    label={`Familienpreis ${label}`}
                    value={input.familyTierCents[i]}
                    scale={100}
                    onChange={(v) => {
                      const next = [...input.familyTierCents] as CalcInput["familyTierCents"];
                      next[i] = v;
                      update({ familyTierCents: next });
                    }}
                  />
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-brand-600">
              Familie zahlt: 1 Kind {euro(familyTotal(input.familyTierCents, 1), 0)}, 2 Kinder{" "}
              {euro(familyTotal(input.familyTierCents, 2), 0)}, 3 Kinder {euro(familyTotal(input.familyTierCents, 3), 0)}.
              {liveTiers && (
                <>
                  {" "}
                  <button
                    type="button"
                    onClick={() => update({ familyTierCents: liveTiers })}
                    className="font-medium text-azure-800 underline"
                  >
                    Staffel aus Stripe übernehmen
                  </button>
                </>
              )}
            </p>
          </div>
          <div>
            <p className="text-sm text-brand-800">Familienmix: Anteil der Familien (Prozent)</p>
            <div className="mt-1 grid grid-cols-3 gap-2 text-xs text-brand-700">
              {(["mit 1 Kind", "mit 2 Kindern", "mit 3+ Kindern"] as const).map((label, i) => (
                <label key={label} className="space-y-1">
                  <span>{label}</span>
                  <NumberField
                    label={`Familien ${label} in Prozent`}
                    value={input.familyMix[i]}
                    onChange={(v) => {
                      const next = [...input.familyMix] as CalcInput["familyMix"];
                      next[i] = Math.min(100, v);
                      update({ familyMix: next });
                    }}
                  />
                </label>
              ))}
            </div>
            <p className="mt-2 text-sm text-brand-900">
              Ø Einnahme pro Kinderplatz: <strong>{euro(familyAvg.perPlaceCents)}</strong> (
              {String(Math.round(familyAvg.placesPerPayment * 10) / 10).replace(".", ",")} Plätze pro Familie)
            </p>
            <p className="text-xs text-brand-600">
              Vereinfacht: Jede Familie hat alle Kinder in Kinderkursen mit Familienpreis; ein Kind in zwei Kursen zählt
              wie zwei Kinder.
            </p>
          </div>
        </section>

        {/* Fixkosten, Gebuehren, Foerderung */}
        <section className={`${CARD} space-y-4`}>
          <div className="space-y-2">
            <h2 className="font-semibold text-azure-800">Fixkosten pro Monat</h2>
            {input.fixedCosts.map((f, index) => (
              <div key={index} className="grid grid-cols-[1fr_7rem_auto] items-center gap-2">
                <input
                  type="text"
                  value={f.label}
                  placeholder="z. B. Hosting, Zoom, Betreuung"
                  aria-label="Bezeichnung der Fixkosten"
                  onChange={(e) =>
                    update({ fixedCosts: input.fixedCosts.map((x, i) => (i === index ? { ...x, label: e.target.value } : x)) })
                  }
                  className="min-w-0 border border-brand-300 bg-white px-2 py-1 text-sm"
                />
                <NumberField
                  label={`Betrag in Euro: ${f.label}`}
                  value={f.cents}
                  scale={100}
                  onChange={(v) =>
                    update({ fixedCosts: input.fixedCosts.map((x, i) => (i === index ? { ...x, cents: v } : x)) })
                  }
                />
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
                onClick={() => update({ fixedCosts: [...input.fixedCosts, { label: "", cents: 0 }] })}
                className="font-medium text-azure-800 underline underline-offset-2"
              >
                Posten hinzufügen
              </button>
              <span className="tabular-nums text-brand-900">Summe {euro(result.fixedCostCents)}</span>
            </div>
          </div>

          <div className="space-y-2 border-t border-brand-200 pt-3">
            <h2 className="font-semibold text-azure-800">Zahlungsgebühren</h2>
            <div className="grid grid-cols-2 gap-2 text-xs text-brand-700">
              <label className="space-y-1">
                <span>Prozent vom Betrag</span>
                <NumberField
                  label="Gebühr in Prozent"
                  value={Math.round(input.feePercent * 100)}
                  scale={100}
                  onChange={(v) => update({ feePercent: v / 100 })}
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
            <p className="text-xs text-brand-600">Laut Stripe-Preisliste für die meistgenutzte Zahlungsart eintragen.</p>
          </div>

          <div className="space-y-2 border-t border-brand-200 pt-3">
            <h2 className="font-semibold text-azure-800">Förderung pro Monat</h2>
            <p className="text-xs text-brand-600">
              Lieber zurückhaltend schätzen. Aktuell laufen Fördermitgliedschaften über {euro(liveFunding.supportCents)}{" "}
              und Sadaqa-Plätze über {euro(liveFunding.sadaqaCents)} im Monat.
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
            <button
              type="button"
              onClick={() => update({ supportCents: liveFunding.supportCents, sadaqaCents: liveFunding.sadaqaCents })}
              className="text-sm font-medium text-azure-800 underline underline-offset-2"
            >
              Aktuellen Stand übernehmen
            </button>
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
          onClick={() => downloadCsv(input)}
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
