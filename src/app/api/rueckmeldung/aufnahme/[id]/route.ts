import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { streamMediaFile } from "@/lib/media-stream";
import { prisma } from "@/lib/prisma";
import { deleteSampleAudio } from "@/lib/reading-samples";
import { findFeedbackByToken } from "@/lib/session-feedback";

async function loadRecording(id: string) {
  return prisma.sessionFeedbackRecording.findUnique({
    where: { id },
    include: { feedback: { select: { id: true, session: { select: { course: { select: { teacherId: true } } } } } } },
  });
}

// Wer darf die Sprachnachricht abrufen? Der Absender ueber seinen Link (?t=...), solange er gilt,
// die Lehrkraft des Kurses und Admins. Loeschen darf nur der Absender (oder ein Admin).
async function viewer(request: Request, recording: NonNullable<Awaited<ReturnType<typeof loadRecording>>>) {
  const token = new URL(request.url).searchParams.get("t");
  if (token) {
    const feedback = await findFeedbackByToken(token);
    if (feedback?.id === recording.feedbackId) return "author" as const;
  }
  const session = await auth();
  if (session?.user.role === "ADMIN") return "admin" as const;
  if (session && session.user.id === recording.feedback.session.course.teacherId) return "teacher" as const;
  return null;
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const recording = await loadRecording(id);
  if (!recording || !(await viewer(request, recording))) {
    return NextResponse.json({ error: "Nicht gefunden." }, { status: 404 });
  }
  return streamMediaFile(
    {
      fileName: `feedback-${recording.createdAt.toISOString().slice(0, 10)}`,
      mimeType: recording.mimeType,
      sizeBytes: recording.sizeBytes,
      data: recording.data,
      blobPathname: recording.blobPathname,
    },
    { inline: true, range: request.headers.get("range") },
  );
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const recording = await loadRecording(id);
  const who = recording ? await viewer(request, recording) : null;
  if (!recording || (who !== "author" && who !== "admin")) {
    return NextResponse.json({ error: "Nicht gefunden." }, { status: 404 });
  }
  await deleteSampleAudio(recording);
  await prisma.sessionFeedbackRecording.delete({ where: { id: recording.id } });
  return NextResponse.json({ ok: true });
}
