import { nameWithMuslimName } from "@/lib/course-manage";
import { prisma } from "@/lib/prisma";
import {
  CONTENT_QUESTIONS,
  FREE_TOPICS,
  TECH_QUESTIONS,
  answerLabel,
  answerTone,
  averageRating,
  formatRating,
  readFeedbackState,
  type AnswerTone,
  type FeedbackQuestion,
  type FeedbackState,
} from "@/lib/session-feedback";

// Farben der Balken (geprueft auf Farbsehschwaeche): gewuenscht blau, Abweichung gelb, Problem
// rot, trifft nicht zu grau; Geraete als Kategorien. Beschriftung steht immer daneben.
const TONE_COLORS: Record<AnswerTone, string> = {
  good: "#2563eb",
  mid: "#f59e0b",
  bad: "#dc2626",
  none: "#94a3b8",
  cat0: "#2563eb",
  cat1: "#0d9488",
  cat2: "#9333ea",
};

function Stars({ value }: { value: number | null }) {
  if (value === null) return <span className="text-brand-600">keine Angabe</span>;
  return (
    <span aria-label={`${value} von 5 Sternen`} className="tracking-wider">
      <span className="text-amber-500">{"★".repeat(value)}</span>
      <span className="text-brand-200">{"★".repeat(5 - value)}</span>
    </span>
  );
}

function percent(count: number, total: number) {
  return Math.round((count / total) * 100);
}

// Ein Balken aus Anteilen (100 %), darunter die Legende mit Anteil und Anzahl.
function ShareBar({ label, parts, total }: { label: string; parts: { label: string; count: number; color: string }[]; total: number }) {
  const shown = parts.filter((p) => p.count > 0);
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium text-brand-800">{label}</span>
        <span className="text-xs text-brand-600">{total} {total === 1 ? "Antwort" : "Antworten"}</span>
      </div>
      <div role="img" aria-label={`${label}: ${shown.map((p) => `${p.label} ${percent(p.count, total)} %`).join(", ")}`} className="flex h-5 gap-0.5 overflow-hidden rounded">
        {shown.map((p) => (
          <div
            key={p.label}
            title={`${p.label}: ${p.count} von ${total} (${percent(p.count, total)} %)`}
            style={{ width: `${(p.count / total) * 100}%`, backgroundColor: p.color }}
            className="flex items-center justify-center text-[11px] font-semibold text-white"
          >
            {p.count / total >= 0.2 ? `${percent(p.count, total)} %` : ""}
          </div>
        ))}
      </div>
      <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-brand-700">
        {shown.map((p) => (
          <span key={p.label} className="inline-flex items-center gap-1">
            <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: p.color }} />
            {p.label} {percent(p.count, total)} % ({p.count})
          </span>
        ))}
      </p>
    </div>
  );
}

// Verteilung der Sterne mit Durchschnitt
function RatingSummary({ label, values }: { label: string; values: (number | null)[] }) {
  const given = values.filter((v): v is number => v !== null);
  const avg = averageRating(given);
  return (
    <div className="space-y-1.5 border border-brand-200 bg-white p-3">
      <p className="flex items-baseline justify-between gap-3">
        <span className="font-medium text-brand-800">{label}</span>
        <span className="text-lg font-semibold text-brand-900">
          <span className="text-amber-500">★</span> {formatRating(avg)}
        </span>
      </p>
      {[5, 4, 3, 2, 1].map((n) => {
        const count = given.filter((v) => v === n).length;
        return (
          <div key={n} className="flex items-center gap-2 text-xs text-brand-700" title={`${n} Sterne: ${count}`}>
            <span className="w-6 shrink-0 text-right">{n} ★</span>
            <div className="h-2 flex-1 rounded bg-brand-100">
              {count > 0 && (
                <div className="h-2 rounded bg-amber-500" style={{ width: `${(count / given.length) * 100}%` }} />
              )}
            </div>
            <span className="w-4 shrink-0 text-right">{count}</span>
          </div>
        );
      })}
      <p className="text-xs text-brand-600">
        {given.length} {given.length === 1 ? "Bewertung" : "Bewertungen"}
      </p>
    </div>
  );
}

function QuestionBars({ title, questions, states }: { title: string; questions: readonly FeedbackQuestion[]; states: FeedbackState[] }) {
  const rows = questions
    .map((q) => {
      const parts = q.options.map(([value, label]) => ({
        label,
        count: states.filter((s) => s.answers[q.key] === value).length,
        color: TONE_COLORS[answerTone(q.key, value)],
      }));
      return { q, parts, total: parts.reduce((sum, p) => sum + p.count, 0) };
    })
    .filter((r) => r.total > 0);
  if (rows.length === 0) return null;
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-brand-600">{title}</h3>
      {rows.map(({ q, parts, total }) => (
        <ShareBar key={q.key} label={q.short} parts={parts} total={total} />
      ))}
    </div>
  );
}

type Recording = { id: string; topic: string };

// Anmerkung (Text und/oder Sprachnachricht) zu einem Thema
function Note({ text, recordings, label }: { text?: string; recordings: Recording[]; label?: string }) {
  if (!text && recordings.length === 0) return null;
  return (
    <div className="mt-1 border-l-2 border-amber-400 pl-3">
      {label && <p className="text-xs text-brand-600">{label}</p>}
      {text && <p className="whitespace-pre-line text-brand-900">{text}</p>}
      {recordings.map((r) => (
        <audio key={r.id} controls preload="none" src={`/api/rueckmeldung/aufnahme/${r.id}`} className="mt-1 w-full" />
      ))}
    </div>
  );
}

// Eine Antwort: Sterne und Fragen untereinander, Anmerkungen direkt unter der jeweiligen Frage.
function AnswerSection({
  title,
  rating,
  questions,
  state,
  recordings,
  freeTopic,
  freeLabel,
}: {
  title: string;
  rating: number | null;
  questions: readonly FeedbackQuestion[];
  state: FeedbackState;
  recordings: Recording[];
  freeTopic: string;
  freeLabel: string;
}) {
  return (
    <div className="space-y-1.5">
      <p className="flex items-baseline justify-between gap-3 border-b border-brand-100 pb-1">
        <span className="font-semibold text-azure-800">{title}</span>
        <Stars value={rating} />
      </p>
      <dl className="space-y-1.5">
        {questions
          .filter((q) => state.answers[q.key] || state.comments[q.key] || recordings.some((r) => r.topic === q.key))
          .map((q) => (
            <div key={q.key}>
              <div className="grid grid-cols-[minmax(0,12rem)_1fr] gap-3">
                <dt className="text-brand-600">{q.short}</dt>
                <dd className="flex items-center gap-1.5 text-brand-900">
                  {state.answers[q.key] ? (
                    <>
                      <span
                        aria-hidden
                        className="inline-block h-2.5 w-2.5 rounded-sm"
                        style={{ backgroundColor: TONE_COLORS[answerTone(q.key, state.answers[q.key])] }}
                      />
                      {answerLabel(q.key, state.answers[q.key])}
                    </>
                  ) : (
                    <span className="text-brand-600">keine Auswahl</span>
                  )}
                </dd>
              </div>
              <Note text={state.comments[q.key]} recordings={recordings.filter((r) => r.topic === q.key)} />
            </div>
          ))}
      </dl>
      <Note
        label={freeLabel}
        text={state.comments[freeTopic]}
        recordings={recordings.filter((r) => r.topic === freeTopic)}
      />
    </div>
  );
}

// Feedback der Teilnehmer zu einer Stunde: Zusammenfassung mit Balken (ab zwei Antworten) und
// die einzelnen Antworten. Die Lehrkraft sieht sie ohne Namen (in zufaelliger, aber fester
// Reihenfolge), Admins mit Namen. markSeen: die Lehrkraft des Kurses sieht sich das Feedback an,
// danach gilt es nicht mehr als neu.
export async function SessionFeedbackList({
  sessionId,
  showNames,
  markSeen = false,
}: {
  sessionId: string;
  showNames: boolean;
  markSeen?: boolean;
}) {
  const rows = await prisma.sessionFeedback.findMany({
    where: { sessionId, answeredAt: { not: null } },
    orderBy: { answeredAt: "asc" },
    include: {
      participant: { select: { name: true, muslimName: true } },
      recordings: { orderBy: { createdAt: "asc" }, select: { id: true, topic: true } },
    },
  });
  const requested = await prisma.sessionFeedback.count({ where: { sessionId } });

  if (requested === 0) {
    return (
      <p className="text-sm text-brand-600">
        Etwa 30 Minuten nach dem Ende der Stunde bitten wir die Teilnehmer per E-Mail um Feedback (höchstens einmal pro
        Woche). Die Antworten erscheinen dann hier.
      </p>
    );
  }
  if (markSeen && rows.some((r) => !r.seenAt)) {
    await prisma.sessionFeedback.updateMany({
      where: { id: { in: rows.filter((r) => !r.seenAt).map((r) => r.id) } },
      data: { seenAt: new Date() },
    });
  }

  // Ohne Namen nach dem zufaelligen Ende der ID sortieren, damit die Reihenfolge weder die
  // Einschreibung noch den Zeitpunkt der Antwort verraet.
  const ordered = showNames ? rows : [...rows].sort((a, b) => a.id.slice(-8).localeCompare(b.id.slice(-8)));
  const feedbacks = ordered.map((r) => ({ ...r, state: readFeedbackState(r) }));
  const states = feedbacks.map((f) => f.state);

  return (
    <div className="space-y-5">
      <p className="text-sm text-brand-700">
        {feedbacks.length} von {requested} angefragten Teilnehmern haben geantwortet.
        {!showNames && feedbacks.length > 0 && " Die Antworten werden dir ohne Namen gezeigt."}
      </p>

      {feedbacks.length > 1 && (
        <div className="space-y-5 border border-brand-200 bg-brand-50 p-4">
          <h3 className="font-semibold text-azure-800">Zusammenfassung</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <RatingSummary label="Inhaltlich" values={states.map((s) => s.contentRating)} />
            <RatingSummary label="Technisch" values={states.map((s) => s.techRating)} />
          </div>
          <div className="space-y-6">
            <QuestionBars title="Inhaltlich" questions={CONTENT_QUESTIONS} states={states} />
            <QuestionBars title="Technisch" questions={TECH_QUESTIONS} states={states} />
          </div>
        </div>
      )}

      <ul className="space-y-3">
        {feedbacks.map((f, i) => (
          <li key={f.id} className="space-y-4 border border-gold-400/40 bg-white p-4 text-sm">
            <p className="flex flex-wrap items-baseline gap-2 font-medium">
              {showNames ? nameWithMuslimName(f.participant) : `Antwort ${i + 1}`}
              {!f.seenAt && (
                <span className="bg-azure-800 px-1.5 py-0.5 text-xs font-semibold text-white">neu</span>
              )}
            </p>
            <div className="space-y-5">
              <AnswerSection
                title="Inhaltlich"
                rating={f.state.contentRating}
                questions={CONTENT_QUESTIONS}
                state={f.state}
                recordings={f.recordings}
                freeTopic={FREE_TOPICS.general}
                freeLabel="Nachricht an die Lehrkraft"
              />
              <AnswerSection
                title="Technisch"
                rating={f.state.techRating}
                questions={TECH_QUESTIONS}
                state={f.state}
                recordings={f.recordings}
                freeTopic={FREE_TOPICS.tech}
                freeLabel="Was ist technisch passiert?"
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
