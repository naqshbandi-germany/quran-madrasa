"use server";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { markFeedbackSeen } from "@/lib/session-feedback";

// Die Lehrkraft des Kurses hat das Feedback einer Stunde angesehen: danach gilt es nicht mehr als neu.
// Wird erst im Browser nach dem Anzeigen aufgerufen, damit Vorabladen der Seite nichts markiert.
export async function markFeedbackSeenAction(sessionId: string) {
  const session = await auth();
  if (!session?.user) return;
  const classSession = await prisma.classSession.findUnique({
    where: { id: sessionId },
    select: { course: { select: { teacherId: true } } },
  });
  if (classSession?.course.teacherId !== session.user.id) return;
  await markFeedbackSeen(sessionId);
}
