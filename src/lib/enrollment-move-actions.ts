"use server";

import { revalidatePath } from "next/cache";

import { auth } from "@/auth";
import type { ActionResult } from "@/lib/account-actions";
import { capacityOf } from "@/lib/course-capacity";
import { inviteBlocker, moveBlocker, moveEnrollment, moveInvitation, pendingInvitationsWhere, pendingTrialGuests } from "@/lib/enrollment-move";
import { createStudentInvitation } from "@/lib/invitations";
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
//
// In Schritten: Personen anhaken, Zielkurs waehlen, "Uebernehmen" (beliebig oft, z. B. erst drei
// nach Level 3, dann der Rest nach Level 2). Zum Schluss "Kurs aufloesen": Wer dann noch
// eingeschrieben ist, wird nach Eintippen seines Namens ausgetragen (Abo gekuendigt bzw.
// verkleinert); uebrige offene Einladungen verfallen, Probestunden-Gaeste bleiben beim alten Kurs.

type Link = { name: string; link: string };

// Formular "Uebernehmen": "ziel" = Kurs-ID, angehakt "teilnehmer" (Einschreibungen), "einladung"
// (offene Einladungen) und "gast" (Probestunden-Gaeste ohne Einladung). Erst wird alles geprueft,
// dann nacheinander ausgefuehrt; scheitert ein Schritt, bricht es dort ab (Erledigtes bleibt).
export async function transferFromCourseAction(_prev: MoveActionResult, formData: FormData): Promise<MoveActionResult> {
  const { session, course } = await requireSourceCourse(text(formData, "courseId"));
  const note = text(formData, "note");
  if (note.length > NOTE_MAX) return { ok: false, message: `Der Hinweis ist zu lang (höchstens ${NOTE_MAX} Zeichen).` };
  const ids = (key: string) => formData.getAll(key).filter((v): v is string => typeof v === "string" && v !== "");
  const enrollmentIds = ids("teilnehmer");
  const invitationIds = ids("einladung");
  const guestIds = ids("gast");
  if (enrollmentIds.length + invitationIds.length + guestIds.length === 0) {
    return { ok: false, message: "Bitte mindestens eine Person anhaken." };
  }
  const targetId = text(formData, "ziel");
  if (!targetId) return { ok: false, message: "Bitte den Zielkurs wählen." };
  const target = await prisma.course.findUnique({
    where: { id: targetId },
    include: { _count: { select: { enrollments: true } } },
  });
  if (!target) return { ok: false, message: "Den Zielkurs gibt es nicht mehr." };

  const [enrollments, invitations, allGuests] = await Promise.all([
    prisma.enrollment.findMany({
      where: { id: { in: enrollmentIds }, courseId: course.id },
      include: { participant: { select: { name: true, muslimName: true, relation: true, enrollments: { select: { courseId: true } } } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.invitation.findMany({
      where: { id: { in: invitationIds }, ...pendingInvitationsWhere(course.id) },
      select: { id: true, name: true, email: true, fundGrant: { select: { redeemedAt: true } } },
      orderBy: { createdAt: "asc" },
    }),
    pendingTrialGuests(course.id),
  ]);
  const guests = allGuests.filter((g) => guestIds.includes(g.id));

  const problems: string[] = [];
  for (const e of enrollments) {
    const name = fullName(e.participant);
    const blocker = moveBlocker(course, target, e.participant.relation);
    if (blocker) problems.push(`${name}: ${blocker}.`);
    else if (e.participant.enrollments.some((x) => x.courseId === target.id)) problems.push(`${name} ist dort schon eingeschrieben.`);
  }
  const capacity = capacityOf(target.maxParticipants, target._count.enrollments);
  if (capacity.free != null && enrollments.length > capacity.free) {
    problems.push(`Im Kurs „${target.title}“ sind nur noch ${capacity.free} Plätze frei (angehakt: ${enrollments.length} Teilnehmer).`);
  }
  for (const inv of invitations) {
    const withGrant = Boolean(inv.fundGrant && !inv.fundGrant.redeemedAt);
    const blocker = withGrant ? moveBlocker(course, target) : inviteBlocker(course, target);
    if (blocker) problems.push(`Einladung ${inv.name || inv.email || "ohne Namen"}: ${blocker}${withGrant ? " (Förderplatz: nur bei gleichem Preis)" : ""}.`);
  }
  for (const g of guests) {
    const blocker = inviteBlocker(course, target);
    if (blocker) problems.push(`${g.name}: ${blocker}.`);
  }
  if (problems.length > 0) {
    return { ok: false, message: `„${target.title}“ passt nicht für alle Angehakten, es wurde nichts geändert. ${[...new Set(problems)].join(" ")}` };
  }

  const done: string[] = [];
  const links: Link[] = [];
  const stop = (message: string): MoveActionResult => {
    revalidatePath(`/teacher/courses/${course.id}`, "layout");
    return { ok: false, message: `Abgebrochen: ${message}${done.length > 0 ? ` Bereits erledigt: ${done.join("; ")}.` : ""}`, done, links };
  };
  for (const e of enrollments) {
    const result = await moveEnrollment({ enrollmentId: e.id, targetCourseId: target.id, note, actorId: session.user.id });
    if (!result.ok) return stop(result.message);
    done.push(fullName(e.participant));
  }
  for (const inv of invitations) {
    const name = inv.name || inv.email || "Einladung ohne Namen";
    const result = await moveInvitation({ invitationId: inv.id, targetCourseId: target.id, note });
    if (!result.ok) return stop(result.message);
    if (result.link) links.push({ name, link: result.link });
    done.push(name);
  }
  for (const g of guests) {
    try {
      const result = await createStudentInvitation({
        courseId: target.id,
        invitedById: session.user.id,
        name: g.name,
        email: g.email.trim() || null,
        freeEnrollment: false,
        delivery: g.email.trim() ? "mail" : "link",
        trialGuestId: g.id,
      });
      if (!g.email.trim()) links.push({ name: g.name, link: result.link });
      done.push(g.name);
    } catch (err) {
      console.error("Kurs auflösen: Einladung für Probestunden-Gast fehlgeschlagen", err);
      return stop(`${g.name}: Die Einladung zum neuen Kurs hat nicht geklappt.`);
    }
  }
  revalidatePath(`/teacher/courses/${course.id}`, "layout");
  revalidatePath(`/teacher/courses/${target.id}`, "layout");

  const message = [
    `In „${target.title}“ übernommen: ${done.join(", ")}.`,
    enrollments.length > 0 ? "Teilnehmer sind umgebucht." : "",
    invitations.length + guests.length > 0 ? "Eingeladene und Probestunden-Gäste haben eine Einladung mit neuem Link bekommen." : "",
    links.length > 0
      ? "Alle mit E-Mail-Adresse wurden per E-Mail informiert; den übrigen bitte den Link selbst weitergeben (unten)."
      : "Alle wurden per E-Mail informiert.",
  ]
    .filter(Boolean)
    .join(" ");
  return { ok: true, message, links };
}

// Formular "Kurs aufloesen" (Schluss): noch eingeschriebene Teilnehmer werden ausgetragen, dafuer
// muss je "bestaetigung_<enrollmentId>" den Namen enthalten. Offene Einladungen verfallen.
export async function finishDissolveAction(_prev: MoveActionResult, formData: FormData): Promise<MoveActionResult> {
  const { course } = await requireSourceCourse(text(formData, "courseId"));
  const enrollments = await prisma.enrollment.findMany({
    where: { courseId: course.id },
    include: { participant: { select: { name: true, muslimName: true } } },
    orderBy: { createdAt: "asc" },
  });
  const errors: Record<string, string> = {};
  for (const e of enrollments) {
    const typed = text(formData, `bestaetigung_${e.id}`);
    if (typed.toLocaleLowerCase("de") !== e.participant.name.trim().toLocaleLowerCase("de")) {
      errors[`bestaetigung_${e.id}`] = `Zur Bestätigung bitte „${e.participant.name.trim()}“ eintippen.`;
    }
  }
  if (Object.keys(errors).length > 0) {
    return { ok: false, message: "Bitte die Namen der Teilnehmer eintippen, die ausgetragen werden. Es wurde nichts geändert.", errors };
  }

  const done: string[] = [];
  for (const e of enrollments) {
    const result = await removeParticipantFromCourse(e.id);
    if (!result.ok) {
      revalidatePath(`/teacher/courses/${course.id}`, "layout");
      return {
        ok: false,
        message: `Abgebrochen: ${fullName(e.participant)}: ${result.message ?? "Austragen fehlgeschlagen."} Der Kurs ist nicht aufgelöst.${
          done.length > 0 ? ` Bereits ausgetragen: ${done.join(", ")}.` : ""
        }`,
      };
    }
    done.push(fullName(e.participant));
  }
  const expired = await prisma.invitation.updateMany({ where: pendingInvitationsWhere(course.id), data: { expiresAt: new Date() } });

  const removed = (await endCourseSeries(course.id)) + (await removeUpcomingSessions(course.id));
  await prisma.course.update({ where: { id: course.id }, data: { isPublished: false } });
  revalidatePath(`/teacher/courses/${course.id}`, "layout");
  revalidatePath("/teacher/kurse");
  revalidatePath(`/courses/${course.slug}`);
  revalidatePath("/");
  revalidatePath("/quran");

  const summary = [
    "Der Kurs ist aufgelöst und steht auf Entwurf.",
    done.length > 0 ? `Ausgetragen (Abo gekündigt bzw. verkleinert, per E-Mail informiert): ${done.join(", ")}.` : "",
    expired.count > 0 ? `${expired.count} offene Einladungen sind verfallen.` : "",
    removed > 0 ? `${removed} kommende Stunden entfernt.` : "",
    "Der Kurs bleibt mit seinem Verlauf erhalten und kann unten gelöscht werden.",
  ]
    .filter(Boolean)
    .join(" ");
  return { ok: true, message: summary, href: `/teacher/courses/${course.id}/einstellungen?hinweis=${encodeURIComponent(summary)}` };
}
