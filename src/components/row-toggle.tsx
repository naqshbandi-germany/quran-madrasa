"use client";

import { useState } from "react";

// Knopf "Details" in einer Tabellenzeile: blendet die Zeile mit der ID targetId (direkt darunter)
// ein und aus. Die Detailzeile wird mit hidden gerendert.
export function RowToggle({ targetId, label = "Details" }: { targetId: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={targetId}
      onClick={() => {
        const row = document.getElementById(targetId);
        if (!row) return;
        row.hidden = open;
        setOpen(!open);
      }}
      className="inline-flex items-center gap-1 font-medium text-brand-700 underline"
    >
      {label}
      <span aria-hidden="true" className="text-xs no-underline">
        {open ? "▲" : "▼"}
      </span>
    </button>
  );
}
