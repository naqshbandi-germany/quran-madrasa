"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { CheckboxField } from "@/components/form/checkbox-field";
import { FloatingField } from "@/components/form/floating-field";
import { FormAlert } from "@/components/form/form-alert";
import { familyTierSummary, familyTotalCents, type FamilyTier } from "@/lib/family-tiers";
import {
  MAX_PARTICIPANTS_PER_ORDER,
  childBirthYearRange,
  emptyParticipantInput,
  validateParticipant,
  type ParticipantErrors,
  type ParticipantInput,
  type ParticipantRelationValue,
} from "@/lib/participant-rules";

import { EmbeddedPayment } from "./embedded-payment";
import { ActionButton } from "@/components/submit-button";

type SavedParticipant = {
  id: string;
  name: string;
  relation: ParticipantRelationValue;
  birthYear: number | null;
  enrolled: boolean;
};

type Props = {
  course: {
    id: string;
    slug: string;
    title: string;
    priceCents: number;
    currency: string;
    signupFeeCents: number | null;
    accessCode: string | null;
  };
  account: { name: string; email: string };
  participants: SavedParticipant[];
  // Noch freie Plaetze (Teilnehmerbegrenzung); null = unbegrenzt
  freePlaces: number | null;
  // Einladung "ohne Zahlung": Teilnehmer werden direkt eingetragen, ohne Stripe.
  freeInvitationToken?: string | null;
  // Quran-Kinderkurs mit Familienpreis: Staffel und schon belegte Plaetze im Familien-Abo
  family?: { tiers: FamilyTier[]; places: number } | null;
  // Vergünstigter Platz aus dem Foerdertopf (Einladung): Eigenanteil pro Teilnehmer und Monat
  reduced?: { token: string; ownShareCents: number } | null;
  // Preis eines Sadaqa-Platzes pro Monat; null = keine Sadaqa-Plaetze anbieten
  sadaqaPlaceCents?: number | null;
};

const SADAQA_CHOICES = [0, 1, 2, 3];

type Draft = { key: number; input: ParticipantInput; errors: ParticipantErrors };

const RELATION_LABELS: Record<ParticipantRelationValue, string> = {
  SELF: "Du selbst",
  CHILD: "Kind",
  OTHER: "Andere Person",
};

function formatPrice(cents: number, currency: string) {
  return new Intl.NumberFormat("de-DE", { style: "currency", currency }).format(cents / 100);
}

const PRIMARY_BUTTON =
  "btn-primary btn-display h-12 px-6 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-azure-700 disabled:opacity-60";
const SECONDARY_BUTTON =
  "h-12 border border-brand-300 bg-white px-6 font-medium text-brand-900 transition hover:bg-brand-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-azure-700";

// "A", "A und B", "A, B und C"
function joinNames(names: string[]) {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} und ${names[names.length - 1]}`;
}

export function EnrollWizard({
  course,
  account,
  participants,
  freePlaces,
  freeInvitationToken,
  family = null,
  reduced = null,
  sadaqaPlaceCents = null,
}: Props) {
  const isFree = Boolean(freeInvitationToken);
  // Sadaqa-Plaetze, die mit dieser Anmeldung verschenkt werden (anonym, monatlich im selben Abo)
  const [sadaqa, setSadaqa] = useState(0);
  const offerSadaqa = !isFree && !reduced && sadaqaPlaceCents != null && sadaqaPlaceCents > 0;
  const [step, setStep] = useState<1 | 2 | 3>(1);
  // Eingebetteter Stripe-Checkout (Schritt 3), sobald die Checkout-Session angelegt ist
  const [payment, setPayment] = useState<{ clientSecret: string; sessionId: string; cancelUrl: string } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [nextKey, setNextKey] = useState(1);
  const [formError, setFormError] = useState<ReactNode>(null);
  const [loading, setLoading] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Schon eingeschriebene Teilnehmer dieses Kontos: oben deutlich anzeigen, damit niemand
  // meint, sich noch einmal anmelden zu muessen.
  const enrolledAlready = participants.filter((p) => p.enrolled);
  const selfEnrolled = enrolledAlready.some((p) => p.relation === "SELF");
  // Wer gerade zur Anmeldung ausgewaehlt ist (gespeicherte Teilnehmer und neue Eintraege).
  const chosenNames = [
    ...participants.filter((p) => selected.has(p.id)).map((p) => p.name),
    ...drafts.map((d) => d.input.name.trim() || RELATION_LABELS[d.input.relation]),
  ];
  const selectedSelf =
    participants.some((p) => p.relation === "SELF" && selected.has(p.id)) ||
    drafts.some((d) => d.input.relation === "SELF");
  const hasSelf = participants.some((p) => p.relation === "SELF") || drafts.some((d) => d.input.relation === "SELF");
  const count = selected.size + drafts.length;
  // Familienpreis: neuer Gesamtbetrag des Familien-Abos und die Erhoehung durch diese Anmeldung.
  const familyBefore = family ? familyTotalCents(family.tiers, family.places) : 0;
  const familyAfter = family ? familyTotalCents(family.tiers, family.places + count) : 0;
  const unitCents = reduced ? reduced.ownShareCents : course.priceCents;
  const total = family ? familyAfter - familyBefore : count * unitCents;
  const sadaqaCents = offerSadaqa ? sadaqa * (sadaqaPlaceCents ?? 0) : 0;
  const money = (cents: number) => formatPrice(cents, course.currency);
  const fee = !reduced && course.signupFeeCents && course.signupFeeCents > 0 ? course.signupFeeCents : 0;
  const totalFee = count * fee;

  // Beim Schrittwechsel die Ueberschrift fokussieren (Screenreader und Tastatur).
  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  function toggleSaved(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function addDraft(relation: ParticipantRelationValue) {
    const input = emptyParticipantInput(relation);
    if (relation === "SELF") {
      input.name = account.name;
      input.email = account.email;
    }
    setDrafts((current) => [...current, { key: nextKey, input, errors: {} }]);
    setNextKey((k) => k + 1);
  }

  function updateDraft(key: number, patch: Partial<ParticipantInput>) {
    setDrafts((current) =>
      current.map((draft) => {
        if (draft.key !== key) return draft;
        // Fehler der geaenderten Felder ausblenden
        const errors = { ...draft.errors };
        for (const field of Object.keys(patch)) delete (errors as Record<string, unknown>)[field];
        return { ...draft, input: { ...draft.input, ...patch }, errors };
      }),
    );
  }

  function removeDraft(key: number) {
    setDrafts((current) => current.filter((draft) => draft.key !== key));
  }

  function goToSummary() {
    setFormError(null);
    if (count === 0) {
      setFormError("Bitte wähle mindestens einen Teilnehmer aus oder füge einen hinzu.");
      return;
    }
    if (freePlaces != null && count > freePlaces) {
      setFormError(
        freePlaces === 1
          ? "In diesem Kurs ist nur noch 1 Platz frei. Bitte melde nur 1 Teilnehmer an."
          : `In diesem Kurs sind nur noch ${freePlaces} Plätze frei. Bitte melde höchstens ${freePlaces} Teilnehmer an.`,
      );
      return;
    }
    if (count > MAX_PARTICIPANTS_PER_ORDER) {
      setFormError(`Pro Anmeldung sind höchstens ${MAX_PARTICIPANTS_PER_ORDER} Teilnehmer möglich.`);
      return;
    }

    let firstInvalid: { key: number; field: string } | null = null;
    const checked = drafts.map((draft) => {
      const { errors } = validateParticipant(draft.input);
      const field = Object.keys(errors)[0];
      if (field && !firstInvalid) firstInvalid = { key: draft.key, field };
      return { ...draft, errors };
    });
    setDrafts(checked);
    if (firstInvalid) {
      const { key, field } = firstInvalid;
      requestAnimationFrame(() => document.getElementById(`draft-${key}-${field}`)?.focus());
      return;
    }
    setStep(2);
  }

  async function submit() {
    setFormError(null);
    setLoading(true);
    try {
      const response = await fetch("/api/enrollments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: course.id,
          accessCode: course.accessCode,
          invitationToken: freeInvitationToken ?? reduced?.token ?? undefined,
          familyPlaces: family?.places ?? undefined,
          sadaqaPlaces: offerSadaqa ? sadaqa : 0,
          existingParticipantIds: [...selected],
          newParticipants: drafts.map((draft) => draft.input),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (data.clientSecret) {
        setPayment({ clientSecret: data.clientSecret, sessionId: data.sessionId, cancelUrl: data.cancelUrl });
        setStep(3);
        return;
      }
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      if (data.fieldErrors) {
        const byIndex = data.fieldErrors as Record<string, ParticipantErrors>;
        setDrafts((current) =>
          current.map((draft, index) => ({ ...draft, errors: byIndex[index] ?? {} })),
        );
        setStep(1);
      }
      setFormError(data.error ?? "Die Anmeldung konnte nicht gestartet werden. Bitte versuche es erneut.");
    } catch {
      setFormError("Die Anmeldung konnte nicht gestartet werden. Bitte versuche es in einem Moment noch einmal.");
    } finally {
      setLoading(false);
    }
  }

  // Ausweg, wenn die eingebettete Zahlung klemmt: dieselbe Zahlung auf der Stripe-Seite.
  async function openHostedPayment(sessionId: string) {
    setFormError(null);
    setLoading(true);
    try {
      const response = await fetch("/api/enrollments/checkout/hosted", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId }),
      });
      const data = await response.json().catch(() => ({}));
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      setFormError(data.error ?? "Die Stripe-Seite konnte nicht geöffnet werden.");
    } catch {
      setFormError("Die Stripe-Seite konnte nicht geöffnet werden. Bitte versuche es noch einmal.");
    }
    setLoading(false);
  }

  const summaryRows = [
    ...participants
      .filter((p) => selected.has(p.id))
      .map((p) => ({ key: p.id, name: p.name, relation: p.relation })),
    ...drafts.map((d) => ({ key: `draft-${d.key}`, name: d.input.name.trim(), relation: d.input.relation })),
  ];

  return (
    <div className="mx-auto max-w-2xl">
      <p className="text-xs uppercase tracking-[0.18em] text-azure-700">Anmeldung</p>
      <h1 className="mt-1 text-3xl font-semibold leading-tight text-azure-800">{course.title}</h1>
      <p className="mt-1 text-brand-900/75">
        {isFree ? (
          "Du bist eingeladen: Die Teilnahme ist für dich kostenlos."
        ) : (
          <>
            {reduced
              ? `Vergünstigter Beitrag (Platz aus dem Fördertopf): ${money(reduced.ownShareCents)} pro Teilnehmer und Monat`
              : family
                ? `Familienpreis für alle Quran-Kinderkurse zusammen: ${familyTierSummary(family.tiers, money)} pro Monat`
                : `${formatPrice(course.priceCents, course.currency)} pro Teilnehmer und Monat`}
            {fee > 0 && ` · einmalig ${formatPrice(fee, course.currency)} Anmeldegebühr`} · monatlich
            kündbar
            {family && family.places > 0 && (
              <span className="mt-1 block text-sm">
                Du hast schon {family.places} {family.places === 1 ? "Platz" : "Plätze"} im Familien-Abo (
                {money(familyBefore)} pro Monat). Neue Plätze kommen dazu.
              </span>
            )}
          </>
        )}
      </p>

      <p className="mt-1 text-sm text-brand-900/75">
        Angemeldet als {account.name} ({account.email})
      </p>

      <ol className="mt-6 flex gap-3 text-sm" aria-label="Fortschritt">
        {[
          { n: 1, label: "Teilnehmer" },
          { n: 2, label: "Prüfen und anmelden" },
          // Dazubuchen ins Familien-Abo und kostenlose Einladungen brauchen keinen Zahlungsschritt.
          ...(isFree || (family && family.places > 0) ? [] : [{ n: 3, label: "Bezahlen" }]),
        ].map(({ n, label }) => (
          <li
            key={n}
            aria-current={step === n ? "step" : undefined}
            className={`flex items-center gap-2 rounded-full border px-3 py-1 ${
              step === n ? "border-brass bg-brass text-white" : "border-brand-200 text-brand-900/70"
            }`}
          >
            <span className="font-semibold">{n}</span>
            <span>{label}</span>
          </li>
        ))}
      </ol>

      <div className="mt-6 space-y-5">
        <FormAlert>{formError}</FormAlert>

        {step === 1 && (
          <>
            {enrolledAlready.length > 0 && (
              <div role="status" className="border border-azure-200 bg-azure-50 p-4 text-azure-900">
                <p className="font-semibold">
                  {selfEnrolled
                    ? "Du bist für diesen Kurs bereits eingeschrieben."
                    : `${joinNames(enrolledAlready.map((p) => p.name))} ${
                        enrolledAlready.length === 1 ? "ist" : "sind"
                      } für diesen Kurs bereits eingeschrieben.`}
                </p>
                {selfEnrolled && enrolledAlready.length > 1 && (
                  <p className="mt-1 text-sm">
                    Ebenfalls eingeschrieben:{" "}
                    {joinNames(enrolledAlready.filter((p) => p.relation !== "SELF").map((p) => p.name))}.
                  </p>
                )}
                <p className="mt-1 text-sm">
                  Du musst nichts weiter tun. Termine und Zugang zum Unterricht findest du in deinem{" "}
                  <Link href="/dashboard" className="font-medium underline underline-offset-2">
                    Dashboard
                  </Link>
                  . Hier kannst du nur <strong>weitere Personen</strong> anmelden, zum Beispiel deine
                  Kinder.
                </p>
              </div>
            )}

            <div>
              <h2
                ref={headingRef}
                tabIndex={-1}
                className="text-2xl font-semibold text-azure-800 outline-none"
              >
                {enrolledAlready.length > 0 ? "Möchtest du weitere Personen anmelden?" : "Wen meldest du an?"}
              </h2>
              <p className="mt-1 text-brand-900/75">
                Du kannst dich selbst, deine Kinder oder andere Personen anmelden, auch mehrere
                zugleich. Dein Konto ({account.email}) {isFree ? "meldet an" : "bucht und bezahlt"},
                du musst nicht selbst teilnehmen.
              </p>
            </div>

            {participants.length > 0 && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold text-brand-900">Bereits angelegt</legend>
                {participants.map((p) => (
                  <label
                    key={p.id}
                    className={`flex items-start gap-3 border bg-white p-3 ${
                      p.enrolled ? "border-brand-200 opacity-70" : "cursor-pointer border-brand-200 hover:border-azure-700"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5 h-5 w-5 accent-brand-600"
                      checked={selected.has(p.id)}
                      disabled={p.enrolled}
                      onChange={() => toggleSaved(p.id)}
                    />
                    <span className="text-sm">
                      <span className="font-medium text-brand-900">{p.name}</span>{" "}
                      <span className="text-brand-900/70">
                        ({RELATION_LABELS[p.relation]}
                        {p.birthYear ? `, Jahrgang ${p.birthYear}` : ""})
                      </span>
                      {p.enrolled && (
                        <span className="block text-brand-900/70">Schon in diesem Kurs angemeldet</span>
                      )}
                    </span>
                  </label>
                ))}
              </fieldset>
            )}

            {drafts.map((draft, index) => (
              <DraftCard
                key={draft.key}
                draft={draft}
                position={index + 1}
                onChange={(patch) => updateDraft(draft.key, patch)}
                onRemove={() => removeDraft(draft.key)}
              />
            ))}

            <div>
              {count === 0 ? (
                <p className="text-sm font-semibold text-brand-900">Person hinzufügen</p>
              ) : (
                <>
                  <p className="text-sm font-semibold text-brand-900">Weitere Person anmelden (optional)</p>
                  {/* Ohne diesen Hinweis meinten Teilnehmer, sie muessten sich hier noch einmal
                      selbst eintragen. */}
                  <p className="mt-1 text-sm text-brand-900/75">
                    {selectedSelf
                      ? "Du bist oben schon eingetragen und musst dich nicht noch einmal anmelden."
                      : count === 1
                        ? "Die Person oben ist schon eingetragen."
                        : "Die Personen oben sind schon eingetragen."}{" "}
                    Füge hier nur weitere Personen hinzu, die ebenfalls teilnehmen sollen, sonst
                    einfach auf „Weiter“.
                  </p>
                </>
              )}
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                {!hasSelf && (
                  <AddButton title="Mich selbst" hint="Ich nehme teil" onClick={() => addDraft("SELF")} />
                )}
                <AddButton
                  title="Mein Kind"
                  hint="Kinder und Jugendliche unter 18"
                  onClick={() => addDraft("CHILD")}
                />
                <AddButton
                  title="Andere Person"
                  hint="Eine erwachsene Person"
                  onClick={() => addDraft("OTHER")}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-brand-200 pt-5">
              <p className="text-sm text-brand-900/75" aria-live="polite">
                {count === 0 ? (
                  "Noch niemand ausgewählt"
                ) : (
                  <>
                    Wird angemeldet: <strong>{joinNames(chosenNames)}</strong>
                  </>
                )}
              </p>
              <button type="button" onClick={goToSummary} className={PRIMARY_BUTTON}>
                Weiter
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div>
              <h2
                ref={headingRef}
                tabIndex={-1}
                className="text-2xl font-semibold text-azure-800 outline-none"
              >
                Prüfen und anmelden
              </h2>
              <p className="mt-1 text-brand-900/75">
                {isFree
                  ? "Bitte kontrolliere deine Angaben. Die Anmeldung ist kostenlos, eine Zahlung ist nicht nötig."
                  : "Bitte kontrolliere deine Angaben, danach bezahlst du im nächsten Schritt sicher über Stripe."}
              </p>
            </div>

            <div className="border border-gold-400/40 bg-white p-5">
              <h3 className="font-semibold text-azure-800">{course.title}</h3>
              <ul className="mt-3 divide-y divide-brand-100">
                {summaryRows.map((row) => (
                  <li key={row.key} className="flex items-center justify-between py-2 text-sm">
                    <span>
                      <span className="font-medium text-brand-900">{row.name}</span>{" "}
                      <span className="text-brand-900/70">({RELATION_LABELS[row.relation]})</span>
                    </span>
                    <span>
                      {isFree ? (
                        "kostenlos"
                      ) : (
                        <>
                          {family ? "Familienpreis" : `${money(unitCents)} / Monat`}
                          {fee > 0 && ` + ${formatPrice(fee, course.currency)} einmalig`}
                        </>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              {/* Zurueck zu Schritt 1, um weitere Kinder oder Personen dazuzunehmen */}
              <button
                type="button"
                onClick={() => setStep(1)}
                className="mt-2 text-sm font-medium text-azure-800 underline underline-offset-2 hover:text-azure-700"
              >
                + Weitere Person hinzufügen
              </button>
              {!isFree && (
              <>
              {family ? (
                <>
                  <p className="mt-3 flex items-center justify-between border-t border-brand-200 pt-3 font-semibold text-brand-900">
                    <span>Familien-Abo pro Monat{family.places > 0 ? " (neu)" : ""}</span>
                    <span>{money(familyAfter)}</span>
                  </p>
                  {family.places > 0 && (
                    <p className="mt-1 flex items-center justify-between text-sm text-brand-900/80">
                      <span>
                        bisher {money(familyBefore)}, also {money(total)} mehr pro Monat
                      </span>
                    </p>
                  )}
                </>
              ) : (
                <>
                  {sadaqaCents > 0 && (
                    <p className="mt-3 flex items-center justify-between border-t border-brand-200 pt-3 text-sm text-brand-900">
                      <span>
                        {sadaqa} Sadaqa-{sadaqa === 1 ? "Platz" : "Plätze"} (anonym verschenkt)
                      </span>
                      <span>{money(sadaqaCents)} / Monat</span>
                    </p>
                  )}
                  <p className="mt-3 flex items-center justify-between border-t border-brand-200 pt-3 font-semibold text-brand-900">
                    <span>Gesamt pro Monat</span>
                    <span>{money(total + sadaqaCents)}</span>
                  </p>
                </>
              )}
              {family && sadaqaCents > 0 && (
                <p className="mt-1 flex items-center justify-between font-semibold text-brand-900">
                  <span>
                    dazu {sadaqa} Sadaqa-{sadaqa === 1 ? "Platz" : "Plätze"} (anonym verschenkt)
                  </span>
                  <span>{money(sadaqaCents)} / Monat</span>
                </p>
              )}
              {fee > 0 && (
                <p className="mt-1 flex items-center justify-between font-semibold text-brand-900">
                  <span>Einmalige Anmeldegebühr</span>
                  <span>{formatPrice(totalFee, course.currency)}</span>
                </p>
              )}
              {family && family.places > 0 ? (
                <p className="mt-2 text-sm text-brand-900/75">
                  Die neuen Plätze kommen in dein bestehendes Familien-Abo und werden mit der gespeicherten
                  Zahlungsmethode abgerechnet. Für den Rest des laufenden Monats wird der Unterschied anteilig sofort
                  berechnet{fee > 0 && " (zusammen mit der Anmeldegebühr)"}. Monatlich kündbar.
                </p>
              ) : (
                <p className="mt-2 text-sm text-brand-900/75">
                  Monatlich kündbar, keine Mindestlaufzeit. Die Abrechnung erfolgt monatlich über
                  Stripe, die erste Zahlung wird sofort fällig
                  {fee > 0 && " (zusammen mit der Anmeldegebühr)"}.
                  {family && " Weitere Kinder oder Kurse mit Familienpreis kommen später in dasselbe Abo."}
                </p>
              )}
              </>
              )}
            </div>

            {offerSadaqa && (
              <SadaqaBox value={sadaqa} onChange={setSadaqa} placePrice={money(sadaqaPlaceCents ?? 0)} />
            )}

            <p className="text-sm text-brand-900/75">
              {isFree
                ? "Mit einem Klick auf „Kostenlos anmelden“ werden die oben genannten Teilnehmer in den Kurs eingetragen. "
                : "Mit einem Klick auf „Zahlungspflichtig anmelden“ schließt du ein kostenpflichtiges Abo für die oben genannten Teilnehmer ab. "}
              Details zur Verarbeitung der Daten findest du in der{" "}
              <Link href="/datenschutz" target="_blank" className="font-medium underline">
                Datenschutzerklärung
              </Link>
              .
            </p>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-brand-200 pt-5">
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setStep(1);
                }}
                className={SECONDARY_BUTTON}
                disabled={loading}
              >
                Zurück
              </button>
              <ActionButton
                type="button"
                onClick={submit}
                pending={loading}
                pendingLabel="Einen Moment …"
                className={PRIMARY_BUTTON}
              >
                {isFree
                  ? "Kostenlos anmelden"
                  : family && family.places > 0
                    ? "Zahlungspflichtig dazubuchen"
                    : "Zahlungspflichtig anmelden"}
              </ActionButton>
            </div>
          </>
        )}

        {step === 3 && payment && (
          <>
            <div>
              <h2
                ref={headingRef}
                tabIndex={-1}
                className="text-2xl font-semibold text-azure-800 outline-none"
              >
                Bezahlen
              </h2>
              <p className="mt-1 text-brand-900/75">
                Die Zahlung läuft sicher über Stripe. Nach der Zahlung kommst du automatisch zu deinen Kursen.
              </p>
            </div>

            <EmbeddedPayment clientSecret={payment.clientSecret}>
              <div className="space-y-3 border-b border-gold-400/40 bg-brand-50 p-4 text-sm text-brand-900">
                <p>
                  Wähle unten eine Zahlungsart. Die E-Mail-Adresse <strong>{account.email}</strong> ist schon
                  eingetragen, dort musst du nichts ausfüllen.
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <span>Klappt etwas nicht, z. B. das automatische Ausfüllen?</span>
                  <ActionButton
                    type="button"
                    onClick={() => openHostedPayment(payment.sessionId)}
                    pending={loading}
                    pendingLabel="Einen Moment …"
                    className="border border-azure-800 bg-white px-4 py-2 font-medium text-azure-800 transition hover:bg-azure-800 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-azure-700"
                  >
                    Auf der Stripe-Seite bezahlen
                  </ActionButton>
                </div>
              </div>
            </EmbeddedPayment>

            <div className="border-t border-brand-200 pt-5">
              {/* Neu laden statt nur zurueckzuspringen: Die neuen Teilnehmer sind schon gespeichert. */}
              <button
                type="button"
                onClick={() => {
                  window.location.href = payment.cancelUrl;
                }}
                className={SECONDARY_BUTTON}
              >
                Zurück
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// Gut sichtbarer Hinweis: einen weiteren Platz als Sadaqa verschenken (anonym, monatlich im selben
// Abo, endet mit der Kuendigung). Daneben der Link zur Foerdermitgliedschaft.
function SadaqaBox({
  value,
  onChange,
  placePrice,
}: {
  value: number;
  onChange: (value: number) => void;
  placePrice: string;
}) {
  return (
    <fieldset className="border-2 border-gold-400 bg-white p-5">
      <legend className="px-2 text-lg font-semibold text-azure-800">Einen Platz als Sadaqa verschenken</legend>
      <p className="text-sm text-brand-900/85">
        Nicht jede Familie kann sich den Unterricht leisten. Mit einem Sadaqa-Platz schenkst du jemandem mit wenig
        Geld einen Platz im Unterricht, <strong>anonym</strong>: Niemand erfährt, von wem er kommt. Ein Platz kostet{" "}
        <strong>{placePrice} im Monat</strong>, wird zusammen mit deinem Abo abgerechnet und endet, wenn du kündigst.
      </p>
      <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Sadaqa-Plätze">
        {SADAQA_CHOICES.map((n) => (
          <label
            key={n}
            className={`cursor-pointer border px-4 py-2 text-sm font-medium transition focus-within:outline focus-within:outline-2 focus-within:outline-azure-700 ${
              value === n ? "border-brass bg-brass text-white" : "border-brand-300 bg-white text-brand-900 hover:bg-brand-50"
            }`}
          >
            <input
              type="radio"
              name="sadaqa"
              value={n}
              checked={value === n}
              onChange={() => onChange(n)}
              className="sr-only"
            />
            {n === 0 ? "Nein, danke" : n === 1 ? "1 Platz" : `${n} Plätze`}
          </label>
        ))}
      </div>
      <p className="mt-3 text-sm text-brand-900/75">
        Lieber unabhängig vom Kurs helfen?{" "}
        <Link href="/foerdern" target="_blank" className="font-medium text-azure-800 underline underline-offset-2">
          Fördermitglied werden
        </Link>{" "}
        – mit einem monatlichen Beitrag deiner Wahl für den gemeinsamen Fördertopf.
      </p>
    </fieldset>
  );
}

function AddButton({ title, hint, onClick }: { title: string; hint: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="border border-dashed border-brand-400 bg-white p-3 text-left transition hover:border-azure-700 hover:bg-brand-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-azure-700"
    >
      <span className="block font-medium text-brand-900">+ {title}</span>
      <span className="block text-sm text-brand-900/70">{hint}</span>
    </button>
  );
}

function DraftCard({
  draft,
  position,
  onChange,
  onRemove,
}: {
  draft: Draft;
  position: number;
  onChange: (patch: Partial<ParticipantInput>) => void;
  onRemove: () => void;
}) {
  const { input, errors, key } = draft;
  const id = (field: string) => `draft-${key}-${field}`;
  const range = childBirthYearRange();

  const titles: Record<ParticipantRelationValue, string> = {
    SELF: "Du selbst",
    CHILD: "Kind",
    OTHER: "Andere erwachsene Person",
  };

  return (
    <section
      aria-labelledby={id("title")}
      className="space-y-4 border border-gold-400/40 bg-white p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h3 id={id("title")} className="font-semibold text-azure-800">
          Teilnehmer neu: {titles[input.relation]}
          <span className="sr-only"> (Nr. {position})</span>
        </h3>
        <button
          type="button"
          onClick={onRemove}
          className="text-sm font-medium text-azure-800 underline underline-offset-2 hover:text-azure-700"
        >
          Entfernen
        </button>
      </div>

      {input.relation === "SELF" ? (
        <p className="text-sm text-brand-900/80">
          Du nimmst mit deinem Konto teil: <strong>{account(input)}</strong>. Die Zugangslinks
          kommen an diese Adresse.
        </p>
      ) : (
        <>
          <FloatingField
            id={id("name")}
            label={input.relation === "CHILD" ? "Name des Kindes" : "Vor- und Nachname"}
            required
            autoComplete="off"
            value={input.name}
            onChange={(event) => onChange({ name: event.target.value })}
            error={errors.name}
          />
          <FloatingField
            id={id("muslimName")}
            label="Muslimischer Name (optional)"
            autoComplete="off"
            value={input.muslimName}
            onChange={(event) => onChange({ muslimName: event.target.value })}
            hint="Falls ein muslimischer Rufname verwendet wird, sprechen Lehrkraft und E-Mails die Person damit an."
            error={errors.muslimName}
          />
          {input.relation === "CHILD" && (
            <FloatingField
              id={id("birthYear")}
              label="Geburtsjahr"
              required
              inputMode="numeric"
              maxLength={4}
              autoComplete="off"
              value={input.birthYear}
              onChange={(event) => onChange({ birthYear: event.target.value.replace(/\D/g, "") })}
              hint={`Jahrgang ${range.min} bis ${range.max}. Wir fragen nur das Jahr ab.`}
              error={errors.birthYear}
            />
          )}
          <FloatingField
            id={id("email")}
            type="email"
            label={input.relation === "CHILD" ? "E-Mail-Adresse des Kindes (optional)" : "E-Mail-Adresse"}
            required={input.relation !== "CHILD"}
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            autoComplete="off"
            value={input.email}
            onChange={(event) => onChange({ email: event.target.value })}
            hint={
              input.relation === "CHILD"
                ? "Ohne eigene Adresse gehen alle Mails und Zugangslinks an dich."
                : "Hierhin schicken wir die Zugangslinks und Erinnerungen."
            }
            error={errors.email}
          />
        </>
      )}

      <div className="space-y-3 bg-brand-50 p-4">
        <FloatingField
          id={id("whatsapp")}
          type="tel"
          label="WhatsApp-Nummer (optional)"
          inputMode="tel"
          autoComplete="off"
          value={input.whatsapp}
          onChange={(event) => onChange({ whatsapp: event.target.value })}
          hint={
            <>
              Für jeden Kurs richten wir eine WhatsApp-Gruppe für Ankündigungen ein.
              {input.relation === "CHILD" ? " Bei Kindern bitte die Nummer der Eltern angeben." : ""}
            </>
          }
          error={errors.whatsapp}
        />
        {input.whatsapp.trim() && (
          <CheckboxField
            id={id("whatsappConsent")}
            checked={input.whatsappConsent}
            onChange={(event) => onChange({ whatsappConsent: event.target.checked })}
            error={errors.whatsappConsent}
          >
            Ich bin einverstanden, dass diese Nummer an die Lehrkraft weitergegeben wird und für
            die WhatsApp-Gruppe des Kurses verwendet wird. Die Einwilligung kann ich jederzeit
            widerrufen.
          </CheckboxField>
        )}
      </div>

      {input.relation === "CHILD" && (
        <CheckboxField
          id={id("consentConfirmed")}
          checked={input.consentConfirmed}
          onChange={(event) => onChange({ consentConfirmed: event.target.checked })}
          error={errors.consentConfirmed}
        >
          Ich bin für dieses Kind sorgeberechtigt und melde es verbindlich zum Kurs an.
        </CheckboxField>
      )}
      {input.relation === "OTHER" && (
        <CheckboxField
          id={id("consentConfirmed")}
          checked={input.consentConfirmed}
          onChange={(event) => onChange({ consentConfirmed: event.target.checked })}
          error={errors.consentConfirmed}
        >
          Die Person ist mindestens 18 Jahre alt und mit der Anmeldung und der Weitergabe ihrer
          Daten an die Kursleitung einverstanden.
        </CheckboxField>
      )}
    </section>
  );
}

function account(input: ParticipantInput) {
  return `${input.name} (${input.email})`;
}
