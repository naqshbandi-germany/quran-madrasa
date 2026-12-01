"use client";

import { useState } from "react";

// Umschalter auf "Termin anlegen": Terminserie, Einzelstunde oder Probestunde (wie der Umschalter
// "Zum Kurs / Zur Probestunde einladen"). Die Formulare kommen fertig vom Server.
export type AppointmentKind = "serie" | "einzel" | "probestunde";

const TABS: { key: AppointmentKind; label: string }[] = [
  { key: "serie", label: "Terminserie anlegen" },
  { key: "einzel", label: "Einzeltermin anlegen" },
  { key: "probestunde", label: "Probestunde anlegen" },
];

export function AppointmentTabs({
  initial,
  panels,
}: {
  initial: AppointmentKind;
  panels: Record<AppointmentKind, React.ReactNode>;
}) {
  const [kind, setKind] = useState<AppointmentKind>(initial);
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Art des Termins" className="inline-flex flex-wrap border border-brand-300 bg-white text-sm">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={kind === t.key}
            onClick={() => setKind(t.key)}
            className={`px-4 py-2 font-medium ${kind === t.key ? "bg-azure-800 text-white" : "text-brand-700 hover:bg-brand-50"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {TABS.map((t) => (
        // Alle Formulare bleiben im DOM (Eingaben gehen beim Umschalten nicht verloren).
        <div key={t.key} role="tabpanel" hidden={kind !== t.key}>
          {panels[t.key]}
        </div>
      ))}
    </div>
  );
}
