import type { Metadata } from "next";
import Link from "next/link";

import { FeedbackForm } from "./feedback-form";
import { callName } from "@/lib/names";
import { formatReminderDate } from "@/lib/reminder-email";
import {
  CONTENT_QUESTIONS,
  FREE_TOPICS,
  MAX_RECORDINGS_PER_FEEDBACK,
  TECH_QUESTIONS,
  findFeedbackByToken,
  readFeedbackState,
} from "@/lib/session-feedback";

// Persoenlicher Link zum Feedback nach einer Stunde (ohne Konto). Nicht zwischenspeichern und
// nicht indexieren.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Feedback zur Stunde", robots: { index: false, follow: false } };

export default async function SessionFeedbackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const feedback = await findFeedbackByToken(token);

  if (!feedback) {
    return (
      <div className="mx-auto max-w-md space-y-3">
        <h1 className="text-3xl font-semibold text-azure-800">Link nicht mehr gültig</h1>
        <p className="text-brand-900/80">
          Feedback zu einer Stunde ist eine Woche lang möglich. Dieser Link ist abgelaufen, die Stunde wurde abgesagt
          oder der Link ist unvollständig.
        </p>
        <Link href="/" className="font-medium text-azure-800 underline">
          Zur Startseite
        </Link>
      </div>
    );
  }

  const { session } = feedback;
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.18em] text-azure-700">Feedback zur Stunde</p>
        <h1 className="mt-1 text-3xl font-semibold text-azure-800">Salam alaykum {callName(feedback.participant)}!</h1>
        <p className="mt-2 text-brand-900/80">
          Wie war die Stunde <span className="font-medium">{session.title}</span> im Kurs{" "}
          <span className="font-medium">{session.course.title}</span> am {formatReminderDate(session.startsAt)}? Mit deinem
          Feedback hilfst du {callName(session.course.teacher)}, den Unterricht weiter zu verbessern.
        </p>
        <p className="mt-3 text-sm text-brand-700">
          Die zwei Sterne-Bewertungen reichen schon. Jede Antwort wird sofort gespeichert, du kannst also jederzeit
          aufhören. Die Lehrkraft sieht deine Antworten ohne deinen Namen.
        </p>
      </div>

      <FeedbackForm
        token={token}
        initial={readFeedbackState(feedback)}
        recordings={feedback.recordings}
        maxRecordings={MAX_RECORDINGS_PER_FEEDBACK}
        contentQuestions={CONTENT_QUESTIONS}
        techQuestions={TECH_QUESTIONS}
        topics={FREE_TOPICS}
      />
    </div>
  );
}
