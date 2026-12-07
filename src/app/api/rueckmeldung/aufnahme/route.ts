import { NextResponse } from "next/server";

import { formatBytes } from "@/lib/media";
import { prisma } from "@/lib/prisma";
import {
  READING_SAMPLE_MAX_BYTES,
  READING_SAMPLE_MAX_SECONDS,
  normalizeAudioType,
  storeSampleAudio,
} from "@/lib/reading-samples";
import { FEEDBACK_TOPICS, MAX_RECORDINGS_PER_FEEDBACK, findFeedbackByToken } from "@/lib/session-feedback";

function field(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

// Nimmt eine Sprachnachricht zum Feedback entgegen (ohne Konto, ueber den persoenlichen Link),
// zu einer Detailfrage oder allgemein. Hoechstens 3 pro Feedback.
export async function POST(request: Request) {
  const formData = await request.formData().catch(() => null);
  if (!formData) return NextResponse.json({ error: "Ungültige Anfrage." }, { status: 400 });

  const feedback = await findFeedbackByToken(field(formData, "token"));
  if (!feedback) return NextResponse.json({ error: "Dieser Link ist nicht (mehr) gültig." }, { status: 404 });
  if (formData.get("consent") !== "on") {
    return NextResponse.json({ error: "Bitte bestätige den Hinweis zum Datenschutz." }, { status: 400 });
  }
  const topic = field(formData, "topic");
  if (!FEEDBACK_TOPICS.has(topic)) return NextResponse.json({ error: "Ungültige Anfrage." }, { status: 400 });
  if (feedback.recordings.length >= MAX_RECORDINGS_PER_FEEDBACK) {
    return NextResponse.json(
      { error: `Du hast schon ${MAX_RECORDINGS_PER_FEEDBACK} Sprachnachrichten geschickt. Lösche eine, wenn du eine neue senden möchtest.` },
      { status: 400 },
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Es wurde keine Aufnahme übermittelt." }, { status: 400 });
  }
  if (file.size > READING_SAMPLE_MAX_BYTES) {
    return NextResponse.json(
      { error: `Die Aufnahme ist zu groß (${formatBytes(file.size)}). Erlaubt sind höchstens ${formatBytes(READING_SAMPLE_MAX_BYTES)}.` },
      { status: 400 },
    );
  }
  const mimeType = normalizeAudioType(file.type);
  if (!mimeType) {
    return NextResponse.json({ error: "Bitte nur Audiodateien hochladen (z. B. m4a, mp3, webm)." }, { status: 400 });
  }
  const rawDuration = Number(field(formData, "durationSec"));
  const durationSec =
    Number.isFinite(rawDuration) && rawDuration > 0 ? Math.min(Math.round(rawDuration), 24 * 3600) : null;
  if (durationSec && durationSec > READING_SAMPLE_MAX_SECONDS + 5) {
    return NextResponse.json(
      { error: `Die Aufnahme ist zu lang. Erlaubt sind höchstens ${READING_SAMPLE_MAX_SECONDS / 60} Minuten.` },
      { status: 400 },
    );
  }

  try {
    const stored = await storeSampleAudio({
      ownerId: `feedback-${feedback.id}`,
      mimeType,
      bytes: Buffer.from(await file.arrayBuffer()),
    });
    await prisma.sessionFeedbackRecording.create({
      data: { feedbackId: feedback.id, topic, mimeType, sizeBytes: file.size, durationSec, consentAt: new Date(), ...stored },
    });
    if (!feedback.answeredAt) {
      await prisma.sessionFeedback.update({ where: { id: feedback.id }, data: { answeredAt: new Date() } });
    }
  } catch (err) {
    console.error("Sprachnachricht zum Feedback konnte nicht gespeichert werden:", err);
    return NextResponse.json({ error: "Die Aufnahme konnte nicht gespeichert werden." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
