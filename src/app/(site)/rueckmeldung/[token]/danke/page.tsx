import type { Metadata } from "next";
import Link from "next/link";

import { callName } from "@/lib/names";
import { findFeedbackByToken } from "@/lib/session-feedback";

// Danke-Seite nach „Fertig“ im Feedback zur Stunde. Persoenlicher Link: nicht zwischenspeichern
// und nicht indexieren.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Danke für dein Feedback", robots: { index: false, follow: false } };

export default async function SessionFeedbackThanksPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const feedback = await findFeedbackByToken(token);

  return (
    <div className="mx-auto max-w-md space-y-4 py-6 text-center">
      <p className="text-xs uppercase tracking-[0.18em] text-azure-700">Feedback zur Stunde</p>
      <h1 className="text-3xl font-semibold text-azure-800">
        Jazakallahu khayran{feedback ? `, ${callName(feedback.participant)}` : ""}!
      </h1>
      <p className="text-brand-900/80">
        Danke für dein Feedback. Es ist gespeichert
        {feedback ? <> und hilft {callName(feedback.session.course.teacher)}, den Unterricht weiter zu verbessern</> : null}.
        Du kannst die Seite jetzt schließen.
      </p>
      <div className="flex flex-wrap justify-center gap-4 pt-2 text-sm">
        {feedback && (
          <Link href={`/rueckmeldung/${encodeURIComponent(token)}`} className="font-medium text-azure-800 underline">
            Antworten ändern
          </Link>
        )}
        <Link href="/" className="font-medium text-azure-800 underline">
          Zur Startseite
        </Link>
      </div>
    </div>
  );
}
