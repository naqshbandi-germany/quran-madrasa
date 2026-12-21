"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useState } from "react";

import { CopyButton } from "@/components/copy-button";
import type { MoveTarget } from "@/lib/enrollment-move";
import {
  finishDissolveAction,
  moveEnrollmentAction,
  transferFromCourseAction,
  type MoveActionResult,
} from "@/lib/enrollment-move-actions";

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
//
// Schritt fuer Schritt: Personen anhaken, Zielkurs waehlen, "Uebernehmen" - beliebig oft. Danach
// "Kurs aufloesen" fuer den Rest (siehe enrollment-move-actions.ts).

export type DissolveItem = {
  kind: "teilnehmer" | "einladung" | "gast";
  id: string;
  // z. B. "Thomas Müller (Abdullah)" bzw. "Daniel · daniel@example.de"
  label: string;
  // z. B. "eingeschrieben", "Einladung gültig bis 03.01.2027", "Probestunde am 01.12.2026"
  detail: string;
  // Nur Teilnehmer: Zielkurse, die nicht passen (schon dort eingeschrieben, Alter)
  excluded?: string[];
};

const KIND_TEXT: Record<DissolveItem["kind"], string> = {
  teilnehmer: "Teilnehmer",
  einladung: "Eingeladen",
  gast: "Probestunde",
};

function LinkList({ links }: { links: { name: string; link: string }[] }) {
  return (
    <ul className="divide-y divide-brand-100 border border-gold-400/40 bg-white text-sm">
      {links.map((l) => (
        <li key={l.link} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <span className="font-semibold text-brand-900">{l.name}</span>
          <CopyButton text={l.link} label="Link kopieren" />
        </li>
      ))}
    </ul>
  );
}

export function TransferForm({
  courseId,
  items,
  targets,
  inviteTargets,
}: {
  courseId: string;
  items: DissolveItem[];
  // Fuer Teilnehmer (gleicher Preis, freier Platz) bzw. fuer Eingeladene/Probestunden-Gaeste
  targets: MoveTarget[];
  inviteTargets: MoveTarget[];
}) {
  const [state, run, pending] = useActionState(transferFromCourseAction, INITIAL);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState("");
  const [seen, setSeen] = useState(state);
  const shown = state;

  // Nach dem Uebernehmen: Haken zuruecksetzen, Ergebnis stehen lassen (die Liste wird kuerzer).
  if (state !== seen) {
    setSeen(state);
    if (state.ok) setChecked(new Set());
  }

  const targetIds = new Set(targets.map((t) => t.id));
  const allTargets = [...targets, ...inviteTargets.filter((t) => !targetIds.has(t.id))];
  const hasParticipants = items.some((item) => item.kind === "teilnehmer");
  const key = (item: DissolveItem) => `${item.kind}:${item.id}`;
  const fits = (item: DissolveItem) =>
    !target || (item.kind === "teilnehmer" ? targetIds.has(target) && !item.excluded?.includes(target) : true);
  const selectable = items.filter(fits);
  const chosen = items.filter((item) => checked.has(key(item)) && fits(item));
  const targetTitle = allTargets.find((t) => t.id === target)?.title;

  return (
    <form
      method="post"
      className="space-y-4"
      onSubmit={(event) =>
        submitWith(
          event,
          run,
          targetTitle && chosen.length > 0
            ? `${chosen.length} ${chosen.length === 1 ? "Person" : "Personen"} jetzt in „${targetTitle}“ übernehmen? Alle bekommen sofort eine E-Mail.`
            : null,
        )
      }
    >
      <input type="hidden" name="courseId" value={courseId} />
      {shown.message && (
        <div className="space-y-3">
          <p
            role={shown.ok ? "status" : "alert"}
            className={`border px-4 py-3 text-sm ${shown.ok ? "border-green-700/30 bg-green-50 text-green-900" : "border-red-300 bg-red-50 text-red-900"}`}
          >
            {shown.message}
          </p>
          {shown.links && shown.links.length > 0 && <LinkList links={shown.links} />}
        </div>
      )}

      {items.length === 0 ? (
        <p className="text-sm text-brand-800">Niemand mehr übrig. Du kannst den Kurs jetzt unten auflösen.</p>
      ) : (
        <>
          <label className="flex flex-col text-sm font-medium text-brand-700 sm:max-w-xl">
            Zielkurs
            <select name="ziel" value={target} onChange={(e) => setTarget(e.target.value)} className={INPUT}>
              <option value="">– bitte wählen –</option>
              {allTargets.map((t) => (
                <option key={t.id} value={t.id}>
                  {targetLabel(t)}
                  {hasParticipants && !targetIds.has(t.id) ? " – nur für Eingeladene und Gäste" : ""}
                </option>
              ))}
            </select>
          </label>

          <fieldset className="space-y-2">
            <legend className="flex w-full flex-wrap items-center justify-between gap-3 text-sm font-semibold text-brand-900">
              <span>Wer wechselt in diesen Kurs? ({items.length} übrig)</span>
              <button
                type="button"
                onClick={() =>
                  setChecked(chosen.length === selectable.length ? new Set() : new Set(selectable.map(key)))
                }
                className="text-sm font-medium text-azure-800 underline"
              >
                {chosen.length === selectable.length && selectable.length > 0 ? "Keinen anhaken" : "Alle anhaken"}
              </button>
            </legend>
            <ul className="divide-y divide-brand-100 border border-gold-400/40 bg-white text-sm">
              {items.map((item) => {
                const ok = fits(item);
                return (
                  <li key={key(item)}>
                    <label className={`flex items-start gap-3 px-4 py-3 ${ok ? "cursor-pointer hover:bg-brand-50" : "opacity-50"}`}>
                      <input
                        type="checkbox"
                        name={item.kind}
                        value={item.id}
                        disabled={!ok}
                        checked={ok && checked.has(key(item))}
                        onChange={(e) =>
                          setChecked((current) => {
                            const next = new Set(current);
                            if (e.target.checked) next.add(key(item));
                            else next.delete(key(item));
                            return next;
                          })
                        }
                        className="mt-1"
                      />
                      <span>
                        <span className="font-semibold text-brand-900">{item.label}</span>
                        <span className="ml-2 bg-brand-100 px-1.5 py-0.5 text-xs text-brand-700">{KIND_TEXT[item.kind]}</span>
                        <span className="block text-xs text-brand-600">
                          {item.detail}
                          {!ok && " · passt nicht zu diesem Kurs (schon dort, Alter oder Preis)"}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
          <p className="text-xs text-brand-600">
            Teilnehmer werden umgebucht, ihr Abo läuft weiter. Eingeladene und Probestunden-Gäste bekommen eine Einladung
            zum neuen Kurs mit neuem Link (14 Tage gültig); ein alter Einladungslink gilt dann nicht mehr.
          </p>
          <NoteField />
          <button
            type="submit"
            disabled={pending || !target || chosen.length === 0}
            className="btn-primary px-5 py-2.5 disabled:opacity-60"
          >
            {pending ? "Wird übernommen …" : `${chosen.length || ""} übernehmen`.trim()}
          </button>
        </>
      )}
    </form>
  );
}

export type FinishRow = { enrollmentId: string; label: string; confirmName: string };

export function FinishDissolveForm({
  courseId,
  courseTitle,
  rows,
  openInvitations,
  guests,
}: {
  courseId: string;
  courseTitle: string;
  // Noch eingeschriebene Teilnehmer (werden ausgetragen)
  rows: FinishRow[];
  openInvitations: number;
  guests: number;
}) {
  const [state, run, pending] = useActionState(finishDissolveAction, INITIAL);
  useFollow(state);
  const errors = state.ok ? {} : (state.errors ?? {});

  return (
    <form
      method="post"
      className="space-y-4"
      onSubmit={(event) =>
        submitWith(
          event,
          run,
          rows.length > 0
            ? `„${courseTitle}“ jetzt auflösen? ${rows.length} Teilnehmer werden ausgetragen und ihr Abo wird gekündigt.`
            : `„${courseTitle}“ jetzt auflösen?`,
        )
      }
    >
      <input type="hidden" name="courseId" value={courseId} />
      <ErrorBox state={state} />
      {rows.length > 0 && (
        <div className="space-y-3 border border-red-300 bg-red-50 p-4">
          <p className="text-sm text-red-900">
            <strong>Achtung:</strong> Diese Teilnehmer sind noch nicht übernommen. Beim Auflösen endet ihre Einschreibung
            sofort und ihr Abo wird gekündigt (bei Geschwistern verkleinert), ohne Rückerstattung für den laufenden Monat.
            Sie bekommen eine E-Mail. Zur Bestätigung bitte jeweils den Namen eintippen.
          </p>
          {rows.map((row) => {
            const error = errors[`bestaetigung_${row.enrollmentId}`];
            return (
              <label key={row.enrollmentId} className="flex flex-col text-sm font-medium text-red-900 sm:max-w-md">
                {row.label}: „{row.confirmName}“ eintippen
                <input
                  name={`bestaetigung_${row.enrollmentId}`}
                  autoComplete="off"
                  required
                  className={`${INPUT} ${error ? "border-red-600" : ""}`}
                />
                {error && <span className="mt-1 text-sm font-medium text-red-800">{error}</span>}
              </label>
            );
          })}
        </div>
      )}
      <ul className="list-disc space-y-1 pl-5 text-sm text-brand-700">
        {openInvitations > 0 && <li>{openInvitations} noch offene Einladungen verfallen (Link wird ungültig, ohne E-Mail).</li>}
        {guests > 0 && <li>{guests} Probestunden-Gäste bleiben beim alten Kurs und bekommen keine E-Mail.</li>}
        <li>
          Der Kurs steht danach auf Entwurf, Terminserien enden und kommende Stunden (mit Zoom-Meetings) werden entfernt.
          Anwesenheit, Hörproben und Feedback bleiben beim Kurs erhalten.
        </li>
      </ul>
      <button type="submit" disabled={pending} className="bg-red-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">
        {pending ? "Wird aufgelöst …" : "Kurs auflösen"}
      </button>
    </form>
  );
}
