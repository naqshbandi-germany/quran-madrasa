"use client";

import { ChevronRightIcon } from "@/components/icons";

// Klappt in einer Tabelle die Detailzeile (ID targetId, mit hidden gerendert) auf und zu. Es kann
// mehrere Ausloeser fuer dieselbe Zeile geben (Pfeil vorn, Teilnehmer-Namen); sie teilen sich den
// Zustand ueber aria-expanded, der Pfeil dreht sich beim Aufklappen nach unten.
function toggle(targetId: string) {
  const row = document.getElementById(targetId);
  if (!row) return;
  row.hidden = !row.hidden;
  document
    .querySelectorAll(`[aria-controls="${targetId}"]`)
    .forEach((el) => el.setAttribute("aria-expanded", String(!row.hidden)));
}

// Pfeil am Anfang der Zeile.
export function RowToggle({ targetId, label = "Details anzeigen" }: { targetId: string; label?: string }) {
  return (
    <button
      type="button"
      aria-expanded="false"
      aria-controls={targetId}
      aria-label={label}
      title={label}
      onClick={() => toggle(targetId)}
      className="group -m-1 p-1 text-azure-800 hover:bg-azure-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-azure-700"
    >
      <ChevronRightIcon className="h-4 w-4 transition-transform group-aria-expanded:rotate-90" />
    </button>
  );
}

// Beliebiger Inhalt (z. B. die Teilnehmer-Namen) als Ausloeser fuer dieselbe Detailzeile.
export function RowToggleText({ targetId, children }: { targetId: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-expanded="false"
      aria-controls={targetId}
      onClick={() => toggle(targetId)}
      className="text-left text-azure-800 underline decoration-azure-800/40 underline-offset-2 hover:decoration-azure-800"
    >
      {children}
    </button>
  );
}
