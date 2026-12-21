"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useState } from "react";

import { CopyButton } from "@/components/copy-button";
import type { MoveTarget } from "@/lib/enrollment-move";
import { dissolveCourseAction, moveEnrollmentAction, type MoveActionResult } from "@/lib/enrollment-move-actions";

// Abschicken per onSubmit (wie ActionForm), damit Eingaben bei einem Fehler stehen bleiben.
function submitWith(event: React.FormEvent<HTMLFormElement>, run: (formData: FormData) => void, question: string | null) {
  event.preventDefault();
  if (question && !window.confirm(question)) return;
  const formData = new FormData(event.currentTarget);
  startTransition(() => run(formData));
}

// Formulare zum Umbuchen eines Teilnehmers und zum Aufloesen eines Kurses (Kursverwaltung).
// Die Aktionen geben bei Erfolg die naechste Seite zurueck (mit Hinweis), dorthin geht es weiter.

const INPUT = "mt-1 w-full border border-brand-300 bg-white px-3 py-2";
const INITIAL: MoveActionResult = { ok: false };

function targetLabel(t: MoveTarget) {
  const places = t.free == null ? "" : ` · ${t.free} ${t.free === 1 ? "Platz" : "Plätze"} frei`;
  return `${t.title} (${t.teacher}${t.isHidden ? ", versteckt" : ""})${places}`;
}

function useFollow(state: MoveActionResult) {
  const router = useRouter();
  useEffect(() => {
    if (state.ok && state.href) router.push(state.href);
  }, [state, router]);
}

function ErrorBox({ state }: { state: MoveActionResult }) {
  if (state.ok || !state.message) return null;
  return (
    <p role="alert" className="border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
      {state.message}
    </p>
  );
}

function NoteField() {
  return (
    <label className="flex flex-col text-sm font-medium text-brand-700">
      Persönlicher Hinweis in der E-Mail (optional)
      <textarea
        name="note"
        rows={3}
        maxLength={1000}
        placeholder="z. B. „Ali liest schon sehr sicher, deshalb geht es in Level 2 weiter.“"
        className={`${INPUT} font-normal`}
      />
    </label>
  );
}

// --- Einzelnen Teilnehmer umbuchen ----------------------------------------------------------

export function MoveEnrollmentForm({
  enrollmentId,
  participantName,
  targets,
  cancelHref,
}: {
  enrollmentId: string;
  participantName: string;
  targets: MoveTarget[];
  cancelHref: string;
}) {
  const [state, run, pending] = useActionState(moveEnrollmentAction, INITIAL);
  useFollow(state);

  return (
    <form
      method="post"
      className="space-y-5"
      onSubmit={(event) => {
        const chosen = new FormData(event.currentTarget).get("targetCourseId");
        const target = targets.find((t) => t.id === chosen);
        submitWith(
          event,
          run,
          target
            ? `${participantName} jetzt in „${target.title}“ umbuchen? Die E-Mail an den Teilnehmer bzw. das Elternteil geht sofort raus.`
            : null,
        );
      }}
    >
      <input type="hidden" name="enrollmentId" value={enrollmentId} />
      <ErrorBox state={state} />
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-brand-900">Neuer Kurs</legend>
        <ul className="divide-y divide-brand-100 border border-gold-400/40 bg-white text-sm">
          {targets.map((t) => (
            <li key={t.id}>
              <label className="flex cursor-pointer items-start gap-3 px-4 py-3 hover:bg-brand-50">
                <input type="radio" name="targetCourseId" value={t.id} required className="mt-1" />
                <span>
                  <span className="font-semibold text-brand-900">{t.title}</span>
                  {t.isHidden && <span className="ml-2 bg-brand-100 px-1.5 py-0.5 text-xs text-brand-700">versteckt</span>}
                  <span className="block text-brand-700">
                    Lehrkraft: {t.teacher}
                    {t.free != null && ` · ${t.free} ${t.free === 1 ? "Platz" : "Plätze"} frei`}
                  </span>
                  <span className="block text-xs text-brand-600">
                    {t.times.length > 0 ? t.times.join(" · ") : "Zeiten noch nicht festgelegt"}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <NoteField />
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className="btn-primary px-5 py-2.5 disabled:opacity-60">
          {pending ? "Wird umgebucht …" : "Umbuchen und E-Mail senden"}
        </button>
        <Link href={cancelHref} className="text-sm font-medium text-azure-800 underline">
          Abbrechen
        </Link>
      </div>
    </form>
  );
}

// --- Kurs aufloesen ---------------------------------------------------------------------------

export type DissolveRow = {
  enrollmentId: string;
  // Anzeige, z. B. "Thomas Müller (Abdullah) – Kind von Fatima"
  label: string;
  // Name, der zur Bestaetigung des Austragens eingetippt werden muss
  confirmName: string;
  // Zielkurse, in denen der Teilnehmer schon ist (dort nicht waehlbar)
  excluded: string[];
};

// Offene Einladung (noch nicht angemeldet), z. B. "Fatima · fatima@example.de · gültig bis 03.01.2027"
export type DissolveInvitation = { id: string; label: string };

export function DissolveCourseForm({
  courseId,
  courseTitle,
  rows,
  invitations,
  targets,
}: {
  courseId: string;
  courseTitle: string;
  rows: DissolveRow[];
  invitations: DissolveInvitation[];
  targets: MoveTarget[];
}) {
  const [state, run, pending] = useActionState(dissolveCourseAction, INITIAL);
  useFollow(state);
  const [all, setAll] = useState("");
  const [choices, setChoices] = useState<Record<string, string>>({});
  const errors = state.ok ? {} : (state.errors ?? {});

  const effective = (row: DissolveRow) => choices[row.enrollmentId] || all;

  // Aufgeloest, aber Einladungen ohne E-Mail-Adresse: neue Links hier zeigen (nicht in der URL).
  if (state.ok && state.links && state.links.length > 0) {
    return (
      <div className="space-y-4">
        <p role="status" className="border border-green-700/30 bg-green-50 px-4 py-3 text-sm text-green-900">
          {state.message}
        </p>
        <ul className="divide-y divide-brand-100 border border-gold-400/40 bg-white text-sm">
          {state.links.map((l) => (
            <li key={l.link} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <span className="font-semibold text-brand-900">{l.name}</span>
              <CopyButton text={l.link} label="Link kopieren" />
            </li>
          ))}
        </ul>
        <Link href={`/teacher/courses/${courseId}/einstellungen`} className="inline-block text-sm font-medium text-azure-800 underline">
          Zu den Einstellungen
        </Link>
      </div>
    );
  }
  const removals = rows.filter((row) => effective(row) === "austragen");

  return (
    <form
      method="post"
      className="space-y-6"
      onSubmit={(event) => {
        const text =
          removals.length > 0
            ? `„${courseTitle}“ jetzt auflösen? ${removals.length} Teilnehmer werden ausgetragen und ihr Abo wird gekündigt, alle anderen umgebucht. Alle bekommen sofort eine E-Mail.`
            : `„${courseTitle}“ jetzt auflösen? Alle Teilnehmer werden umgebucht und bekommen sofort eine E-Mail.`;
        submitWith(event, run, text);
      }}
    >
      <input type="hidden" name="courseId" value={courseId} />
      <ErrorBox state={state} />

      <label className="flex flex-col text-sm font-medium text-brand-700 sm:max-w-xl">
        Zielkurs für alle (gilt, wo unten nichts anderes gewählt ist)
        <select name="zielAlle" value={all} onChange={(e) => setAll(e.target.value)} className={INPUT}>
          <option value="">– bitte wählen –</option>
          {targets.map((t) => (
            <option key={t.id} value={t.id}>
              {targetLabel(t)}
            </option>
          ))}
        </select>
      </label>

      {rows.length > 0 && (
        <ul className="divide-y divide-brand-100 border border-gold-400/40 bg-white text-sm">
          {rows.map((row) => {
            const remove = effective(row) === "austragen";
            const zielError = errors[`ziel_${row.enrollmentId}`];
            const confirmError = errors[`bestaetigung_${row.enrollmentId}`];
            return (
              <li key={row.enrollmentId} className={`space-y-2 px-4 py-3 ${remove ? "bg-red-50" : ""}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="font-semibold text-brand-900">{row.label}</p>
                  <select
                    name={`ziel_${row.enrollmentId}`}
                    aria-label={`Zielkurs für ${row.label}`}
                    value={choices[row.enrollmentId] ?? ""}
                    onChange={(e) => setChoices((c) => ({ ...c, [row.enrollmentId]: e.target.value }))}
                    className="w-full border border-brand-300 bg-white px-3 py-2 sm:w-96"
                  >
                    <option value="">wie „Zielkurs für alle“</option>
                    {targets
                      .filter((t) => !row.excluded.includes(t.id))
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {targetLabel(t)}
                        </option>
                      ))}
                    <option value="austragen">Nicht übernehmen: austragen, Abo wird gekündigt</option>
                  </select>
                </div>
                {zielError && <p className="text-sm font-medium text-red-800">{zielError}</p>}
                {remove && (
                  <div className="space-y-2 border border-red-300 bg-white p-3">
                    <p className="text-sm text-red-900">
                      <strong>Achtung:</strong> {row.label} wird nicht übernommen. Die Einschreibung endet sofort, das
                      Abo wird gekündigt (bei Geschwistern verkleinert), ohne Rückerstattung für den laufenden Monat.
                      Das Konto bekommt eine E-Mail.
                    </p>
                    <label className="flex flex-col text-sm font-medium text-red-900 sm:max-w-md">
                      Zur Bestätigung „{row.confirmName}“ eintippen
                      <input
                        name={`bestaetigung_${row.enrollmentId}`}
                        autoComplete="off"
                        required
                        className={`${INPUT} ${confirmError ? "border-red-600" : ""}`}
                      />
                    </label>
                    {confirmError && <p className="text-sm font-medium text-red-800">{confirmError}</p>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {invitations.length > 0 && (
        <section aria-labelledby="eingeladen" className="space-y-2">
          <h2 id="eingeladen" className="text-sm font-semibold text-brand-900">
            Eingeladen, noch nicht angemeldet ({invitations.length})
          </h2>
          <p className="text-sm text-brand-700">
            Übernommene Einladungen bekommen einen neuen Link (wieder voll gültig) und eine E-Mail mit dem neuen Kurs;
            der alte Link gilt nicht mehr. Ohne E-Mail-Adresse erscheint der neue Link zum Weitergeben.
          </p>
          <ul className="divide-y divide-orange-200 border border-orange-300 bg-orange-50 text-sm">
            {invitations.map((inv) => {
              const error = errors[`einladung_${inv.id}`];
              return (
                <li key={inv.id} className="space-y-1 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="font-semibold text-brand-900">{inv.label}</p>
                    <select
                      name={`einladung_${inv.id}`}
                      aria-label={`Zielkurs für die Einladung ${inv.label}`}
                      defaultValue=""
                      className="w-full border border-brand-300 bg-white px-3 py-2 sm:w-96"
                    >
                      <option value="">wie „Zielkurs für alle“</option>
                      {targets.map((t) => (
                        <option key={t.id} value={t.id}>
                          {targetLabel(t)}
                        </option>
                      ))}
                      <option value="verfallen">Nicht übernehmen: Einladung verfällt</option>
                    </select>
                  </div>
                  {error && <p className="text-sm font-medium text-red-800">{error}</p>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <NoteField />
      <p className="text-sm text-brand-700">
        Danach steht der Kurs auf Entwurf, die Terminserien enden und kommende Stunden (mit Zoom-Meetings) werden
        entfernt. Anwesenheit, Hörproben und Feedback bleiben beim Kurs erhalten.
      </p>
      <button type="submit" disabled={pending} className="bg-red-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">
        {pending ? "Wird aufgelöst …" : "Kurs auflösen"}
      </button>
    </form>
  );
}
