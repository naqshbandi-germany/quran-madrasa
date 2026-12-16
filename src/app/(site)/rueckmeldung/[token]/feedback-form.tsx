"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { ReadingSampleRecorder } from "@/components/reading-sample-recorder";
import type { FeedbackQuestion, FeedbackState } from "@/lib/session-feedback";

type RecordingInfo = { id: string; topic: string; durationSec: number | null };

type Props = {
  token: string;
  initial: FeedbackState;
  recordings: RecordingInfo[];
  maxRecordings: number;
  contentQuestions: readonly FeedbackQuestion[];
  techQuestions: readonly FeedbackQuestion[];
  topics: { general: string; tech: string };
};

type SaveStatus = "idle" | "saving" | "saved" | "error";

const CHIP = "border px-3 py-1.5 text-sm transition-colors";
const CHIP_ON = "border-azure-700 bg-azure-700 text-white";
const CHIP_OFF = "border-brand-300 bg-white text-brand-800 hover:border-azure-600";
const TEXTAREA = "mt-1 w-full border border-brand-300 bg-white px-3 py-2 text-sm";
const BOX = "space-y-4 border border-gold-400/40 bg-white p-5";

function Stars({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => {
        const on = value !== null && n <= value;
        return (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} von 5 Sternen`}
            onClick={() => onChange(value === n ? null : n)}
            className={`text-4xl leading-none transition-transform hover:scale-110 ${on ? "text-gold-400" : "text-brand-200"}`}
          >
            ★
          </button>
        );
      })}
    </div>
  );
}

export function FeedbackForm({ token, initial, recordings, maxRecordings, contentQuestions, techQuestions, topics }: Props) {
  const router = useRouter();
  const [state, setState] = useState<FeedbackState>(initial);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [contentOpen, setContentOpen] = useState(
    Object.keys(initial.answers).some((k) => contentQuestions.some((q) => q.key === k)),
  );
  const [techOpen, setTechOpen] = useState(Object.keys(initial.answers).some((k) => techQuestions.some((q) => q.key === k)));
  const [finishing, setFinishing] = useState(false);

  // Speichern: kurz nach jeder Aenderung den ganzen Stand schicken. Laeuft schon eine Anfrage,
  // wird danach der neueste Stand nachgeschickt.
  const latest = useRef(state);
  const dirty = useRef(false);
  const inFlight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastOk = useRef(true);
  // Ungesendete Sprachnachrichten je Thema (gemeldet vom Rekorder)
  const pendingVoice = useRef(new Map<string, () => Promise<boolean>>());

  const flush = useCallback(async () => {
    if (inFlight.current || !dirty.current) return;
    inFlight.current = true;
    dirty.current = false;
    setStatus("saving");
    try {
      const res = await fetch("/api/rueckmeldung", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, state: latest.current }),
      });
      lastOk.current = res.ok;
      setStatus(res.ok ? "saved" : "error");
    } catch {
      dirty.current = true;
      lastOk.current = false;
      setStatus("error");
    } finally {
      inFlight.current = false;
      if (dirty.current) void flush();
    }
  }, [token]);

  function update(change: (s: FeedbackState) => FeedbackState, delay = 0) {
    setState((prev) => {
      const next = change(prev);
      latest.current = next;
      return next;
    });
    dirty.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), delay);
  }

  // Seite wird verlassen: noch nicht gespeicherte Texte mitschicken.
  useEffect(() => {
    function onHide() {
      if (!dirty.current) return;
      dirty.current = false;
      const body = new Blob([JSON.stringify({ token, state: latest.current })], { type: "application/json" });
      navigator.sendBeacon("/api/rueckmeldung", body);
    }
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [token]);

  // Fertig: alles Offene speichern und erst danach auf die Danke-Seite wechseln.
  async function finish() {
    if (finishing) return;
    // Ungesendete Sprachnachricht nicht stillschweigend verlieren: nachfragen und mitsenden.
    // Bei „Abbrechen“ oder wenn das Senden nicht klappt, bleibt man auf dem Bogen.
    const voice = [...pendingVoice.current.values()];
    if (voice.length > 0) {
      const ask =
        voice.length === 1
          ? "Deine Sprachnachricht ist noch nicht gesendet – jetzt senden?"
          : "Deine Sprachnachrichten sind noch nicht gesendet – jetzt senden?";
      if (!window.confirm(ask)) return;
      setFinishing(true);
      const results = [];
      for (const sendPending of voice) results.push(await sendPending());
      if (results.some((ok) => !ok)) {
        setFinishing(false);
        return;
      }
    }
    setFinishing(true);
    if (timer.current) clearTimeout(timer.current);
    const wait = () => new Promise((r) => setTimeout(r, 100));
    for (let i = 0; i < 100 && (inFlight.current || dirty.current); i++) {
      if (!inFlight.current) await flush();
      else await wait();
    }
    if (lastOk.current && !dirty.current) {
      router.push(`/rueckmeldung/${encodeURIComponent(token)}/danke`);
    } else {
      setFinishing(false);
    }
  }

  function setRating(field: "contentRating" | "techRating", value: number | null) {
    update((s) => ({ ...s, [field]: value }));
    // Bei mittleren oder schlechten Sternen die Details gleich anbieten
    if (value !== null && value <= 3) {
      if (field === "contentRating") setContentOpen(true);
      else setTechOpen(true);
    }
  }

  function setAnswer(key: string, value: string) {
    update((s) => {
      const answers = { ...s.answers };
      if (answers[key] === value) delete answers[key];
      else answers[key] = value;
      return { ...s, answers };
    });
  }

  function setComment(key: string, text: string) {
    update((s) => ({ ...s, comments: { ...s.comments, [key]: text } }), 800);
  }

  async function deleteRecording(id: string) {
    if (!window.confirm("Diese Sprachnachricht löschen?")) return;
    await fetch(`/api/rueckmeldung/aufnahme/${id}?t=${encodeURIComponent(token)}`, { method: "DELETE" });
    router.refresh();
  }

  const recordingsLeft = maxRecordings - recordings.length;

  // Als Funktionsaufruf statt eigener Komponente, damit Eingaben beim Tippen nicht neu aufgebaut werden.
  function noteFields(topic: string, label: string, alwaysOpen = false) {
    return (
      <NoteBlock
        key={topic}
        topic={topic}
        label={label}
        alwaysOpen={alwaysOpen}
        token={token}
        text={state.comments[topic] ?? ""}
        onText={(t) => setComment(topic, t)}
        recordings={recordings.filter((r) => r.topic === topic)}
        recordingsLeft={recordingsLeft}
        onDelete={deleteRecording}
        onPendingVoice={(sendPending) => {
          if (sendPending) pendingVoice.current.set(topic, sendPending);
          else pendingVoice.current.delete(topic);
        }}
      />
    );
  }

  function questionList(questions: readonly FeedbackQuestion[]) {
    return (
      <ol className="space-y-5">
        {questions.map((q) => (
          <li key={q.key} className="space-y-2">
            <p className="font-medium text-brand-900">{q.label}</p>
            <div className="flex flex-wrap gap-2">
              {q.options.map(([value, text]) => {
                const on = state.answers[q.key] === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setAnswer(q.key, value)}
                    className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}
                  >
                    {text}
                  </button>
                );
              })}
            </div>
            {noteFields(q.key, "Anmerkung")}
          </li>
        ))}
      </ol>
    );
  }

  const lowContent = state.contentRating !== null && state.contentRating <= 3;
  const lowTech = state.techRating !== null && state.techRating <= 3;

  return (
    <div className="space-y-6">
      {/* Inhaltlich */}
      <section className={BOX}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-azure-800">Inhaltlich</h2>
            <p className="text-sm text-brand-700">Wie hat dir der Unterricht heute gefallen?</p>
          </div>
          <Stars label="Inhaltlich" value={state.contentRating} onChange={(v) => setRating("contentRating", v)} />
        </div>
        {contentOpen ? (
          <div className="space-y-5 border-t border-brand-100 pt-4">
            {lowContent && <p className="text-sm text-brand-700">Magst du uns sagen, was nicht gepasst hat?</p>}
            {questionList(contentQuestions)}
            {noteFields(topics.general, "Möchtest du der Lehrkraft noch etwas sagen?", true)}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setContentOpen(true)}
            className={lowContent ? "btn-primary px-4 py-2 text-sm" : "text-sm font-medium text-azure-800 underline"}
          >
            {lowContent ? "Magst du uns sagen, was nicht gepasst hat? ›" : "Detaillierte Bewertung ›"}
          </button>
        )}
      </section>

      {/* Technisch */}
      <section className={BOX}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-azure-800">Technisch</h2>
            <p className="text-sm text-brand-700">Wie gut hat die Technik funktioniert?</p>
          </div>
          <Stars label="Technisch" value={state.techRating} onChange={(v) => setRating("techRating", v)} />
        </div>
        {techOpen ? (
          <div className="space-y-5 border-t border-brand-100 pt-4">
            {questionList(techQuestions)}
            {noteFields(topics.tech, "Was ist passiert?", true)}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setTechOpen(true)}
            className={lowTech ? "btn-primary px-4 py-2 text-sm" : "text-sm font-medium text-azure-800 underline"}
          >
            {lowTech ? "Was hat technisch nicht geklappt? ›" : "Detaillierte Bewertung ›"}
          </button>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => void finish()}
          disabled={finishing}
          className="btn-primary px-5 py-2 disabled:opacity-70"
        >
          {finishing ? "Einen Moment …" : "Fertig"}
        </button>
        <p role="status" aria-live="polite" className="text-sm">
          {status === "saving" ? (
            <span className="text-brand-600">Wird gespeichert …</span>
          ) : status === "saved" ? (
            <span className="text-green-800">✓ Gespeichert</span>
          ) : status === "error" ? (
            <span className="font-medium text-red-700">Speichern hat nicht geklappt. Bitte prüfe deine Verbindung.</span>
          ) : null}
        </p>
      </div>
    </div>
  );
}

function formatSeconds(total: number | null) {
  if (!total) return "";
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")} Min.`;
}

// Anmerkung zu einer Frage: Text oder Sprachnachricht. Zugeklappt nur ein Link.
function NoteBlock({
  topic,
  label,
  alwaysOpen,
  token,
  text,
  onText,
  recordings,
  recordingsLeft,
  onDelete,
  onPendingVoice,
}: {
  topic: string;
  label: string;
  alwaysOpen: boolean;
  token: string;
  text: string;
  onText: (t: string) => void;
  recordings: RecordingInfo[];
  recordingsLeft: number;
  onDelete: (id: string) => void;
  onPendingVoice: (sendPending: (() => Promise<boolean>) | null) => void;
}) {
  const [open, setOpen] = useState(alwaysOpen || Boolean(text) || recordings.length > 0);
  const [recorderOpen, setRecorderOpen] = useState(false);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-xs text-brand-700 underline">
        + {label}
      </button>
    );
  }

  return (
    <div className="space-y-2">
      <label className="block text-sm text-brand-700">
        {label} <span className="text-brand-600">(optional)</span>
        <textarea
          value={text}
          onChange={(e) => onText(e.target.value)}
          rows={alwaysOpen ? 3 : 2}
          maxLength={2000}
          className={TEXTAREA}
        />
      </label>
      {recordings.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-3 text-sm">
          <audio controls preload="none" src={`/api/rueckmeldung/aufnahme/${r.id}?t=${encodeURIComponent(token)}`} />
          <span className="text-brand-600">{formatSeconds(r.durationSec)}</span>
          <button type="button" onClick={() => onDelete(r.id)} className="text-red-700 underline">
            Löschen
          </button>
        </div>
      ))}
      {recorderOpen ? (
        <ReadingSampleRecorder
          courseId=""
          participants={[]}
          sessions={[]}
          onPendingChange={onPendingVoice}
          upload={{
            url: "/api/rueckmeldung/aufnahme",
            fields: { token, topic },
            sendLabel: "Sprachnachricht senden",
            successMessage: "Danke! Deine Sprachnachricht ist gespeichert.",
            consentText: (
              <>
                Ich bin mindestens 18 Jahre alt (oder nehme als Erziehungsberechtigte/r mit meinem Kind auf) und habe den{" "}
                <a href="/datenschutz" target="_blank" className="underline">
                  Datenschutzhinweis
                </a>{" "}
                gelesen. Die Lehrkraft erkennt mich an der Stimme.
              </>
            ),
            footnote:
              "Höchstens 5 Minuten. Die Sprachnachricht hören nur die Lehrkraft und die Verwaltung. Sie wird nach 6 Monaten automatisch gelöscht.",
          }}
        />
      ) : recordingsLeft > 0 ? (
        <button type="button" onClick={() => setRecorderOpen(true)} className="text-xs text-brand-700 underline">
          🎤 Lieber eine Sprachnachricht aufnehmen
        </button>
      ) : null}
    </div>
  );
}
