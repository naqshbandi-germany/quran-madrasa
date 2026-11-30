"use client";

import { useActionState, useRef, useState } from "react";

import { DateTimeField } from "@/components/date-time-fields";
import { CalendarIcon } from "@/components/icons";
import { ROW_ACTION } from "@/components/row-action";
import { moveTrial, type MoveTrialState } from "@/lib/trial-actions";

// Probestunde verschieben: Fenster mit neuem Datum, Uhrzeit und Dauer. Die Gaeste bekommen eine
// Mail mit altem und neuem Termin, der Link zum Unterrichtsraum bleibt gleich.
export function TrialMoveButton({
  trialId,
  startsAt,
  durationMin,
  guestCount,
  timeZoneHint,
}: {
  trialId: string;
  // Aktueller Termin als "JJJJ-MM-TTTHH:MM" in der angezeigten Zeitzone
  startsAt: string;
  durationMin: number;
  guestCount: number;
  timeZoneHint?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [state, action, pending] = useActionState<MoveTrialState, FormData>(moveTrial, null);
  const [value, setValue] = useState(startsAt);
  const [duration, setDuration] = useState(String(durationMin));

  return (
    <>
      <button type="button" onClick={() => dialogRef.current?.showModal()} className={ROW_ACTION}>
        <CalendarIcon />
        Verschieben
      </button>
      <dialog
        ref={dialogRef}
        className="w-[min(32rem,calc(100vw-2rem))] overflow-visible whitespace-normal border border-gold-400/60 bg-white p-0 text-left backdrop:bg-black/40"
      >
        <form action={action} className="space-y-4 p-5 text-sm">
          <input type="hidden" name="trialId" value={trialId} />
          <h2 className="text-lg font-semibold text-azure-800">Probestunde verschieben</h2>
          <div className="text-brand-700">
            <label htmlFor={`verschieben-${trialId}-date`}>Neuer Termin{timeZoneHint ? ` (${timeZoneHint})` : ""}</label>
            <DateTimeField
              name="startsAt"
              idPrefix={`verschieben-${trialId}`}
              value={value}
              onChange={setValue}
              notBefore="today"
            />
          </div>
          <label className="block text-brand-700">
            Dauer
            <select
              name="durationMin"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className="mt-1 block border border-brand-300 bg-white px-3 py-2"
            >
              {[30, 45, 60, 90].map((d) => (
                <option key={d} value={d}>
                  {d} Minuten
                </option>
              ))}
            </select>
          </label>
          <p className="text-brand-600">
            {guestCount === 0
              ? "Niemand bekommt eine E-Mail (keine Gäste mit E-Mail-Adresse). Per WhatsApp Eingeladene informierst du selbst."
              : `${guestCount} ${guestCount === 1 ? "Gast bekommt" : "Gäste bekommen"} eine E-Mail mit dem neuen Termin. Der Link bleibt gleich.`}
          </p>
          {state && (
            <p role={state.ok ? "status" : "alert"} className={state.ok ? "text-green-800" : "font-medium text-red-700"}>
              {state.message}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            {!state?.ok && (
              <button type="submit" disabled={pending} className="btn-primary px-4 py-2 disabled:opacity-60">
                {pending ? "Einen Moment …" : "Verschieben"}
              </button>
            )}
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="border border-brand-300 px-4 py-2 text-brand-900 hover:bg-brand-50"
            >
              {state?.ok ? "Schließen" : "Abbrechen"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
