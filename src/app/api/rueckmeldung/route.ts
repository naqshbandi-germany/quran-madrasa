import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { findFeedbackByToken, hasAnyAnswer, sanitizeFeedback } from "@/lib/session-feedback";

// Speichert den aktuellen Stand des Feedbacks zu einer Stunde (ohne Konto, ueber den
// persoenlichen Link). Das Formular schickt nach jeder Aenderung den ganzen Stand, so bleibt
// alles erhalten, auch wenn jemand mittendrin aufhoert.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { token?: unknown; state?: unknown } | null;
  if (!body || typeof body.token !== "string") {
    return NextResponse.json({ error: "Ungültige Anfrage." }, { status: 400 });
  }
  const feedback = await findFeedbackByToken(body.token);
  if (!feedback) return NextResponse.json({ error: "Dieser Link ist nicht (mehr) gültig." }, { status: 404 });

  const state = sanitizeFeedback(body.state);
  await prisma.sessionFeedback.update({
    where: { id: feedback.id },
    data: {
      contentRating: state.contentRating,
      techRating: state.techRating,
      answers: state.answers,
      comments: state.comments,
      ...(feedback.answeredAt || !hasAnyAnswer(state) ? {} : { answeredAt: new Date() }),
    },
  });
  return NextResponse.json({ ok: true });
}
