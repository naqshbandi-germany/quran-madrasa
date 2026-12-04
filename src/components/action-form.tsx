"use client";

import { createContext, startTransition, useActionState, useEffect, useRef } from "react";

import type { ActionResult } from "@/lib/account-actions";

// Formular fuer Server-Aktionen, die ein Ergebnis ({ ok, message, errors }) zurueckgeben. Der
// SubmitButton darin zeigt "Wird gespeichert …", danach "Gespeichert" oder die Fehlermeldung.
// Felder, die in errors genannt sind (Schluessel = name des Feldes), werden markiert (dezent
// rot, siehe [data-field-error] in globals.css), das erste bekommt den Fokus. Die Markierung
// verschwindet, sobald man das Feld aendert oder erneut absendet.
// Abschicken per onSubmit statt action: So setzt React die Felder nach dem Speichern nicht
// zurueck, und bei einem Fehler bleiben die Eingaben stehen.

type FormState = { result: ActionResult | null; seq: number };

export type ActionFormStatus = FormState & { pending: boolean };

export const ActionFormContext = createContext<ActionFormStatus | null>(null);

const INITIAL: FormState = { result: null, seq: 0 };
const MARK = "data-field-error";

export function ActionForm({
  action,
  className,
  children,
}: {
  action: (formData: FormData) => Promise<ActionResult | void>;
  className?: string;
  children: React.ReactNode;
}) {
  const formRef = useRef<HTMLFormElement>(null);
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

  // Nach jedem Ergebnis: alte Markierungen weg, Felder aus errors markieren.
  useEffect(() => {
    const form = formRef.current;
    if (!form || state.seq === 0) return;
    clearMarks(form);
    const names = Object.keys(state.result?.errors ?? {});
    let first: HTMLElement | null = null;
    for (const name of names) {
      const field = form.elements.namedItem(name);
      if (!(field instanceof HTMLElement)) continue;
      field.setAttribute(MARK, "");
      field.setAttribute("aria-invalid", "true");
      first ??= field;
    }
    first?.focus();
  }, [state]);

  return (
    <form
      ref={formRef}
      method="post"
      className={className}
      onInput={(event) => unmark(event.target)}
      onChange={(event) => unmark(event.target)}
      onSubmit={(event) => {
        event.preventDefault();
        clearMarks(event.currentTarget);
        const formData = new FormData(event.currentTarget);
        startTransition(() => run(formData));
      }}
    >
      <ActionFormContext value={{ ...state, pending }}>{children}</ActionFormContext>
    </form>
  );
}

function unmark(target: EventTarget) {
  if (target instanceof HTMLElement && target.hasAttribute(MARK)) {
    target.removeAttribute(MARK);
    target.removeAttribute("aria-invalid");
  }
}

function clearMarks(form: HTMLFormElement) {
  form.querySelectorAll(`[${MARK}]`).forEach(unmark);
}
