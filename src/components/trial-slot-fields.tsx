"use client";

import { DateTimeField, fieldClass } from "@/components/date-time-fields";
import { TRIAL_DURATIONS } from "@/lib/trial-durations";

// Termin einer Probestunde: Datum, Uhrzeit, Dauer und Hinweis. Gemeinsamer Baustein fuer
// "Schüler einladen > Zur Probestunde einladen" und "Termin anlegen > Probestunde", damit beide
// Masken immer gleich bleiben.
export function TrialSlotFields({
  idPrefix,
  startsAtName,
  durationName,
  startsAt,
  onStartsAtChange,
  duration,
  onDurationChange,
  timeZoneHint,
  error,
}: {
  idPrefix: string;
  startsAtName: string;
  durationName: string;
  startsAt: string;
  onStartsAtChange: (value: string) => void;
  duration: string;
  onDurationChange: (value: string) => void;
  timeZoneHint?: string;
  error?: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-3">
        <div className="min-w-[20rem] text-sm text-brand-800">
          <label htmlFor={`${idPrefix}-date`}>Datum und Uhrzeit</label>
          <DateTimeField
            name={startsAtName}
            idPrefix={idPrefix}
            value={startsAt}
            onChange={onStartsAtChange}
            notBefore="today"
            invalid={Boolean(error)}
          />
        </div>
        <label className="text-sm text-brand-800">
          Dauer
          <select
            name={durationName}
            value={duration}
            onChange={(e) => onDurationChange(e.target.value)}
            className={`${fieldClass()} block`}
          >
            {TRIAL_DURATIONS.map((d) => (
              <option key={d} value={d}>
                {d} Minuten
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <p className="text-xs text-brand-600">
        Ein gemeinsamer Termin für alle Eingeladenen{timeZoneHint ? `, Uhrzeit in ${timeZoneHint}` : ""}. Es entsteht
        sofort ein Zoom-Link. Die Eingeladenen brauchen kein Konto: Sie bekommen den Link mit Kalendereintrag und werden
        einen Tag und eine Stunde vorher erinnert. Die Probestunde erscheint unter „Termine“.
      </p>
    </div>
  );
}
