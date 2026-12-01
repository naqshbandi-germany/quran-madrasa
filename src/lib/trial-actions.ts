"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { emailOptionsFromForm } from "@/lib/email-override";
import { prisma } from "@/lib/prisma";
import { deleteSampleAudio } from "@/lib/reading-samples";
import { parseZonedDateTime } from "@/lib/schedule-time";
import { cancelTrialLesson, createTrialLesson, moveTrialLesson, TRIAL_DURATIONS } from "@/lib/trial-lessons";
import { resolveViewTimeZone } from "@/lib/view-time-zone";

export type CancelTrialState = { ok: boolean; message: string } | null;

// Probestunde absagen (Lehrkraft des Kurses oder Admin); die Gaeste bekommen eine Absage (Text
// aus der eigenen Vorlage bzw. in der Vorschau angepasst).
export async function cancelTrial(_prev: CancelTrialState, formData: FormData): Promise<CancelTrialState> {
  const session = await auth();
  if (!session || (session.user.role !== "TEACHER" && session.user.role !== "ADMIN")) {
    throw new Error("Nicht berechtigt.");
  }
  const id = String(formData.get("trialId") ?? "");
  const trial = await prisma.trialLesson.findUnique({ where: { id }, select: { course: { select: { teacherId: true } } } });
  if (!trial) return { ok: false, message: "Diese Probestunde gibt es nicht mehr." };
  if (session.user.role !== "ADMIN" && trial.course.teacherId !== session.user.id) throw new Error("Nicht berechtigt.");
  const email = await emailOptionsFromForm(formData, "trial_cancelled", session.user.id);
  if (!email.ok) return { ok: false, message: email.message };
  await cancelTrialLesson(id, email.options);
  revalidatePath("/teacher/termine");
  return { ok: true, message: "Die Probestunde ist abgesagt." };
}

export type CreateTrialState = { errors?: Partial<Record<"courseId" | "startsAt" | "form", string>> };

// Probestunde ohne Gaeste anlegen (Termine > Termin anlegen > Probestunde). Mit "einladen" geht es
// danach direkt zu "Schüler einladen", die neue Probestunde ist dort vorausgewaehlt.
export async function createEmptyTrial(_prev: CreateTrialState, formData: FormData): Promise<CreateTrialState> {
  const session = await auth();
  if (!session || (session.user.role !== "TEACHER" && session.user.role !== "ADMIN")) {
    throw new Error("Nicht berechtigt.");
  }
  const courseId = String(formData.get("courseId") ?? "");
  if (!courseId) return { errors: { courseId: "Bitte einen Kurs wählen." } };
  const course = await prisma.course.findUnique({ where: { id: courseId }, select: { teacherId: true } });
  if (!course) return { errors: { courseId: "Diesen Kurs gibt es nicht." } };
  if (session.user.role !== "ADMIN" && course.teacherId !== session.user.id) throw new Error("Nicht berechtigt.");

  const { timeZone } = await resolveViewTimeZone(session.user.id);
  let startsAt: Date;
  try {
    startsAt = parseZonedDateTime(String(formData.get("startsAt") ?? ""), timeZone);
  } catch {
    return { errors: { startsAt: "Bitte Datum und Uhrzeit angeben." } };
  }
  if (startsAt.getTime() < Date.now() + 15 * 60_000) {
    return { errors: { startsAt: "Die Probestunde muss mindestens 15 Minuten in der Zukunft liegen." } };
  }
  const durationValue = Number(formData.get("durationMin"));
  const durationMin = (TRIAL_DURATIONS as readonly number[]).includes(durationValue) ? durationValue : 30;

  let trialId: string;
  try {
    const { trial } = await createTrialLesson({
      courseId,
      createdById: session.user.id,
      startsAt,
      durationMin,
      guests: [],
      delivery: "link",
    });
    trialId = trial.id;
  } catch (err) {
    return { errors: { form: `Die Probestunde wurde nicht angelegt: ${err instanceof Error ? err.message : String(err)}` } };
  }
  revalidatePath("/teacher/termine");
  if (formData.get("next") === "einladen") redirect(`/teacher/schueler/einladen?probestunde=${trialId}`);
  redirect("/teacher/termine");
}

export type MoveTrialState = { ok: boolean; message: string } | null;

// Probestunde verschieben (Lehrkraft des Kurses oder Admin). Datum und Uhrzeit gelten in der
// angezeigten Zeitzone; die Gaeste bekommen eine Mail mit altem und neuem Termin.
export async function moveTrial(_prev: MoveTrialState, formData: FormData): Promise<MoveTrialState> {
  const session = await auth();
  if (!session || (session.user.role !== "TEACHER" && session.user.role !== "ADMIN")) {
    throw new Error("Nicht berechtigt.");
  }
  const id = String(formData.get("trialId") ?? "");
  const trial = await prisma.trialLesson.findUnique({ where: { id }, select: { course: { select: { teacherId: true } } } });
  if (!trial) return { ok: false, message: "Diese Probestunde gibt es nicht mehr." };
  if (session.user.role !== "ADMIN" && trial.course.teacherId !== session.user.id) throw new Error("Nicht berechtigt.");

  const { timeZone } = await resolveViewTimeZone(session.user.id);
  let startsAt: Date;
  try {
    startsAt = parseZonedDateTime(String(formData.get("startsAt") ?? ""), timeZone);
  } catch {
    return { ok: false, message: "Bitte Datum und Uhrzeit angeben." };
  }
  if (startsAt.getTime() < Date.now() + 15 * 60_000) {
    return { ok: false, message: "Der neue Termin muss mindestens 15 Minuten in der Zukunft liegen." };
  }
  const durationMin = Number(formData.get("durationMin"));
  if (!Number.isInteger(durationMin) || durationMin < 15 || durationMin > 180) {
    return { ok: false, message: "Bitte eine Dauer zwischen 15 und 180 Minuten wählen." };
  }

  const result = await moveTrialLesson(id, startsAt, durationMin);
  if (!result.ok) return { ok: false, message: result.message };
  revalidatePath("/teacher/termine");
  const mails = result.sent > 0 ? ` ${result.sent} ${result.sent === 1 ? "Gast wurde" : "Gäste wurden"} per E-Mail informiert.` : "";
  return { ok: true, message: `Die Probestunde ist verschoben.${mails}${result.warning}` };
}

// Hoerprobe eines Probestunden-Gastes als gehoert markieren bzw. die Markierung entfernen.
export async function toggleTrialSampleListened(formData: FormData) {
  const session = await auth();
  if (!session || (session.user.role !== "TEACHER" && session.user.role !== "ADMIN")) {
    throw new Error("Nicht berechtigt.");
  }
  const id = String(formData.get("sampleId") ?? "");
  const sample = await prisma.trialSample.findUnique({
    where: { id },
    select: {
      listenedAt: true,
      trialGuest: { select: { trialLesson: { select: { course: { select: { teacherId: true } } } } } },
      invitation: { select: { courseId: true, course: { select: { teacherId: true } } } },
    },
  });
  if (!sample) return;
  const teacherId = sample.trialGuest?.trialLesson.course.teacherId ?? sample.invitation?.course.teacherId;
  if (session.user.role !== "ADMIN" && teacherId !== session.user.id) {
    throw new Error("Nicht berechtigt.");
  }
  await prisma.trialSample.update({ where: { id }, data: { listenedAt: sample.listenedAt ? null : new Date() } });
  revalidatePath("/teacher/termine");
  revalidatePath("/teacher/mediathek");
  if (sample.invitation) revalidatePath(`/teacher/courses/${sample.invitation.courseId}/leseproben`);
}

// Einen Gast aus einer Probestunde entfernen (z. B. doppelt eingeladen). Seine Hoerproben
// werden mitgeloescht; der Gast bekommt keine Nachricht.
export async function removeTrialGuest(formData: FormData) {
  const session = await auth();
  if (!session || (session.user.role !== "TEACHER" && session.user.role !== "ADMIN")) {
    throw new Error("Nicht berechtigt.");
  }
  const id = String(formData.get("guestId") ?? "");
  const guest = await prisma.trialGuest.findUnique({
    where: { id },
    select: {
      samples: { select: { blobPathname: true } },
      trialLesson: { select: { course: { select: { teacherId: true } } } },
    },
  });
  if (!guest) return;
  if (session.user.role !== "ADMIN" && guest.trialLesson.course.teacherId !== session.user.id) {
    throw new Error("Nicht berechtigt.");
  }
  for (const sample of guest.samples) await deleteSampleAudio(sample);
  await prisma.trialGuest.delete({ where: { id } });
  revalidatePath("/teacher/termine");
}
