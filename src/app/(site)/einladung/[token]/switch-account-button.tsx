"use client";

import { signOutHere } from "@/lib/sign-out";

// Meldet das aktuelle Konto ab und kommt zur Einladung zurueck (dort: anmelden oder Konto anlegen).
export function SwitchAccountButton({ callbackUrl }: { callbackUrl: string }) {
  return (
    <button
      type="button"
      onClick={() => signOutHere(callbackUrl)}
      className="btn-primary btn-display px-5 py-2.5"
    >
      Konto wechseln
    </button>
  );
}
