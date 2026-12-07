import { nameWithMuslimName } from "@/lib/course-manage";
import { prisma } from "@/lib/prisma";
import {
  CONTENT_QUESTIONS,
  FREE_TOPICS,
  TECH_QUESTIONS,
  TOPIC_LABELS,
  answerLabel,
  averageRating,
  formatRating,
  readFeedbackState,
  type FeedbackQuestion,
} from "@/lib/session-feedback";

function Stars({ value }: { value: number | null }) {
  if (value === null) return <span className="text-brand-600">–</span>;
  return (
    <span aria-label={`${value} von 5 Sternen`}>
      <span className="text-amber-500">{"★".repeat(value)}</span>
      <span className="text-brand-200">{"★".repeat(5 - value)}</span>
    </span>
  );
}

// Wie oft wurde welche Antwort gegeben? z. B. "passend 3 · zu schnell 1"
function AnswerSummary({ questions, answers }: { questions: readonly FeedbackQuestion[]; answers: Record<string, string>[] }) {
  const rows = questions
    .map((q) => {
      const counts = q.options
        .map(([value, label]) => ({ label, count: answers.filter((a) => a[q.key] === value).length }))
        .filter((c) => c.count > 0);
      return { q, counts };
    })
    .filter((r) => r.counts.length > 0);
  if (rows.length === 0) return null;
  return (
    <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
      {rows.map(({ q, counts }) => (
        <div key={q.key} className="contents">
          <dt className="text-brand-700">{q.short}</dt>
          <dd>{counts.map((c) => `${c.label} ${c.count}`).join(" · ")}</dd>
        </div>
      ))}
    </dl>
  );
}

// Feedback der Teilnehmer zu einer Stunde. Die Lehrkraft sieht es ohne Namen (in zufaelliger,
// aber fester Reihenfolge), Admins mit Namen.
export async function SessionFeedbackList({ sessionId, showNames }: { sessionId: string; showNames: boolean }) {
  const rows = await prisma.sessionFeedback.findMany({
    where: { sessionId, answeredAt: { not: null } },
    orderBy: { answeredAt: "asc" },
    include: {
      participant: { select: { name: true, muslimName: true } },
      recordings: { orderBy: { createdAt: "asc" }, select: { id: true, topic: true, durationSec: true } },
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

  // Ohne Namen nach dem zufaelligen Ende der ID sortieren, damit die Reihenfolge weder die
  // Einschreibung noch den Zeitpunkt der Antwort verraet.
  const ordered = showNames ? rows : [...rows].sort((a, b) => a.id.slice(-8).localeCompare(b.id.slice(-8)));
  const feedbacks = ordered.map((r) => ({ ...r, state: readFeedbackState(r) }));
  const contentAvg = averageRating(feedbacks.map((f) => f.state.contentRating));
  const techAvg = averageRating(feedbacks.map((f) => f.state.techRating));

  return (
    <div className="space-y-4">
      <p className="text-sm text-brand-700">
        {feedbacks.length} von {requested} angefragten Teilnehmern haben geantwortet.
        {feedbacks.length > 0 && (
          <>
            {" "}
            Inhalt <span className="text-amber-500">★</span> {formatRating(contentAvg)} · Technik{" "}
            <span className="text-amber-500">★</span> {formatRating(techAvg)}
          </>
        )}
      </p>
      {!showNames && feedbacks.length > 0 && (
        <p className="text-xs text-brand-600">Die Antworten werden dir ohne Namen gezeigt.</p>
      )}

      {feedbacks.length > 1 && (
        <div className="space-y-3 border border-brand-200 bg-brand-50 p-4">
          <AnswerSummary questions={CONTENT_QUESTIONS} answers={feedbacks.map((f) => f.state.answers)} />
          <AnswerSummary questions={TECH_QUESTIONS} answers={feedbacks.map((f) => f.state.answers)} />
        </div>
      )}

      <ul className="space-y-3">
        {feedbacks.map((f, i) => {
          const answered = [...CONTENT_QUESTIONS, ...TECH_QUESTIONS].filter((q) => f.state.answers[q.key]);
          const commentTopics = Object.keys(TOPIC_LABELS).filter(
            (t) => f.state.comments[t] || f.recordings.some((r) => r.topic === t),
          );
          return (
            <li key={f.id} className="space-y-2 border border-gold-400/40 bg-white p-4 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-medium">{showNames ? nameWithMuslimName(f.participant) : `Antwort ${i + 1}`}</p>
                <p>
                  Inhalt <Stars value={f.state.contentRating} /> · Technik <Stars value={f.state.techRating} />
                </p>
              </div>
              {answered.length > 0 && (
                <p className="text-brand-700">
                  {answered.map((q) => `${q.short}: ${answerLabel(q.key, f.state.answers[q.key])}`).join(" · ")}
                </p>
              )}
              {commentTopics.map((topic) => (
                <div key={topic} className="border-l-2 border-gold-400 pl-3">
                  <p className="text-xs text-brand-600">
                    {topic === FREE_TOPICS.general || topic === FREE_TOPICS.tech
                      ? TOPIC_LABELS[topic]
                      : `Anmerkung zu: ${TOPIC_LABELS[topic]}`}
                  </p>
                  {f.state.comments[topic] && <p className="whitespace-pre-line">{f.state.comments[topic]}</p>}
                  {f.recordings
                    .filter((r) => r.topic === topic)
                    .map((r) => (
                      <audio
                        key={r.id}
                        controls
                        preload="none"
                        src={`/api/rueckmeldung/aufnahme/${r.id}`}
                        className="mt-1 w-full"
                      />
                    ))}
                </div>
              ))}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
