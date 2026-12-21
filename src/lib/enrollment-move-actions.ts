"use server";

import { revalidatePath } from "next/cache";

import { auth } from "@/auth";
import type { ActionResult } from "@/lib/account-actions";
import { capacityOf } from "@/lib/course-capacity";
import { moveBlocker, moveEnrollment, moveInvitation, pendingInvitationsWhere } from "@/lib/enrollment-move";
import { fullName } from "@/lib/names";
import { prisma } from "@/lib/prisma";
import { endCourseSeries, removeUpcomingSessions } from "@/lib/series";
import { removeParticipantFromCourse } from "@/lib/waitlist-actions";

// Umbuchen und Kurs aufloesen (Kursverwaltung). Lehrkraefte nur aus eigenen Kursen, als Ziel aber
// jeder passende Quran-Kurs (auch anderer Lehrkraefte und versteckte Kurse); Admins alle.

function text(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

async function requireSourceCourse(courseId: string) {
  const session = await auth();
  if (!session || (session.user.role !== "TEACHER" && session.user.role !== "ADMIN")) {
    throw new Error("Nicht berechtigt.");
  }
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) throw new Error("Kurs nicht gefunden.");
  if (session.user.role !== "ADMIN" && course.teacherId !== session.user.id) throw new Error("Nicht berechtigt.");
  return { session, course };
}

const NOTE_MAX = 1000;

// --- Einzelnen Teilnehmer umbuchen ----------------------------------------------------------

// Ergebnis fuer die Formulare: bei Erfolg die Seite, auf die es weitergeht (mit Hinweis).
// links: neue Einladungslinks ohne E-Mail-Adresse zum Weitergeben. Sie stehen nie in der URL
// (Hinweis per ?hinweis=), sondern nur im Ergebnis auf der Seite.
export type MoveActionResult = ActionResult & { href?: string; done?: string[]; links?: { name: string; link: string }[] };

export async function moveEnrollmentAction(_prev: MoveActionResult, formData: FormData): Promise<MoveActionResult> {
  const enrollment = await prisma.enrollment.findUnique({
    where: { id: text(formData, "enrollmentId") },
    select: { id: true, courseId: true },
  });
  if (!enrollment) return { ok: false, message: "Diese Einschreibung gibt es nicht mehr." };
  const { session, course } = await requireSourceCourse(enrollment.courseId);

  const targetCourseId = text(formData, "targetCourseId");
  if (!targetCourseId) return { ok: false, message: "Bitte den neuen Kurs wählen." };
  const note = text(formData, "note");
  if (note.length > NOTE_MAX) return { ok: false, message: `Der Hinweis ist zu lang (höchstens ${NOTE_MAX} Zeichen).` };

  const result = await moveEnrollment({ enrollmentId: enrollment.id, targetCourseId, note, actorId: session.user.id });
  if (!result.ok) return { ok: false, message: result.message };
  return { ok: true, message: result.message, href: `/teacher/courses/${course.id}?hinweis=${encodeURIComponent(result.message)}` };
}

// --- Kurs aufloesen ---------------------------------------------------------------------------

// Formular: "ziel_<enrollmentId>" = Kurs-ID, "" (wie "Zielkurs fuer alle") oder "austragen";
// bei "austragen" muss "bestaetigung_<enrollmentId>" den Namen des Teilnehmers enthalten.
// Offene Einladungen (noch nicht angemeldet): "einladung_<invitationId>" = Kurs-ID, "" (wie
// "Zielkurs fuer alle") oder "verfallen" (Link wird ungueltig).
// Erst werden alle Angaben geprueft (Ziel passt, genug freie Plaetze, Bestaetigungen), dann
// nacheinander umgebucht bzw. ausgetragen. Scheitert ein Schritt, bricht das Aufloesen ab; der
// Kurs bleibt bestehen und kann mit den uebrigen Teilnehmern erneut aufgeloest werden. Zum Schluss
// steht der Kurs auf Entwurf, kommende Stunden und Terminserien enden (Verlauf bleibt erhalten).
export async function dissolveCourseAction(_prev: MoveActionResult, formData: FormData): Promise<MoveActionResult> {
  const { session, course } = await requireSourceCourse(text(formData, "courseId"));
  const note = text(formData, "note");
  if (note.length > NOTE_MAX) return { ok: false, message: `Der Hinweis ist zu lang (höchstens ${NOTE_MAX} Zeichen).` };
  const defaultTarget = text(formData, "zielAlle");

  const enrollments = await prisma.enrollment.findMany({
    where: { courseId: course.id },
    include: { participant: { select: { name: true, muslimName: true, relation: true } } },
    orderBy: { createdAt: "asc" },
  });

  type Step = { enrollmentId: string; name: string; target: string | "austragen" };
  const steps: Step[] = [];
  const errors: Record<string, string> = {};
  for (const e of enrollments) {
    const name = fullName(e.participant);
    const choice = text(formData, `ziel_${e.id}`) || defaultTarget;
    if (!choice) {
      errors[`ziel_${e.id}`] = "Bitte einen Zielkurs wählen oder „Austragen“.";
      continue;
    }
    if (choice === "austragen") {
      const typed = text(formData, `bestaetigung_${e.id}`);
      if (typed.toLocaleLowerCase("de") !== e.participant.name.trim().toLocaleLowerCase("de")) {
        errors[`bestaetigung_${e.id}`] = `Zur Bestätigung bitte „${e.participant.name.trim()}“ eintippen.`;
        continue;
      }
    }
    steps.push({ enrollmentId: e.id, name, target: choice });
  }

  const invitations = await prisma.invitation.findMany({
    where: pendingInvitationsWhere(course.id),
    select: { id: true, name: true, email: true },
    orderBy: { createdAt: "asc" },
  });
  type InvitationStep = { invitationId: string; name: string; target: string | "verfallen" };
  const invitationSteps: InvitationStep[] = [];
  for (const inv of invitations) {
    const choice = text(formData, `einladung_${inv.id}`) || defaultTarget;
    if (!choice) {
      errors[`einladung_${inv.id}`] = "Bitte einen Zielkurs wählen oder „Nicht übernehmen“.";
      continue;
    }
    invitationSteps.push({ invitationId: inv.id, name: inv.name || inv.email || "Einladung", target: choice });
  }

  // Zielkurse pruefen: passend, Teilnehmer noch nicht dort, genug Plaetze fuer alle zusammen.
  const targetIds = [
    ...new Set([...steps.map((s) => s.target), ...invitationSteps.map((s) => s.target)].filter((t) => t !== "austragen" && t !== "verfallen")),
  ];
  const targets = await prisma.course.findMany({
    where: { id: { in: targetIds } },
    include: {
      _count: { select: { enrollments: true } },
      enrollments: { select: { participantId: true } },
    },
  });
  for (const step of steps) {
    if (step.target === "austragen") continue;
    const target = targets.find((t) => t.id === step.target);
    const source = enrollments.find((e) => e.id === step.enrollmentId)!;
    const participantId = source.participantId;
    const blocker = target ? moveBlocker(course, target, source.participant.relation) : "Kurs nicht gefunden";
    if (blocker) errors[`ziel_${step.enrollmentId}`] = `Passt nicht als Ziel: ${blocker}.`;
    else if (target!.enrollments.some((e) => e.participantId === participantId)) {
      errors[`ziel_${step.enrollmentId}`] = `${step.name} ist dort schon eingeschrieben.`;
    }
  }
  for (const target of targets) {
    const wanted = steps.filter((s) => s.target === target.id);
    const capacity = capacityOf(target.maxParticipants, target._count.enrollments);
    if (capacity.free != null && wanted.length > capacity.free) {
      for (const s of wanted) {
        errors[`ziel_${s.enrollmentId}`] ??= `Im Kurs „${target.title}“ sind nur noch ${capacity.free} Plätze frei (gewählt: ${wanted.length}).`;
      }
    }
  }
  for (const step of invitationSteps) {
    if (step.target === "verfallen") continue;
    const target = targets.find((t) => t.id === step.target);
    const blocker = target ? moveBlocker(course, target) : "Kurs nicht gefunden";
    if (blocker) errors[`einladung_${step.invitationId}`] = `Passt nicht als Ziel: ${blocker}.`;
  }
  if (Object.keys(errors).length > 0) {
    return { ok: false, message: "Bitte prüfe die markierten Angaben. Es wurde nichts geändert.", errors };
  }

  // Ausfuehren
  const done: string[] = [];
  for (const step of steps) {
    if (step.target === "austragen") {
      const result = await removeParticipantFromCourse(step.enrollmentId);
      if (!result.ok) return stopped(course.id, done, `${step.name}: ${result.message ?? "Austragen fehlgeschlagen."}`);
      done.push(`${step.name} ausgetragen`);
    } else {
      const result = await moveEnrollment({
        enrollmentId: step.enrollmentId,
        targetCourseId: step.target,
        note,
        actorId: session.user.id,
      });
      if (!result.ok) return stopped(course.id, done, result.message);
      done.push(result.message);
    }
  }

  // Offene Einladungen: in den Zielkurs uebernehmen (neuer Link per Mail) oder verfallen lassen.
  const linksWithoutMail: { name: string; link: string }[] = [];
  let invitationsMoved = 0;
  for (const step of invitationSteps) {
    if (step.target === "verfallen") {
      await prisma.invitation.update({ where: { id: step.invitationId }, data: { expiresAt: new Date() } });
      done.push(`Einladung „${step.name}“ verfallen`);
      continue;
    }
    const result = await moveInvitation({ invitationId: step.invitationId, targetCourseId: step.target, note });
    if (!result.ok) return stopped(course.id, done, result.message);
    invitationsMoved++;
    if (result.link) linksWithoutMail.push({ name: step.name, link: result.link });
    done.push(result.link ? `Einladung „${step.name}“ übernommen` : result.message);
  }

  // Kurs beenden: Entwurf, Terminserien und kommende Einzelstunden entfernen.
  const removed = (await endCourseSeries(course.id)) + (await removeUpcomingSessions(course.id));
  await prisma.course.update({ where: { id: course.id }, data: { isPublished: false } });
  revalidatePath(`/teacher/courses/${course.id}`, "layout");
  revalidatePath("/teacher/kurse");
  revalidatePath(`/courses/${course.slug}`);
  revalidatePath("/");
  revalidatePath("/quran");

  const summary = [
    `Der Kurs ist aufgelöst und steht auf Entwurf.`,
    steps.length > 0 ? `${steps.length} Teilnehmer umgebucht bzw. ausgetragen, alle wurden per E-Mail informiert.` : "",
    invitationsMoved > 0 ? `${invitationsMoved} offene Einladungen in den neuen Kurs übernommen (mit neuem Link).` : "",
    linksWithoutMail.length > 0 ? `${linksWithoutMail.length} davon ohne E-Mail-Adresse: Den neuen Link bitte selbst weitergeben.` : "",
    removed > 0 ? `${removed} kommende Stunden entfernt.` : "",
    "Der Kurs bleibt mit seinem Verlauf erhalten und kann unten gelöscht werden.",
  ]
    .filter(Boolean)
    .join(" ");
  // Mit Links zum Weitergeben bleibt das Ergebnis auf der Seite stehen.
  if (linksWithoutMail.length > 0) return { ok: true, message: summary, links: linksWithoutMail };
  return { ok: true, message: summary, href: `/teacher/courses/${course.id}/einstellungen?hinweis=${encodeURIComponent(summary)}` };
}

function stopped(courseId: string, done: string[], message: string): MoveActionResult {
  revalidatePath(`/teacher/courses/${courseId}`, "layout");
  return {
    ok: false,
    message: `Abgebrochen: ${message} Der Kurs ist nicht aufgelöst.${
      done.length > 0 ? ` Bereits erledigt: ${done.join("; ")}.` : ""
    }`,
    done,
  };
}
