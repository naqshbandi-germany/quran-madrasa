"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";

import { CopyButton } from "@/components/copy-button";
import { EmailPreview } from "@/components/email-preview";
import { PencilIcon, XIcon } from "@/components/icons";
import { SampleRangeFields } from "@/components/sample-range-fields";
import { STUDENT_INVITE_HINTS, reducedInviteHint } from "@/lib/email-defaults";
import type { EditableEmail } from "@/lib/email-templates";
import {
  inviteStudents,
  lookupInviteEmail,
  type StudentInviteState,
} from "@/lib/invite-actions";
import type { KnownInvitee } from "@/lib/invitees";
import { SAMPLE_WHEN, sampleBlockHtml } from "@/lib/sample-block";
import { TrialSlotFields } from "@/components/trial-slot-fields";
import { ActionButton } from "@/components/submit-button";

function euro(cents: number) {
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(cents / 100);
}

// Platz aus dem Foerdertopf vergeben (Lehrkraft fuer eigene Kurse, Admins fuer alle): kostenlos
// oder mit Eigenanteil. Zeigt, was im Topf pro Monat noch frei ist (ohne Namen).
function FundFields({
  on,
  onToggle,
  kind,
  onKind,
  share,
  onShare,
  availableCents,
  placeCents,
}: {
  on: boolean;
  onToggle: (on: boolean) => void;
  kind: "free" | "reduced";
  onKind: (kind: "free" | "reduced") => void;
  share: string;
  onShare: (value: string) => void;
  availableCents: number;
  placeCents?: number;
}) {
  const shareCents = Math.round(Number(share.replace(",", ".")) * 100);
  const costCents = placeCents == null ? null : kind === "free" ? placeCents : placeCents - (shareCents || 0);
  return (
    <div className="space-y-2 border border-gold-400/40 bg-brand-50 p-3">
      <label className="flex items-center gap-2 text-sm font-medium text-brand-900">
        <input
          type="checkbox"
          name="fund"
          checked={on}
          onChange={(e) => onToggle(e.target.checked)}
          className="h-4 w-4"
        />
        Platz aus dem Fördertopf vergeben
      </label>
      <p className="text-xs text-brand-600">
        Im Fördertopf sind pro Monat noch <strong>{euro(availableCents)}</strong> frei
        {placeCents != null && <>, ein Platz in diesem Kurs ist {euro(placeCents)} im Monat wert</>}. Nur nach
        persönlicher Absprache, jeder Link ist einmal nutzbar.
      </p>
      {on && (
        <div className="space-y-2 pl-6">
          <label className="flex items-center gap-2 text-sm text-brand-800">
            <input
              type="radio"
              name="fundKind"
              value="free"
              checked={kind === "free"}
              onChange={() => onKind("free")}
              className="h-4 w-4"
            />
            Kostenlos
          </label>
          <label className="flex flex-wrap items-center gap-2 text-sm text-brand-800">
            <input
              type="radio"
              name="fundKind"
              value="reduced"
              checked={kind === "reduced"}
              onChange={() => onKind("reduced")}
              className="h-4 w-4"
            />
            Vergünstigt, Eigenanteil
            <input
              type="text"
              inputMode="decimal"
              name="fundShare"
              value={share}
              onChange={(e) => {
                onShare(e.target.value);
                onKind("reduced");
              }}
              placeholder="z. B. 10"
              aria-label="Eigenanteil in Euro pro Monat"
              className="w-20 border border-brand-300 bg-white px-2 py-1 text-sm"
            />
            € pro Monat und Teilnehmer
          </label>
          <label className="block text-sm text-brand-800">
            Private Notiz (nur für dich und die Admins, z. B. Absprache)
            <textarea
              name="fundNote"
              rows={2}
              maxLength={500}
              className="mt-1 w-full border border-brand-300 bg-white px-2 py-1 text-sm"
            />
          </label>
          {costCents != null && costCents > 0 && (
            <p className={`text-xs ${costCents > availableCents ? "text-red-700" : "text-brand-600"}`}>
              Aus dem Topf: {euro(costCents)} pro Monat und Teilnehmer
              {costCents > availableCents && " – mehr, als gerade frei ist. Vergeben geht trotzdem."}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// guestId: aus einer Probestunde uebernommen, die Einladung wird mit dem Gast verknuepft.
type Entry = { name: string; email: string; guestId?: string };

// Probestunde, deren Gaeste sich in die Liste uebernehmen lassen (z. B. um sie danach zum Kurs
// einzuladen).
export type GuestSource = {
  id: string;
  courseId: string;
  label: string;
  guests: Entry[];
};

// Fertigen Text zum Weiterschicken vor dem Kopieren noch anpassen.
function ShareText({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial);
  return (
    <div className="space-y-1">
      <textarea
        aria-label="Nachricht zum Weiterschicken"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        rows={4}
        className="w-full border border-brand-300 bg-white px-2 py-1 text-xs text-brand-900"
      />
      <div className="flex flex-wrap items-center gap-3">
        <CopyButton text={value} label="Nachricht kopieren" />
        <a
          href={`https://wa.me/?text=${encodeURIComponent(value)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm font-medium text-azure-800 underline"
        >
          Per WhatsApp teilen
        </a>
      </div>
    </div>
  );
}

const INPUT = "min-w-0 border border-brand-300 bg-white px-3 py-2 text-sm";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Mehrere Schueler auf einmal einladen: Name und E-Mail eingeben, Enter druecken. Der Eintrag
// steht dann als Text mit Bleistift (bearbeiten) und X (entfernen) da, darunter erscheint
// gleich ein leeres Feld fuer den naechsten Schueler.
export function StudentInviteForm({
  courseId,
  courses,
  initialCourseId = "",
  allowFree = false,
  timeZoneHint,
  trials = [],
  initialTrialId = "",
  initialMode = "kurs",
  emails,
  senderName,
  guestSources = [],
  initialEntries = [],
  initialGuestSourceId = "",
  fund = null,
}: {
  // Fester Kurs oder Auswahl aus mehreren Kursen (Seite "Schüler einladen").
  courseId?: string;
  courses?: { id: string; title: string; teacherName: string }[];
  initialCourseId?: string;
  allowFree?: boolean;
  // Hinweis, in welcher Zeitzone die Uhrzeit der Probestunde gilt, z. B. "deutsche Zeit".
  timeZoneHint?: string;
  // Kommende Probestunden, zu denen weitere Personen eingeladen werden koennen.
  trials?: {
    id: string;
    courseId: string;
    courseTitle: string;
    when: string;
    label: string;
  }[];
  // Vorauswahl, z. B. ueber "Weitere einladen" unter "Termine".
  initialTrialId?: string;
  // Art der Einladung beim Oeffnen: zum Kurs (Anmeldung) oder zur Probestunde.
  initialMode?: "kurs" | "probestunde";
  // Texte der Mails fuer die Vorschau (eigene Vorlage bzw. allgemeiner Text)
  emails: { student_invite: EditableEmail; trial_invite: EditableEmail };
  // Name der einladenden Person ({{von}} in der Kurseinladung)
  senderName: string;
  // Probestunden, deren Gaeste sich uebernehmen lassen
  guestSources?: GuestSource[];
  // Vorbelegte Liste, z. B. ueber "Gäste zum Kurs einladen" unter "Termine"
  initialEntries?: Entry[];
  // Probestunde, aus der die vorbelegten Gaeste stammen
  initialGuestSourceId?: string;
  // Platz aus dem Foerdertopf vergeben: was im Topf pro Monat noch frei ist, Wert eines Platzes
  // je Kurs (Cent) und ob die Option beim Oeffnen schon gewaehlt ist.
  fund?: { availableCents: number; placeValues: Record<string, number>; initial: boolean } | null;
}) {
  // Welcher Knopf gedrueckt wurde: nur der zeigt "Wird gesendet …" bzw. "Wird erstellt …".
  const [delivery, setDelivery] = useState<"mail" | "link">("mail");
  const [state, formAction, pending] = useActionState<
    StudentInviteState,
    FormData
  >(inviteStudents, null);
  const [entries, setEntries] = useState<Entry[]>(initialEntries);
  const [free, setFree] = useState(false);
  // Platz aus dem Foerdertopf: kostenlos oder mit Eigenanteil (Euro pro Monat)
  const [fundOn, setFundOn] = useState(Boolean(fund?.initial));
  const [fundKind, setFundKind] = useState<"free" | "reduced">("free");
  const [fundShare, setFundShare] = useState("");
  const [sampleRange, setSampleRange] = useState<string | null>(null);
  const [guestNote, setGuestNote] = useState<string | null>(null);
  const [guestSourceId, setGuestSourceId] = useState(initialGuestSourceId);
  const [draft, setDraft] = useState<Entry>({ name: "", email: "" });
  const [editing, setEditing] = useState<{
    index: number;
    entry: Entry;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedCourse, setSelectedCourse] = useState(initialCourseId);
  const [trial, setTrial] = useState(
    Boolean(initialTrialId) || initialMode === "probestunde",
  );
  // "neu" = neuen Termin anlegen, sonst die ID einer bestehenden Probestunde.
  const [trialChoice, setTrialChoice] = useState(initialTrialId || "neu");
  const [trialStartsAt, setTrialStartsAt] = useState("");
  const [trialDuration, setTrialDuration] = useState("30");
  const [sampleRequest, setSampleRequest] = useState(false);
  const draftNameRef = useRef<HTMLInputElement>(null);
  const activeCourse = courseId ?? selectedCourse;
  // Ohne gewaehlten Kurs alle kommenden Probestunden anbieten (mit Kursname); die Auswahl
  // stellt dann den passenden Kurs ein.
  const courseTrials = activeCourse
    ? trials.filter((t) => t.courseId === activeCourse)
    : trials;
  const existingTrial = trial
    ? courseTrials.find((t) => t.id === trialChoice)
    : undefined;

  // Abgleich der eingetippten E-Mail-Adresse: bekannte Personen (Konto, Einladung, Probestunde)
  // werden angezeigt, damit niemand doppelt unter verschiedenen Namen eingeladen wird.
  const [known, setKnown] = useState<Record<string, KnownInvitee | null>>({});
  const draftEmail = draft.email.trim().toLowerCase();
  const lookupKey = `${activeCourse}|${draftEmail}`;
  useEffect(() => {
    if (!EMAIL_PATTERN.test(draftEmail) || lookupKey in known) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const result = await lookupInviteEmail(draftEmail, activeCourse).catch(
        () => null,
      );
      if (!cancelled) setKnown((k) => ({ ...k, [lookupKey]: result }));
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [draftEmail, activeCourse, lookupKey, known]);
  const draftKnown = EMAIL_PATTERN.test(draftEmail)
    ? known[lookupKey]
    : undefined;

  function validate(entry: Entry, exceptIndex = -1) {
    const e: Entry = {
      ...entry,
      name: entry.name.trim(),
      email: entry.email.trim(),
    };
    if (!e.name && !e.email) return null;
    if (e.email && !EMAIL_PATTERN.test(e.email)) {
      setError(`„${e.email}“ ist keine gültige E-Mail-Adresse.`);
      return null;
    }
    const duplicate =
      e.email &&
      entries.some(
        (x, i) =>
          i !== exceptIndex && x.email.toLowerCase() === e.email.toLowerCase(),
      );
    if (duplicate) {
      setError(`„${e.email}“ steht schon in der Liste.`);
      return null;
    }
    setError(null);
    return e;
  }

  function addDraft() {
    const entry = validate(draft);
    if (!entry) return;
    setEntries((list) => [...list, entry]);
    setDraft({ name: "", email: "" });
    draftNameRef.current?.focus();
  }

  function saveEdit() {
    if (!editing) return;
    const entry = validate(editing.entry, editing.index);
    if (!entry) {
      if (!editing.entry.name.trim() && !editing.entry.email.trim()) {
        setEntries((list) => list.filter((_, i) => i !== editing.index));
        setEditing(null);
      }
      return;
    }
    setEntries((list) => list.map((e, i) => (i === editing.index ? entry : e)));
    setEditing(null);
    draftNameRef.current?.focus();
  }

  // Enter uebernimmt den Eintrag statt das Formular abzuschicken.
  function onEnter(e: KeyboardEvent<HTMLInputElement>, save: () => void) {
    if (e.key === "Enter") {
      e.preventDefault();
      save();
    }
    if (e.key === "Escape" && editing) {
      e.preventDefault();
      setEditing(null);
    }
  }

  // Gaeste einer Probestunde in die Liste uebernehmen (ohne doppelte E-Mail-Adressen). Es gilt immer
  // nur die gewaehlte Probestunde: vorher uebernommene Gaeste fallen weg, selbst Eingetippte bleiben.
  function takeGuests(sourceId: string) {
    const source = guestSources.find((s) => s.id === sourceId);
    const own = entries.filter((e) => !e.guestId);
    const known = new Set(
      own.map((e) => e.email.toLowerCase()).filter(Boolean),
    );
    const fresh = (source?.guests ?? []).filter(
      (g) => !g.email || !known.has(g.email.toLowerCase()),
    );
    setEntries([...own, ...fresh]);
    setEditing(null);
    setGuestSourceId(source?.id ?? "");
    if (source && !courseId) setSelectedCourse(source.courseId);
    setGuestNote(
      !source
        ? null
        : fresh.length === 0
          ? "Alle Gäste dieser Probestunde stehen schon in der Liste."
          : `${fresh.length} ${fresh.length === 1 ? "Gast" : "Gäste"} übernommen. Prüfe die Liste und wähle unten, wozu du einlädst.`,
    );
  }

  // Anderer Kurs: Gaeste einer Probestunde des bisherigen Kurses aus der Liste nehmen.
  function changeCourse(nextCourse: string) {
    setSelectedCourse(nextCourse);
    const source = guestSources.find((s) => s.id === guestSourceId);
    if (!source || source.courseId === nextCourse) return;
    setEntries((list) => list.filter((e) => !e.guestId));
    setEditing(null);
    setGuestSourceId("");
    setGuestNote(null);
  }
  const courseGuestSources = activeCourse
    ? guestSources.filter((s) => s.courseId === activeCourse)
    : guestSources;

  // Beim Abschicken zaehlt auch ein noch nicht mit Enter bestaetigter Eintrag.
  const pendingDraft =
    draft.name.trim() || draft.email.trim()
      ? [{ name: draft.name.trim(), email: draft.email.trim() }]
      : [];
  const allEntries = [...entries, ...pendingDraft];

  // Selbst abschicken statt <form action>: Sonst setzt React das Formular nach jedem Absenden
  // zurueck, auch bei einer Fehlermeldung (Kurs, Sure usw. waeren dann weg).
  const [resetKey, setResetKey] = useState(0);
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEditing(null);
    const data = new FormData(
      event.currentTarget,
      (event.nativeEvent as SubmitEvent).submitter,
    );
    startTransition(() => formAction(data));
  }

  // Nach erfolgreichem Versand die Liste leeren (einmal pro neuem Ergebnis).
  const [handled, setHandled] = useState<StudentInviteState>(null);
  if (state !== handled) {
    setHandled(state);
    // Nach dem Absenden ist die Person ggf. neu bekannt (Einladung, Probestunde): neu abfragen.
    setKnown({});
    if (state?.ok) {
      setEntries([]);
      setDraft({ name: "", email: "" });
      setResetKey((k) => k + 1);
      setSelectedCourse(initialCourseId);
      setTrial(Boolean(initialTrialId) || initialMode === "probestunde");
      setTrialChoice(initialTrialId || "neu");
      setTrialStartsAt("");
      setSampleRequest(false);
      setSampleRange(null);
      setFree(false);
      setFundOn(Boolean(fund?.initial));
      setFundKind("free");
      setFundShare("");
      setGuestNote(null);
      setGuestSourceId("");
    }
  }

  // Vorschau der Mail mit den Angaben aus dem Formular (erster Empfaenger, Kurs, Termin).
  const previewCourse = (courses ?? []).find((c) => c.id === activeCourse);
  const firstName = allEntries[0]?.name ?? "";
  const recipientLabel = firstName
    ? allEntries.length > 1
      ? `bei ${firstName} (und ${allEntries.length - 1} weiteren)`
      : `bei ${firstName}`
    : undefined;
  const sampleHtml =
    sampleRequest && sampleRange
      ? sampleBlockHtml(
          sampleRange,
          "#",
          trial ? SAMPLE_WHEN.trial : SAMPLE_WHEN.invitation,
        )
      : "";
  const trialWhen = existingTrial
    ? existingTrial.when
    : trialStartsAt
      ? `${new Date(trialStartsAt).toLocaleString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })} Uhr`
      : "";
  const previewValues: Record<string, string> = {
    ...(firstName ? { name: firstName } : {}),
    ...(previewCourse
      ? {
          kurs: previewCourse.title.replace(/ \(versteckt\)$/, ""),
          lehrer: previewCourse.teacherName,
        }
      : {}),
    von: senderName,
    hinweis:
      free || (fundOn && fundKind === "free")
        ? STUDENT_INVITE_HINTS.free
        : fundOn
          ? reducedInviteHint(`${fundShare || "…"} €`)
          : STUDENT_INVITE_HINTS.paid,
    tage: "14",
    ...(trialWhen ? { datum: trialWhen } : {}),
    dauer: existingTrial ? "" : trialDuration,
    hoerprobe: sampleHtml,
  };
  if (existingTrial) delete previewValues.dauer;

  return (
    <div className="space-y-3">
      <form onSubmit={onSubmit} className="space-y-3">
        {/* Art der Einladung: zum Kurs (Anmeldung) oder zur kostenlosen Probestunde */}
        <div
          role="radiogroup"
          aria-label="Art der Einladung"
          className="inline-flex border border-brand-300 bg-white text-sm"
        >
          {(
            [
              [false, "Zum Kurs einladen"],
              [true, "Zur Probestunde einladen"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={label}
              type="button"
              role="radio"
              aria-checked={trial === value}
              onClick={() => setTrial(value)}
              className={`px-4 py-2 font-medium ${trial === value ? "bg-azure-800 text-white" : "text-brand-700 hover:bg-brand-50"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {trial && <input type="hidden" name="trial" value="on" />}
        <p className="text-xs text-brand-600">
          {trial
            ? "Kostenlose Probestunde mit Zoom-Link, ohne Konto. Die Gäste werden vorher erinnert und erscheinen unter „Termine“."
            : "Der Link (14 Tage gültig) führt zur Anmeldung im Kurs; wer noch kein Konto hat, legt dabei eines an."}
        </p>
        {courseId ? (
          <input type="hidden" name="courseId" value={courseId} />
        ) : (
          <select
            name="courseId"
            required
            value={selectedCourse}
            onChange={(e) => {
              changeCourse(e.target.value);
              setTrialChoice("neu");
            }}
            aria-label="Kurs"
            className={`${INPUT} w-full sm:w-auto`}
          >
            <option value="" disabled>
              Kurs wählen …
            </option>
            {(courses ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        )}
        <input
          type="hidden"
          name="students"
          value={JSON.stringify(allEntries)}
        />

        {!trial && courseGuestSources.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-brand-800">
            <label htmlFor="guest-source">
              Gäste einer Probestunde übernehmen:
            </label>
            <select
              id="guest-source"
              value={guestSourceId}
              onChange={(e) => takeGuests(e.target.value)}
              className={`${INPUT} w-full sm:w-auto`}
            >
              <option value="">Probestunde wählen …</option>
              {courseGuestSources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        )}
        {guestNote && (
          <p role="status" className="text-sm text-green-900">
            {guestNote}
          </p>
        )}

        {entries.length > 0 && (
          <ul className="space-y-1" aria-label="Schüler, die eingeladen werden">
            {entries.map((entry, index) =>
              editing?.index === index ? (
                <li
                  key={index}
                  className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
                >
                  <input
                    autoFocus
                    aria-label="Name bearbeiten"
                    value={editing.entry.name}
                    onChange={(e) =>
                      setEditing({
                        index,
                        entry: { ...editing.entry, name: e.target.value },
                      })
                    }
                    onKeyDown={(e) => onEnter(e, saveEdit)}
                    className={INPUT}
                  />
                  <input
                    type="email"
                    aria-label="E-Mail-Adresse bearbeiten"
                    value={editing.entry.email}
                    onChange={(e) =>
                      setEditing({
                        index,
                        entry: { ...editing.entry, email: e.target.value },
                      })
                    }
                    onKeyDown={(e) => onEnter(e, saveEdit)}
                    className={INPUT}
                  />
                  <button
                    type="button"
                    onClick={saveEdit}
                    className="px-3 py-2 text-sm font-medium text-brand-700 underline"
                  >
                    Übernehmen
                  </button>
                </li>
              ) : (
                <li
                  key={index}
                  className="flex items-center gap-2 px-1 py-1.5 text-sm text-brand-900"
                >
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium">
                      {entry.name || "Ohne Namen"}
                    </span>
                    {entry.email && (
                      <span className="text-brand-600"> · {entry.email}</span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditing({ index, entry })}
                    aria-label={`${entry.name || entry.email} bearbeiten`}
                    className="rounded p-1.5 text-brand-600 hover:bg-brand-100 hover:text-brand-900"
                  >
                    <PencilIcon className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setEntries((list) => list.filter((_, i) => i !== index))
                    }
                    aria-label={`${entry.name || entry.email} entfernen`}
                    className="rounded p-1.5 text-brand-600 hover:bg-red-50 hover:text-red-700"
                  >
                    <XIcon className="h-4 w-4" />
                  </button>
                </li>
              ),
            )}
          </ul>
        )}

        <div className="grid gap-2 sm:grid-cols-2">
          <input
            ref={draftNameRef}
            aria-label={
              entries.length
                ? "Name eines weiteren Schülers"
                : "Name des Schülers"
            }
            placeholder={
              entries.length
                ? "Weiteren Schüler einladen (Name)"
                : "Name des Schülers"
            }
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            onKeyDown={(e) => onEnter(e, addDraft)}
            className={INPUT}
          />
          <input
            type="email"
            aria-label="E-Mail-Adresse"
            placeholder="E-Mail-Adresse"
            value={draft.email}
            onChange={(e) => setDraft({ ...draft, email: e.target.value })}
            onKeyDown={(e) => onEnter(e, addDraft)}
            className={INPUT}
          />
        </div>
        {draftKnown && (
          <div
            role="status"
            className="space-y-1 border border-orange-300 bg-orange-50 px-3 py-2 text-sm text-orange-950"
          >
            <p>
              <span className="font-semibold">
                Bereits bekannt: {draftKnown.name || draftKnown.email}
              </span>
              {draftKnown.hasAccount && " · hat ein Konto"}
              {draftKnown.enrolledHere && " · ist in diesem Kurs angemeldet"}
            </p>
            {draftKnown.notes.length > 0 && (
              <ul className="list-disc pl-5 text-xs">
                {draftKnown.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}
            {draftKnown.enrolledHere && !trial && (
              <p className="text-xs">
                Eine Einladung zur Anmeldung ist nicht nötig.
              </p>
            )}
            {draftKnown.inviteName &&
              draftKnown.inviteName !== draft.name.trim() && (
                <button
                  type="button"
                  onClick={() =>
                    setDraft({ ...draft, name: draftKnown.inviteName })
                  }
                  className="text-xs font-medium text-orange-900 underline"
                >
                  Name „{draftKnown.inviteName}“ übernehmen
                </button>
              )}
          </div>
        )}
        <p className="text-xs text-brand-600">
          Mit Enter übernehmen, dann den nächsten Schüler eingeben. Für den
          Versand per E-Mail sind Name und E-Mail nötig; für Links reicht der
          Name (oder gar nichts).
        </p>
        {error && (
          <p role="alert" className="text-sm font-medium text-red-700">
            {error}
          </p>
        )}

        {trial && (
          <div className="space-y-3 border border-brand-200 bg-brand-50 p-3">
            <p className="text-sm font-medium text-brand-900">
              Termin der Probestunde
            </p>
            <div className="space-y-2">
              {courseTrials.length > 0 && (
                <label className="block text-sm text-brand-800">
                  Termin
                  <select
                    name="trialId"
                    value={trialChoice}
                    onChange={(e) => {
                      setTrialChoice(e.target.value);
                      const picked = trials.find(
                        (t) => t.id === e.target.value,
                      );
                      if (picked && !courseId) changeCourse(picked.courseId);
                    }}
                    className={`${INPUT} mt-1 block`}
                  >
                    <option value="neu">Neuen Termin anlegen</option>
                    {courseTrials.map((t) => (
                      <option key={t.id} value={t.id}>
                        Bestehende Probestunde:{" "}
                        {activeCourse ? "" : `${t.courseTitle}, `}
                        {t.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {existingTrial ? (
                <p className="text-xs text-brand-600">
                  Die Eingeladenen kommen zur bestehenden Probestunde am{" "}
                  {existingTrial.when} dazu und bekommen denselben Link zum
                  Unterrichtsraum.
                </p>
              ) : (
                <TrialSlotFields
                  idPrefix="probestunde"
                  startsAtName="trialStartsAt"
                  durationName="trialDuration"
                  startsAt={trialStartsAt}
                  onStartsAtChange={setTrialStartsAt}
                  duration={trialDuration}
                  onDurationChange={setTrialDuration}
                  timeZoneHint={timeZoneHint}
                />
              )}
            </div>
          </div>
        )}

        <div className="space-y-2 border border-brand-200 bg-brand-50 p-3">
          <label className="flex items-center gap-2 text-sm font-medium text-brand-900">
            <input
              type="checkbox"
              name="sampleRequest"
              checked={sampleRequest}
              onChange={(e) => setSampleRequest(e.target.checked)}
              className="h-4 w-4"
            />
            Hörprobe anfordern
          </label>
          {sampleRequest && (
            <div className="space-y-2 pl-6">
              <SampleRangeFields
                key={resetKey}
                onRangeChange={setSampleRange}
              />
              <p className="text-xs text-brand-600">
                Jeder Eingeladene bekommt einen persönlichen Link, über den er
                den Abschnitt aufnimmt oder hochlädt, ohne Konto
                {trial ? "" : " und gern schon vor der Anmeldung"}. Die
                Hörproben hörst du{" "}
                {trial
                  ? "unter „Termine“ bei der Probestunde"
                  : "im Kurs unter „Hörproben“"}
                . Meldet sich die Person später mit derselben E-Mail-Adresse an,
                erscheint die Hörprobe auch in ihrem Schülerprofil.
              </p>
            </div>
          )}
        </div>

        {fund && !trial && (
          <FundFields
            on={fundOn}
            onToggle={(on) => {
              setFundOn(on);
              if (on) setFree(false);
            }}
            kind={fundKind}
            onKind={setFundKind}
            share={fundShare}
            onShare={setFundShare}
            availableCents={fund.availableCents}
            placeCents={activeCourse ? fund.placeValues[activeCourse] : undefined}
          />
        )}

        {allowFree && !trial && !fundOn && (
          <label className="flex items-center gap-2 text-sm text-brand-800">
            <input
              type="checkbox"
              name="free"
              checked={free}
              onChange={(e) => setFree(e.target.checked)}
              className="h-4 w-4"
            />
            Ohne Zahlung eintragen (nur Admins, jeder Link einmal nutzbar)
          </label>
        )}

        <EmailPreview
          // Wechsel zwischen Kurseinladung und Probestunde: eigene Vorschau mit eigenem Text
          key={`${trial ? "trial_invite" : "student_invite"}-${resetKey}`}
          templateKey={trial ? "trial_invite" : "student_invite"}
          editable={trial ? emails.trial_invite : emails.student_invite}
          values={previewValues}
          recipientLabel={recipientLabel}
        />
        <p className="-mt-1 text-xs text-brand-600">
          Die Vorschau gilt für den Versand per E-Mail. Bei „
          {trial ? "Nachricht für WhatsApp erstellen" : "Link erstellen"}“
          bekommst du einen Text, den du vor dem Kopieren noch anpassen kannst.
        </p>

        <div className="flex flex-wrap gap-2">
          <ActionButton
            name="delivery"
            value="mail"
            pending={pending}
            active={delivery === "mail"}
            pendingLabel="Wird gesendet …"
            onClick={() => setDelivery("mail")}
            className="btn-primary px-4 py-2 text-sm"
          >
            {allEntries.length > 1
              ? `${allEntries.length} Schüler per E-Mail einladen`
              : "Per E-Mail einladen"}
          </ActionButton>
          <ActionButton
            name="delivery"
            value="link"
            pending={pending}
            active={delivery === "link"}
            pendingLabel="Wird erstellt …"
            onClick={() => setDelivery("link")}
            className="border border-brand-300 bg-white px-4 py-2 text-sm font-medium text-brand-900 hover:bg-brand-50"
          >
            {trial
              ? "Nachricht für WhatsApp erstellen"
              : allEntries.length > 1
                ? `${allEntries.length} Links erstellen`
                : "Link erstellen"}
          </ActionButton>
        </div>
      </form>

      {state && (
        <div
          role={state.ok ? "status" : "alert"}
          className={`space-y-3 border px-3 py-2 text-sm ${state.ok ? "border-green-300 bg-green-50 text-green-900" : "border-red-300 bg-red-50 text-red-800"}`}
        >
          <p>{state.message}</p>
          {state.results && state.results.length > 0 && (
            <ul className="space-y-3">
              {state.results.map((r, i) => (
                <li key={i} className="space-y-1">
                  {state.results!.length > 1 && (
                    <p
                      className={
                        r.ok ? "font-medium" : "font-medium text-red-800"
                      }
                    >
                      {r.name || r.email || "Link ohne Namen"}
                      {!r.ok && `: ${r.message}`}
                    </p>
                  )}
                  {!r.link && r.shareText && (
                    <ShareText initial={r.shareText} />
                  )}
                  {r.link && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        readOnly
                        value={r.link}
                        aria-label={`Einladungslink ${r.name}`.trim()}
                        onFocus={(e) => e.currentTarget.select()}
                        className="min-w-0 flex-1 border border-brand-300 bg-white px-2 py-1 font-mono text-xs text-brand-900"
                      />
                      <CopyButton text={r.link} label="Link kopieren" />
                    </div>
                  )}
                  {r.link && r.shareText && <ShareText initial={r.shareText} />}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
