import { SubscriptionStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import type Stripe from "stripe";

import { courseItem, sadaqaOf } from "@/lib/fund";
import { sendEnrollmentConfirmation } from "@/lib/notification-email";
import { placesManagedInDb } from "@/lib/subscription-places";
import { syncSupportMembership } from "@/lib/support-membership";
import { recordEvent } from "@/lib/notifications";
import { callName, fullName } from "@/lib/names";
import { adoptTrialSamplesSafely } from "@/lib/trial-samples";
import { prisma } from "@/lib/prisma";
import { removeEnrolledFromWaitlist } from "@/lib/waitlist-cleanup";

function mapStripeStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
  switch (status) {
    case "active":
    case "trialing":
      return SubscriptionStatus.ACTIVE;
    case "past_due":
    case "unpaid":
      return SubscriptionStatus.PAST_DUE;
    case "canceled":
      return SubscriptionStatus.CANCELED;
    default:
      return SubscriptionStatus.INCOMPLETE;
  }
}

// Gleicht ein Stripe-Abo mit der Datenbank ab: Abo-Datensatz aktualisieren und die
// Teilnehmer aus den Metadaten (participantIds) einschreiben oder bei Kuendigung wieder
// austragen. Wird fuer jedes Stripe-Ereignis zum Abo aufgerufen und ist idempotent.
// Familien-Abo (metadata.family): courseId und participantIds beschreiben nur die erste
// Anmeldung; spaeter dazugebuchte Plaetze (auch in anderen Kursen) stehen nur in der Datenbank.
export async function syncSubscription(subscription: Stripe.Subscription) {
  // Foerdermitgliedschaft (ohne Konto und Kurs): eigener Abgleich.
  if (subscription.metadata.kind === "support") {
    await syncSupportMembership(subscription);
    return;
  }
  const userId = subscription.metadata.userId;
  const courseId = subscription.metadata.courseId;
  const family = subscription.metadata.family === "1";
  if (!userId || !courseId) return;

  // Seit neueren Stripe-API-Versionen liegt current_period_end an den Items. Die Kursposition
  // ist die Zahl der Teilnehmer; dazu kann eine Position mit Sadaqa-Plaetzen kommen.
  const item = courseItem(subscription);
  const sadaqa = sadaqaOf(subscription);
  const data = {
    userId,
    courseId: family ? null : courseId,
    family,
    status: mapStripeStatus(subscription.status),
    currentPeriodEnd: new Date((item?.current_period_end ?? 0) * 1000),
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
    quantity: item?.quantity ?? 1,
    sadaqaPlaces: sadaqa.places,
    sadaqaMonthlyCents: sadaqa.monthlyCents,
  };

  // Vorheriger Stand, um Kuendigung und Ende des Abos zu erkennen.
  const previous = await prisma.subscription.findUnique({
    where: { stripeSubscriptionId: subscription.id },
    select: { status: true, cancelAtPeriodEnd: true },
  });

  const saved = await prisma.subscription.upsert({
    where: { stripeSubscriptionId: subscription.id },
    create: { stripeSubscriptionId: subscription.id, ...data },
    update: data,
  });

  // Belegte Plaetze aendern sich: Kursseiten ("ausgebucht") neu erzeugen.
  const refreshCourses = () => {
    revalidatePath("/courses/[slug]", "page");
    revalidatePath("/");
    revalidatePath("/quran");
  };

  if (data.status === "CANCELED") {
    // Abo beendet: Teilnahme entfaellt (Zugang zu Sitzungen und Mails). Beim Familien-Abo
    // betrifft das mehrere Kurse: je Kurs eine Meldung an die Lehrkraft.
    const ended = previous && previous.status !== "CANCELED";
    const perCourse = ended ? await subscriptionEventsByCourse(saved.id, userId, courseId) : [];
    await prisma.enrollment.deleteMany({ where: { subscriptionId: saved.id } });
    refreshCourses();
    for (const { courseId: affected, data: eventData } of perCourse) {
      await recordEvent({
        type: "SUBSCRIPTION_ENDED",
        dedupeKey: `subscription-ended:${subscription.id}:${affected}`,
        courseId: affected,
        data: eventData,
      });
    }
    return;
  }

  // Zum Ende des Zeitraums gekuendigt (vorher nicht): Lehrkraft informieren. Der Zeitraum steht
  // im Schluessel, damit eine spaetere erneute Kuendigung wieder gemeldet wird.
  if (data.cancelAtPeriodEnd && previous && !previous.cancelAtPeriodEnd) {
    const periodEnd = data.currentPeriodEnd.toLocaleDateString("de-DE", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Europe/Berlin",
    });
    for (const { courseId: affected, data: eventData } of await subscriptionEventsByCourse(saved.id, userId, courseId)) {
      await recordEvent({
        type: "SUBSCRIPTION_CANCELED",
        dedupeKey: `subscription-canceled:${subscription.id}:${affected}:${data.currentPeriodEnd.getTime()}`,
        courseId: affected,
        data: { ...eventData, periodEnd },
      });
    }
  }

  if (data.status !== "ACTIVE") return;

  // Familien-Abo (und Abo mit umgebuchten Geschwistern, places=db): Teilnehmer aus den Metadaten
  // nur bei der ersten Anmeldung einschreiben.
  // Danach verwaltet die Website die Plaetze selbst (Dazubuchen, Austragen); sonst kaemen
  // ausgetragene Teilnehmer beim naechsten Stripe-Ereignis wieder zurueck.
  if (placesManagedInDb(subscription.metadata) && (await prisma.enrollment.count({ where: { subscriptionId: saved.id } })) > 0) return;

  let participantIds = (subscription.metadata.participantIds ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  // Abos aus der Zeit vor den Teilnehmern: der Konto-Inhaber nimmt selbst teil.
  if (participantIds.length === 0) {
    const linked = await prisma.enrollment.count({ where: { subscriptionId: saved.id } });
    if (linked > 0) return;
    const owner = await prisma.user.findUnique({ where: { id: userId } });
    if (!owner) return;
    const self =
      (await prisma.participant.findFirst({ where: { ownerId: userId, relation: "SELF" } })) ??
      (await prisma.participant.create({
        data: { ownerId: userId, name: owner.name, muslimName: owner.muslimName, relation: "SELF", email: owner.email },
      }));
    participantIds = [self.id];
  }

  // Nur Teilnehmer dieses Kontos zulassen.
  const participants = await prisma.participant.findMany({
    where: { id: { in: participantIds }, ownerId: userId },
    select: { id: true },
  });

  // Bereits eingeschriebene Teilnehmer erkennen, damit die Bestaetigungs-Mail nur einmal geht
  // (Stripe schickt pro Abo mehrere Ereignisse).
  const alreadyEnrolled = new Set(
    (
      await prisma.enrollment.findMany({
        where: { courseId, participantId: { in: participants.map((p) => p.id) } },
        select: { participantId: true },
      })
    ).map((e) => e.participantId),
  );

  // Vergünstigter Platz aus dem Foerdertopf (Eigenanteil): Platz mit den Einschreibungen
  // verknuepfen und die Einladung als benutzt markieren.
  const fundGrantId = subscription.metadata.fundGrantId
    ? ((await prisma.fundGrant.findFirst({ where: { id: subscription.metadata.fundGrantId, courseId }, select: { id: true } }))
        ?.id ?? null)
    : null;

  const newEnrollmentIds: string[] = [];
  for (const participant of participants) {
    const enrollment = await prisma.enrollment.upsert({
      where: { participantId_courseId: { participantId: participant.id, courseId } },
      create: { userId, participantId: participant.id, courseId, subscriptionId: saved.id, fundGrantId },
      update: { subscriptionId: saved.id, ...(fundGrantId ? { fundGrantId } : {}) },
    });
    if (!alreadyEnrolled.has(participant.id)) newEnrollmentIds.push(enrollment.id);
  }
  // Wer jetzt eingeschrieben ist, steht nicht mehr zusaetzlich auf der Warteliste.
  if (newEnrollmentIds.length > 0) await removeEnrolledFromWaitlist(courseId);
  refreshCourses();
  if (fundGrantId && participants.length > 0) {
    // Stripe schickt pro Abo mehrere Ereignisse: nur das erste Einloesen zaehlt.
    await prisma.fundGrant.updateMany({ where: { id: fundGrantId, redeemedAt: null }, data: { redeemedAt: new Date() } });
    const grant = await prisma.fundGrant.findUnique({ where: { id: fundGrantId }, select: { invitationId: true } });
    if (grant?.invitationId) {
      await prisma.invitation.updateMany({ where: { id: grant.invitationId, usedAt: null }, data: { usedAt: new Date() } });
    }
  }

  const newParticipantIds = participants.map((p) => p.id).filter((id) => !alreadyEnrolled.has(id));
  // Hoerproben aus einer Probestunde (gleiche E-Mail-Adresse) dem Teilnehmer zuordnen.
  await adoptTrialSamplesSafely(courseId, newParticipantIds);
  if (newEnrollmentIds.length > 0) {
    const eventData = await subscriptionEventData(saved.id, userId, courseId, newEnrollmentIds);
    await recordEvent({
      type: "ENROLLMENT_CREATED",
      dedupeKey: `enrollment:${[...newEnrollmentIds].sort().join(",")}`,
      courseId,
      participantId: newParticipantIds.length === 1 ? newParticipantIds[0] : null,
      data: eventData,
    });
  }

  try {
    await sendEnrollmentConfirmation(courseId, newEnrollmentIds);
  } catch (err) {
    console.error("Bestätigungs-Mail nach der Anmeldung fehlgeschlagen:", err);
  }
}

// Meldungen je Kurs fuer ein Abo: beim Familien-Abo alle Kurse mit Teilnehmern des Abos, sonst
// der Kurs des Abos.
async function subscriptionEventsByCourse(subscriptionId: string, userId: string, fallbackCourseId: string) {
  const linked = await prisma.enrollment.findMany({
    where: { subscriptionId },
    select: { courseId: true },
    distinct: ["courseId"],
  });
  const courseIds = linked.length > 0 ? linked.map((e) => e.courseId) : [fallbackCourseId];
  return Promise.all(
    courseIds.map(async (id) => ({ courseId: id, data: await subscriptionEventData(subscriptionId, userId, id) })),
  );
}

// Namen fuer Benachrichtigungen: Kurs, Konto-Inhaber und die Teilnehmer des Abos in diesem Kurs
// (bzw. nur die angegebenen Einschreibungen).
async function subscriptionEventData(
  subscriptionId: string,
  userId: string,
  courseId: string,
  enrollmentIds?: string[],
) {
  const [course, owner, enrollments] = await Promise.all([
    prisma.course.findUnique({ where: { id: courseId }, select: { title: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
    prisma.enrollment.findMany({
      where: enrollmentIds ? { id: { in: enrollmentIds } } : { subscriptionId, courseId },
      orderBy: { createdAt: "asc" },
      select: { participantId: true, participant: { select: { name: true, muslimName: true } } },
    }),
  ]);
  return {
    course: course?.title,
    owner: owner?.name,
    participants: enrollments.map((e) => fullName(e.participant)),
    participantIds: enrollments.map((e) => e.participantId),
  };
}
