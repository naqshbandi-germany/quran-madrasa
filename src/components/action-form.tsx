"use client";

import { createContext, startTransition, useActionState } from "react";

import type { ActionResult } from "@/lib/account-actions";

// Formular fuer Server-Aktionen, die ein Ergebnis ({ ok, message }) zurueckgeben. Der
// SubmitButton darin zeigt "Wird gespeichert …", danach "Gespeichert" oder die Fehlermeldung.
// Abschicken per onSubmit statt action: So setzt React die Felder nach dem Speichern nicht
// zurueck, und bei einem Fehler bleiben die Eingaben stehen.

type FormState = { result: ActionResult | null; seq: number };

export type ActionFormStatus = FormState & { pending: boolean };

export const ActionFormContext = createContext<ActionFormStatus | null>(null);

const INITIAL: FormState = { result: null, seq: 0 };

export function ActionForm({
  action,
  className,
  children,
}: {
  action: (formData: FormData) => Promise<ActionResult | void>;
  className?: string;
  children: React.ReactNode;
}) {
  const [state, run, pending] = useActionState(async (prev: FormState, formData: FormData) => {
    try {
      const result = await action(formData);
      return { result: result ?? { ok: true }, seq: prev.seq + 1 };
    } catch {
      return {
        result: { ok: false, message: "Speichern hat nicht geklappt. Bitte noch einmal versuchen." },
        seq: prev.seq + 1,
      };
    }
  }, INITIAL);

  return (
    <form
      method="post"
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => run(formData));
      }}
    >
      <ActionFormContext value={{ ...state, pending }}>{children}</ActionFormContext>
    </form>
  );
}
