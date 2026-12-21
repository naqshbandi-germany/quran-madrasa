import type { AgeGroup, ParticipantRelation, QuranStage } from "@prisma/client";
import { revalidatePath } from "next/cache";

import { randomBytes } from "node:crypto";

import { getAppUrl } from "@/lib/app-url";
import { capacityOf } from "@/lib/course-capacity";
import { groupRecipients } from "@/lib/enrollment-recipients";
import { buildEmail } from "@/lib/email-templates";
import { courseItem } from "@/lib/fund";
import { escapeHtml } from "@/lib/html";
import { fullName } from "@/lib/names";
import { recordEvent } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { deliverEmail, EMAIL_FROM } from "@/lib/resend";
import { invitationPath, STUDENT_INVITE_TTL_DAYS } from "@/lib/invitations";
import { hashResetToken } from "@/lib/password-reset";
import { formatGermanDateTime } from "@/lib/schedule-time";
import { describeSeriesForMail } from "@/lib/series";
import { getStripe } from "@/lib/stripe";
import { PLACES_IN_DB } from "@/lib/subscription-places";
import { retrieveSubscriptionIfPresent } from "@/lib/stripe-subscription";
import { teacherTimeZone } from "@/lib/time-zones";
import { removeEnrolledFromWaitlist } from "@/lib/waitlist-cleanup";

// Umbuchen: Ein Teilnehmer wechselt mit seiner Einschreibung in einen anderen Kurs (z. B. Quran
// Level 1 -> Level 2 oder beim Aufloesen eines Kurses). Vorerst nur zwischen Quran-Kursen mit
// gleicher Zielgruppe und gleichem Preis; das Abo laeuft unveraendert weiter (siehe
// moveEnrollment). Verlauf (Anwesenheit, Hoerproben, Feedback) bleibt beim bisherigen Kurs.

export type MoveCourse = {
  id: string;
  title: string;
  quranStage: QuranStage | null;
  ageGroups: AgeGroup[];
  familyPricing: boolean;
  priceCents: number;
  stripePriceId: string | null;
  isPublished: boolean;
};

// Zielgruppe: Kurse ohne Angabe gelten fuer alle Altersgruppen.
function audienceOverlaps(a: AgeGroup[], b: AgeGroup[]) {
  if (a.length === 0 || b.length === 0) return true;
  return a.some((g) => b.includes(g));
}

// Passt der Kurs zum Alter des Teilnehmers? Kinder (unter 18) nur in Kurse fuer Kinder oder
// Jugendliche, Erwachsene nur in Kurse fuer Jugendliche (14-22) oder Erwachsene.
export function fitsParticipant(ageGroups: AgeGroup[], relation: ParticipantRelation) {
  if (ageGroups.length === 0) return true;
  return relation === "CHILD"
    ? ageGroups.includes("KIDS") || ageGroups.includes("TEENS")
    : ageGroups.includes("TEENS") || ageGroups.includes("ADULTS");
}

// Warum ein Kurs als Ziel nicht in Frage kommt (null = passt). Platz und bestehende Einschreibung
// prueft moveTargets bzw. moveEnrollment.
export function moveBlocker(source: MoveCourse, target: MoveCourse, relation?: ParticipantRelation): string | null {
  if (source.id === target.id) return "derselbe Kurs";
  if (!source.quranStage || !target.quranStage) return "Umbuchen geht bisher nur zwischen Quran-Kursen";
  if (!target.isPublished) return "nicht veröffentlicht";
  if (!audienceOverlaps(source.ageGroups, target.ageGroups)) return "andere Zielgruppe";
  if (relation && !fitsParticipant(target.ageGroups, relation)) return "Zielgruppe passt nicht zum Alter";
  if (source.familyPricing !== target.familyPricing) return "anderes Preismodell (Familienpreis)";
  if (source.familyPricing) {
    // Familienpreis: alle Kurse teilen einen gestaffelten Stripe-Preis.
    if (source.stripePriceId !== target.stripePriceId) return "anderer Stripe-Preis";
  } else if (source.priceCents !== target.priceCents) {
    return "anderer Preis";
  }
  return null;
}

// Fuer offene Einladungen und Probestunden-Gaeste (noch kein Abo): Preis und Preismodell spielen
// keine Rolle, der neue Kurs zeigt beim Anmelden seinen eigenen Preis. Ein Platz aus dem
// Foerdertopf ist dagegen an den Kurspreis gebunden, dafuer gilt moveBlocker.
export function inviteBlocker(source: MoveCourse, target: MoveCourse): string | null {
  if (source.id === target.id) return "derselbe Kurs";
  if (!source.quranStage || !target.quranStage) return "Umbuchen geht bisher nur zwischen Quran-Kursen";
  if (!target.isPublished) return "nicht veröffentlicht";
  if (!audienceOverlaps(source.ageGroups, target.ageGroups)) return "andere Zielgruppe";
  return null;
}

const euro = (cents: number) =>
  new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(cents / 100);

const COURSE_SELECT = {
  id: true,
  title: true,
  slug: true,
  teacherId: true,
  quranStage: true,
  ageGroups: true,
  familyPricing: true,
  priceCents: true,
  stripePriceId: true,
  isPublished: true,
  isHidden: true,
  maxParticipants: true,
} as const;

export type MoveTarget = {
  id: string;
  title: string;
  ageGroups: AgeGroup[];
  teacher: string;
  isHidden: boolean;
  // null = unbegrenzt
  free: number | null;
  times: string[];
};

// invitable: kommt fuer offene Einladungen und Probestunden-Gaeste trotzdem in Frage.
export type ExcludedTarget = { id: string; title: string; teacher: string; reason: string; invitable: boolean };

// Moegliche Zielkurse fuer Teilnehmer eines Kurses: passende Quran-Kurse aller Lehrkraefte mit
// freiem Platz. Dazu die uebrigen Quran-Kurse mit dem Grund, warum sie gerade nicht in Frage
// kommen (zur Erklaerung, wenn die Auswahl leer ist). Ob ein Teilnehmer schon im Zielkurs ist
// oder vom Alter passt, pruefen die Seiten je Teilnehmer.
export async function moveCandidates(
  source: MoveCourse,
): Promise<{ targets: MoveTarget[]; inviteTargets: MoveTarget[]; excluded: ExcludedTarget[] }> {
  if (!source.quranStage) return { targets: [], inviteTargets: [], excluded: [] };
  const candidates = await prisma.course.findMany({
    where: { id: { not: source.id }, quranStage: { not: null } },
    select: {
      ...COURSE_SELECT,
      teacher: { select: { name: true, timeZone: true } },
      series: { select: { title: true, weekdays: true, startTime: true, endTime: true, firstDate: true, lastDate: true } },
      _count: { select: { enrollments: true } },
    },
    orderBy: [{ quranStage: "asc" }, { title: "asc" }],
  });
  const targets: MoveTarget[] = [];
  const inviteTargets: MoveTarget[] = [];
  const excluded: ExcludedTarget[] = [];
  for (const c of candidates) {
    const capacity = capacityOf(c.maxParticipants, c._count.enrollments);
    const target: MoveTarget = {
      id: c.id,
      title: c.title,
      ageGroups: c.ageGroups,
      teacher: c.teacher.name,
      isHidden: c.isHidden,
      free: capacity.free,
      times: activeSeries(c.series).map((s) => describeSeriesForMail(s, teacherTimeZone(c.teacher))),
    };
    const invitable = !inviteBlocker(source, c);
    if (invitable) inviteTargets.push(target);
    let reason = moveBlocker(source, c) ?? (capacity.isFull ? "voll" : null);
    if (reason === "anderer Preis") reason = `anderer Preis (${euro(c.priceCents)} statt ${euro(source.priceCents)})`;
    if (reason) excluded.push({ id: c.id, title: c.title, teacher: c.teacher.name, reason, invitable });
    else targets.push(target);
  }
  return { targets, inviteTargets, excluded };
}

export async function moveTargets(source: MoveCourse) {
  return (await moveCandidates(source)).targets;
}

// --- Probestunden-Gaeste (noch nicht zum Kurs eingeladen) -------------------------------------

// Wie lange nach einer Probestunde ein Gast noch als "noch nicht angemeldet" gilt (wie invitees.ts).
const TRIAL_PENDING_DAYS = 60;

// Gaeste von Probestunden dieses Kurses, die weder eingeschrieben sind noch eine Einladung haben
// (offene Einladungen behandelt das Aufloesen eigens; wer beim Aufloesen schon in einen anderen
// Kurs eingeladen wurde, erscheint nicht mehr). Gleiche Adresse = eine Person.
export async function pendingTrialGuests(courseId: string) {
  const now = new Date();
  const [guests, enrolled] = await Promise.all([
    prisma.trialGuest.findMany({
      where: {
        trialLesson: { courseId, canceledAt: null, startsAt: { gt: new Date(now.getTime() - TRIAL_PENDING_DAYS * 86_400_000) } },
        // Keine angenommene und keine noch gueltige Einladung (abgelaufene zaehlen nicht)
        invitations: { none: { OR: [{ usedAt: { not: null } }, { expiresAt: { gt: now } }] } },
      },
      select: { id: true, name: true, email: true, trialLesson: { select: { startsAt: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.enrollment.findMany({
      where: { courseId },
      select: { participant: { select: { email: true } }, user: { select: { email: true } } },
    }),
  ]);
  const taken = new Set(enrolled.flatMap((e) => [e.user.email, e.participant.email ?? ""]).filter(Boolean).map((m) => m.toLowerCase()));
  const seen = new Set<string>();
  return guests.filter((g) => {
    const email = g.email.trim().toLowerCase();
    if (!email) return true;
    if (taken.has(email) || seen.has(email)) return false;
    seen.add(email);
    return true;
  });
}

type SeriesLike = {
  title: string;
  weekdays: Parameters<typeof describeSeriesForMail>[0]["weekdays"];
  startTime: string;
  endTime: string;
  firstDate: Date | null;
  lastDate: Date | null;
};

// Serien, die noch laufen oder noch beginnen (ohne Ende oder Ende heute/spaeter).
function activeSeries<T extends SeriesLike>(series: T[]) {
  const today = new Date(new Date().toISOString().slice(0, 10));
  return series.filter((s) => s.weekdays.length > 0 && (!s.lastDate || s.lastDate >= today));
}

export type MoveResult = { ok: true; message: string } | { ok: false; message: string };

// Bucht eine Einschreibung in einen anderen Kurs um. Ablauf: erst die Datenbank, dann Stripe
// (sonst koennte ein Webhook dazwischen den Teilnehmer doppelt einschreiben); scheitert Stripe,
// wird die Datenbank zurueckgesetzt. Danach Mail an Teilnehmer bzw. Elternteil und Ereignisse
// fuer die Lehrkraefte. actorId: wer umbucht (dessen eigener Kurs bekommt kein Ereignis; Admins
// sehen im Feed ohnehin alle Kurse).
//
// Abo (Preis ist gleich, siehe moveBlocker):
// - Familien-Abo: Plaetze stehen in der Datenbank, in Stripe aendert sich nichts.
// - Abo nur fuer Teilnehmer, die jetzt alle im neuen Kurs sind: Stripe-Metadaten (courseId,
//   participantIds) und Subscription.courseId auf den neuen Kurs; hat er eine eigene Preis-ID
//   (gleicher Betrag), wechselt die Position ohne anteilige Berechnung auf diese.
// - Abo fuer mehrere Teilnehmer in verschiedenen Kursen (ein Geschwisterkind wechselt): Abo
//   bleibt, wird aber als "Plaetze in der Datenbank" markiert (subscription-places.ts), damit
//   der Webhook niemanden in den alten Kurs zurueckschreibt.
// - Abo aus einem frueheren Stripe-Konto: nur die Datenbank (von dort kommen keine Webhooks).
export async function moveEnrollment(input: {
  enrollmentId: string;
  targetCourseId: string;
  note?: string;
  actorId: string;
}): Promise<MoveResult> {
  const enrollment = await prisma.enrollment.findUnique({
    where: { id: input.enrollmentId },
    include: {
      participant: { select: { id: true, name: true, muslimName: true, email: true, relation: true } },
      user: { select: { name: true, muslimName: true, email: true } },
      subscription: true,
      course: { select: COURSE_SELECT },
    },
  });
  if (!enrollment) return { ok: false, message: "Diese Einschreibung gibt es nicht mehr." };
  const source = enrollment.course;
  const target = await prisma.course.findUnique({
    where: { id: input.targetCourseId },
    select: { ...COURSE_SELECT, teacher: { select: { name: true, email: true, timeZone: true } } },
  });
  if (!target) return { ok: false, message: "Den Zielkurs gibt es nicht mehr." };
  const who = fullName(enrollment.participant);

  const blocker = moveBlocker(source, target, enrollment.participant.relation);
  if (blocker) return { ok: false, message: `„${target.title}“ passt nicht als Ziel: ${blocker}.` };
  const already = await prisma.enrollment.findUnique({
    where: { participantId_courseId: { participantId: enrollment.participantId, courseId: target.id } },
    select: { id: true },
  });
  if (already) return { ok: false, message: `${who} ist schon im Kurs „${target.title}“.` };
  const capacity = capacityOf(target.maxParticipants, await prisma.enrollment.count({ where: { courseId: target.id } }));
  if (capacity.isFull) return { ok: false, message: `Der Kurs „${target.title}“ ist voll.` };

  // 1. Datenbank
  await prisma.enrollment.update({
    where: { id: enrollment.id },
    // Neue Kurs-Gruppe: WhatsApp-Markierung gilt nicht mehr.
    data: { courseId: target.id, whatsappAddedAt: null },
  });

  // 2. Stripe
  const sub = enrollment.subscription;
  if (sub && !sub.family) {
    try {
      const remote = await retrieveSubscriptionIfPresent(sub.stripeSubscriptionId);
      if (remote && remote.status !== "canceled") {
        const linked = await prisma.enrollment.findMany({
          where: { subscriptionId: sub.id },
          select: { participantId: true, courseId: true },
          orderBy: { createdAt: "asc" },
        });
        const allInTarget = linked.every((e) => e.courseId === target.id);
        const item = courseItem(remote);
        if (allInTarget) {
          const swapPrice = Boolean(item && target.stripePriceId && item.price.id !== target.stripePriceId);
          await getStripe().subscriptions.update(remote.id, {
            metadata: {
              ...remote.metadata,
              courseId: target.id,
              participantIds: linked.map((e) => e.participantId).join(","),
              // Markierung entfernen: wieder ein gewoehnliches Kurs-Abo.
              places: "",
            },
            ...(swapPrice && item
              ? { items: [{ id: item.id, price: target.stripePriceId!, quantity: item.quantity ?? 1 }] }
              : {}),
            proration_behavior: "none",
          });
          await prisma.subscription.update({ where: { id: sub.id }, data: { courseId: target.id } });
        } else {
          const remaining = (remote.metadata.participantIds ?? "")
            .split(",")
            .map((id) => id.trim())
            .filter((id) => id && id !== enrollment.participantId);
          await getStripe().subscriptions.update(remote.id, {
            metadata: { ...remote.metadata, ...PLACES_IN_DB, participantIds: remaining.join(",") },
            proration_behavior: "none",
          });
        }
      }
    } catch (err) {
      console.error("Umbuchen: Stripe-Fehler", err);
      await prisma.enrollment.update({
        where: { id: enrollment.id },
        data: { courseId: source.id, whatsappAddedAt: enrollment.whatsappAddedAt },
      });
      return {
        ok: false,
        message: `${who}: Das Abo bei Stripe konnte nicht angepasst werden. Es wurde nichts geändert.`,
      };
    }
  }

  await removeEnrolledFromWaitlist(target.id);
  for (const course of [source, target]) {
    revalidatePath(`/teacher/courses/${course.id}`, "layout");
    revalidatePath(`/courses/${course.slug}`);
  }
  revalidatePath("/teacher/kurse");
  revalidatePath("/dashboard");
  revalidatePath("/");
  revalidatePath("/quran");

  // 3. Mail an Teilnehmer bzw. Elternteil (kommt immer, wie Kursaenderungen)
  try {
    const termine = await courseTimesHtml(target.id, teacherTimeZone(target.teacher));
    const hinweis = noteHtml(input.note);
    for (const recipient of groupRecipients([enrollment])) {
      await deliverEmail({
        from: EMAIL_FROM,
        to: recipient.email,
        ...(await buildEmail(
          "enrollment_moved",
          {
            name: recipient.greetingName,
            teilnehmer: recipient.participantNames.join(", "),
            kurs_alt: source.title,
            kurs: target.title,
            lehrer: target.teacher.name,
            termine,
            hinweis,
            abo: sub ? "Dein Abo läuft unverändert weiter, der Preis bleibt gleich." : "",
            link: `${getAppUrl()}/dashboard`,
          },
          // Eigene Vorlage der Lehrkraft des neuen Kurses (Lehrer-Bereich "Mailvorlagen")
          { senderId: target.teacherId },
        )),
        replyTo: target.teacher.email,
      });
    }
  } catch (err) {
    console.error("Umbuchen: Mail fehlgeschlagen", err);
  }

  // 4. Ereignisse fuer die Lehrkraefte (nicht fuer den eigenen Kurs der umbuchenden Person)
  const eventData = {
    owner: enrollment.user.name,
    participants: [who],
    participantIds: [enrollment.participantId],
    fromCourse: source.title,
    toCourse: target.title,
  };
  const stamp = Date.now();
  if (input.actorId !== target.teacherId) {
    await recordEvent({
      type: "ENROLLMENT_MOVED",
      dedupeKey: `enrollment-moved:${enrollment.id}:${target.id}:${stamp}:in`,
      courseId: target.id,
      participantId: enrollment.participantId,
      data: { ...eventData, course: target.title, direction: "in" },
    });
  }
  // Gleiche Lehrkraft fuer beide Kurse: eine Meldung ("in") genuegt.
  if (input.actorId !== source.teacherId && source.teacherId !== target.teacherId) {
    await recordEvent({
      type: "ENROLLMENT_MOVED",
      dedupeKey: `enrollment-moved:${enrollment.id}:${target.id}:${stamp}:out`,
      courseId: source.id,
      data: { ...eventData, course: source.title, direction: "out" },
    });
  }

  return { ok: true, message: `${who} ist jetzt im Kurs „${target.title}“ und wurde per E-Mail informiert.` };
}

// Persoenlicher Hinweis der Lehrkraft als hervorgehobener Absatz (leer ohne Hinweis).
function noteHtml(note: string | undefined) {
  const text = note?.trim();
  if (!text) return "";
  return `<div style="margin: 24px 0; padding: 12px 16px; background: #f4f1e8; border-left: 3px solid #b8963e;"><p style="margin: 0;">${escapeHtml(
    text,
  ).replace(/\n/g, "<br>")}</p></div>`;
}

// --- Offene Einladungen (noch nicht angemeldet) -----------------------------------------------

// Offene Einladungen eines Kurses: noch nicht benutzt und nicht abgelaufen.
export function pendingInvitationsWhere(courseId: string) {
  return { courseId, usedAt: null, expiresAt: { gt: new Date() } };
}

export type InvitationMoveResult = { ok: true; message: string; link?: string } | { ok: false; message: string };

// Uebernimmt eine offene Einladung in einen anderen Kurs (beim Aufloesen). Der Link haengt an
// einem gehashten Token und laesst sich nicht wiederherstellen: Die Einladung bekommt deshalb
// einen neuen Link (wieder voll gueltig), der alte gilt nicht mehr. Ein Platz aus dem Foerdertopf
// und die erbetene Hoerprobe ziehen mit. Mit E-Mail-Adresse geht eine Mail mit dem neuen Link
// raus; sonst liefert das Ergebnis den Link zum Weitergeben.
export async function moveInvitation(input: { invitationId: string; targetCourseId: string; note?: string }): Promise<InvitationMoveResult> {
  const invitation = await prisma.invitation.findUnique({
    where: { id: input.invitationId },
    include: { course: { select: COURSE_SELECT }, fundGrant: { select: { id: true, redeemedAt: true } } },
  });
  if (!invitation || invitation.usedAt || invitation.expiresAt <= new Date()) {
    return { ok: false, message: "Diese Einladung ist nicht mehr offen." };
  }
  const target = await prisma.course.findUnique({
    where: { id: input.targetCourseId },
    select: { ...COURSE_SELECT, teacher: { select: { name: true, email: true, timeZone: true } } },
  });
  if (!target) return { ok: false, message: "Den Zielkurs gibt es nicht mehr." };
  const who = invitation.name || invitation.email || "Einladung ohne Namen";
  const withGrant = invitation.fundGrant && !invitation.fundGrant.redeemedAt;
  const blocker = withGrant ? moveBlocker(invitation.course, target) : inviteBlocker(invitation.course, target);
  if (blocker) return { ok: false, message: `${who}: „${target.title}“ passt nicht als Ziel (${blocker}${withGrant ? ", Förderplatz" : ""}).` };

  const token = randomBytes(24).toString("base64url");
  await prisma.invitation.update({
    where: { id: invitation.id },
    data: {
      courseId: target.id,
      tokenHash: hashResetToken(token),
      expiresAt: new Date(Date.now() + STUDENT_INVITE_TTL_DAYS * 24 * 3600 * 1000),
    },
  });
  if (invitation.fundGrant && !invitation.fundGrant.redeemedAt) {
    await prisma.fundGrant.update({ where: { id: invitation.fundGrant.id }, data: { courseId: target.id } });
  }
  revalidatePath(`/teacher/courses/${target.id}`, "layout");

  const link = `${getAppUrl()}${invitationPath(token)}`;
  if (!invitation.email) {
    return { ok: true, message: `Einladung „${who}“ übernommen (ohne E-Mail-Adresse)`, link };
  }
  try {
    await deliverEmail({
      from: EMAIL_FROM,
      to: invitation.email,
      ...(await buildEmail("invitation_moved", {
        name: invitation.name ?? "",
        kurs_alt: invitation.course.title,
        kurs: target.title,
        lehrer: target.teacher.name,
        termine: await courseTimesHtml(target.id, teacherTimeZone(target.teacher)),
        hinweis: noteHtml(input.note),
        link,
        tage: String(STUDENT_INVITE_TTL_DAYS),
      })),
      replyTo: target.teacher.email,
    });
    if (!process.env.RESEND_API_KEY && process.env.NODE_ENV !== "production") console.log(`[Einladung übernommen] ${invitation.email}: ${link}`);
  } catch (err) {
    console.error("Einladung übernehmen: Mail fehlgeschlagen", err);
    return { ok: true, message: `Einladung „${who}“ übernommen, die Mail ist aber fehlgeschlagen`, link };
  }
  return { ok: true, message: `Einladung „${who}“ übernommen und per E-Mail informiert` };
}

// Zeiten des neuen Kurses fuer die Mail: laufende Terminserien, sonst die naechsten Stunden.
async function courseTimesHtml(courseId: string, timeZone: string) {
  const [series, sessions] = await Promise.all([
    prisma.sessionSeries.findMany({ where: { courseId }, orderBy: { createdAt: "asc" } }),
    prisma.classSession.findMany({
      where: { courseId, startsAt: { gte: new Date() }, cancelledAt: null },
      orderBy: { startsAt: "asc" },
      take: 3,
    }),
  ]);
  const lines = activeSeries(series).map((s) => describeSeriesForMail(s, timeZone));
  if (lines.length > 0) {
    return `<p><strong>Kurszeiten:</strong></p><ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>`;
  }
  if (sessions.length > 0) {
    return `<p><strong>Die nächsten Termine:</strong></p><ul>${sessions
      .map((s) => `<li>${escapeHtml(s.title)}: ${formatGermanDateTime(s.startsAt, "full")} Uhr (deutsche Zeit)</li>`)
      .join("")}</ul>`;
  }
  return "<p>Die Termine des neuen Kurses werden noch bekannt gegeben. Du bekommst vor jeder Stunde eine Erinnerung.</p>";
}
