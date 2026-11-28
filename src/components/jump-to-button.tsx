"use client";

import { ACTION_BUTTON } from "@/components/page-header";

// Knopf oben rechts auf Verwaltungsseiten ("Neuen Kurs anlegen" o. Ae.), der zum Formular weiter
// unten springt: scrollt weich hin, klappt ein <details> auf und setzt den Cursor ins erste
// Eingabefeld. Ohne JavaScript funktioniert er als normaler Anker-Link.
export function JumpToButton({ targetId, children }: { targetId: string; children: React.ReactNode }) {
  return (
    <a
      href={`#${targetId}`}
      onClick={(event) => {
        const target = document.getElementById(targetId);
        if (!target) return;
        event.preventDefault();
        const details = target instanceof HTMLDetailsElement ? target : target.querySelector("details");
        if (details) details.open = true;
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        history.replaceState(null, "", `#${targetId}`);
        window.setTimeout(() => {
          const field = target.querySelector<HTMLElement>(
            "input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea",
          );
          field?.focus({ preventScroll: true });
        }, 400);
      }}
      className={ACTION_BUTTON}
    >
      {children}
    </a>
  );
}
