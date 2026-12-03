"use client";

import { useContext, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";

import { ActionFormContext } from "@/components/action-form";
import { CheckIcon } from "@/components/icons";
import type { ActionResult } from "@/lib/account-actions";

// Einheitliches Verhalten beim Absenden, auf der ganzen Website (Verwaltung, Lehrer, Schueler):
// - waehrend des Speicherns: Drehkreis im Knopf, "Wird gespeichert …", Knopf gesperrt
// - danach: gruenes Haekchen "Gespeichert" neben dem Knopf, verschwindet nach ein paar Sekunden
// - eigener Erfolgstext der Aktion (z. B. "Link an … geschickt"): gruen mit Haekchen, bleibt stehen
// - Fehler: roter Kasten unter dem Knopf, bleibt bis zum naechsten Absenden
//
// Woher Status und Ergebnis kommen:
// - einfaches <form action={serverAktion}>: aus useFormStatus (Fehler landen auf der Fehlerseite)
// - <ActionForm>: aus dessen Kontext, mit Fehlermeldung der Aktion
// - eigenes useActionState: state und pending als Props (state = Ergebnis der letzten Aktion,
//   null/undefined vor dem ersten Absenden; jedes neue Objekt zaehlt als neues Ergebnis)
//
// SubmitButton = ActionButton + FormFeedback. Formulare mit mehreren Knoepfen nehmen die
// beiden Teile einzeln (Knopfreihe, darunter eine FormFeedback).

const SAVED_VISIBLE_MS = 4000;

type ResultLike = { ok?: boolean; message?: string; errors?: Record<string, string> };

type FeedbackOptions = {
  state?: ResultLike | null;
  pending?: boolean;
};

// Status (laeuft gerade?) und letztes Ergebnis, egal aus welcher Quelle.
function useSubmitStatus({ state, pending: pendingProp }: FeedbackOptions) {
  const form = useContext(ActionFormContext);
  const status = useFormStatus();
  const controlled = pendingProp !== undefined;
  const pending = controlled ? pendingProp : form ? form.pending : status.pending;

  // Jede Rueckgabe der Aktion ist ein neues Objekt; daran erkennen wir ein neues Ergebnis.
  const [prevState, setPrevState] = useState(state);
  const [stateSeq, setStateSeq] = useState(0);
  if (state !== prevState) {
    setPrevState(state);
    if (state) setStateSeq((n) => n + 1);
  }

  // Ohne Ergebnis gilt: war das Formular am Speichern und ist jetzt fertig, hat es geklappt.
  const [prevPending, setPrevPending] = useState(pending);
  const [plainSeq, setPlainSeq] = useState(0);
  if (pending !== prevPending) {
    setPrevPending(pending);
    if (!pending && !form && !controlled) setPlainSeq((n) => n + 1);
  }

  const seq = controlled ? stateSeq : form ? form.seq : plainSeq;
  const result: ActionResult | null = controlled
    ? state
      ? { ...state, ok: state.ok ?? false }
      : null
    : form
      ? form.result
      : plainSeq > 0
        ? { ok: true }
        : null;

  return { pending, seq, result };
}

export function FormFeedback({
  state,
  pending: pendingProp,
  savedLabel = "Gespeichert",
  showSaved = true,
  className = "",
}: FeedbackOptions & {
  savedLabel?: string;
  /** false, wenn die Aktion weiterleitet und die Zielseite selbst Bescheid gibt. */
  showSaved?: boolean;
  className?: string;
}) {
  const { pending, seq, result } = useSubmitStatus({ state, pending: pendingProp });

  // Das schlichte "Gespeichert" nach ein paar Sekunden ausblenden. Fehler und eigene Texte der
  // Aktion bleiben bis zum naechsten Absenden stehen.
  const [hiddenSeq, setHiddenSeq] = useState(0);
  const autoHide = (result?.ok ?? false) && !result?.message;
  useEffect(() => {
    if (!autoHide || seq === 0) return;
    const timer = setTimeout(() => setHiddenSeq(seq), SAVED_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [autoHide, seq]);

  const show = !pending && result !== null && seq !== hiddenSeq;

  return (
    <>
      <span role="status" aria-live="polite" className={`text-sm empty:hidden ${className}`}>
        {show && showSaved && result.ok && (
          <span key={seq} className="save-flash inline-flex items-start gap-1.5 font-medium text-green-700">
            <CheckIcon className="mt-0.5 h-4 w-4 shrink-0" />
            {result.message ?? savedLabel}
          </span>
        )}
      </span>
      {show && !result.ok && (
        <p role="alert" className={`w-full bg-red-50 px-3 py-2 text-sm text-red-900 ${className}`}>
          {result.message ??
            (result.errors ? "Bitte die markierten Felder prüfen." : "Speichern hat nicht geklappt.")}
        </p>
      )}
    </>
  );
}

export function ActionButton({
  children,
  className = "btn-primary px-5 py-2.5",
  pendingLabel = "Wird gespeichert …",
  pending: pendingProp,
  active = true,
  disabled = false,
  name,
  value,
  onClick,
  type = "submit",
}: {
  children: React.ReactNode;
  className?: string;
  pendingLabel?: string;
  pending?: boolean;
  /** "button" fuer Aktionen ohne Formular (onClick mit useTransition). */
  type?: "submit" | "button";
  /** Bei mehreren Knoepfen: nur der geklickte zeigt Drehkreis und Text, gesperrt sind alle. */
  active?: boolean;
  disabled?: boolean;
  name?: string;
  value?: string;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
}) {
  const form = useContext(ActionFormContext);
  const status = useFormStatus();
  const pending = pendingProp !== undefined ? pendingProp : form ? form.pending : status.pending;
  const busy = pending && active;

  return (
    <button
      type={type}
      name={name}
      value={value}
      onClick={onClick}
      disabled={pending || disabled}
      aria-busy={busy}
      className={`inline-flex items-center justify-center gap-2 ${
        pending ? "cursor-wait" : "disabled:cursor-not-allowed"
      } ${busy ? "opacity-75" : "disabled:opacity-50"} ${className}`}
    >
      {busy && <Spinner />}
      {busy ? pendingLabel : children}
    </button>
  );
}

export function SubmitButton({
  children,
  className,
  wrapperClassName = "",
  pendingLabel,
  savedLabel,
  showSaved,
  state,
  pending,
  disabled,
  name,
  value,
}: {
  children: React.ReactNode;
  className?: string;
  wrapperClassName?: string;
  pendingLabel?: string;
  savedLabel?: string;
  /** false, wenn die Aktion weiterleitet und die Zielseite selbst Bescheid gibt. */
  showSaved?: boolean;
  state?: ResultLike | null;
  pending?: boolean;
  disabled?: boolean;
  name?: string;
  value?: string;
}) {
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-2 ${wrapperClassName}`}>
      <ActionButton
        className={className}
        pendingLabel={pendingLabel}
        pending={pending}
        disabled={disabled}
        name={name}
        value={value}
      >
        {children}
      </ActionButton>
      <FormFeedback state={state} pending={pending} savedLabel={savedLabel} showSaved={showSaved} />
    </div>
  );
}

function Spinner() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 animate-spin" fill="none" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.3" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
