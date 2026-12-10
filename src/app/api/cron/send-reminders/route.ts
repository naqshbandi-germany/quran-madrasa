import { NextResponse } from "next/server";

import { getAppUrl } from "@/lib/app-url";
import { groupRecipients } from "@/lib/enrollment-recipients";
import { callName } from "@/lib/names";
import { prisma } from "@/lib/prisma";
import { unsubscribeLinks } from "@/lib/email-optout";
import { emailRenderer } from "@/lib/email-templates";
import { deleteExpiredSamples } from "@/lib/reading-samples";
import {
  formatReminderDate,
  readingRequestHtml,
  REMINDER_TEMPLATES,
  type ReminderKind,
} from "@/lib/reminder-email";
import { EMAIL_FROM, deliverEmail } from "@/lib/resend";
import {
  deleteExpiredFeedbackRecordings,
  feedbackPath,
  feedbackToken,
  findSessionsDueForFeedback,
  notifyNewFeedback,
  prepareFeedbackRequests,
} from "@/lib/session-feedback";
import { sendTrialReminders } from "@/lib/trial-lessons";
import { deleteExpiredTrialSamples } from "@/lib/trial-samples";

export const maxDuration = 60;

type ReminderField = "reminder24hSentAt" | "reminder1hSentAt" | "reminderStartSentAt";

// Wird alle 15 Minuten von einem externen Taktgeber aufgerufen (cron-job.org, siehe README;
// als Rueckfall auch .github/workflows/send-reminders.yml) - Vercels Hobby-Plan erlaubt Cron
// Jobs nur einmal taeglich. Doppelte Aufrufe sind unschaedlich (reminder*SentAt).
//
// Zeitfenster um die eigentliche Marke herum, damit weder Timing-
// Ungenauigkeiten des Schedulers noch knapp verpasste Durchlaeufe eine
// Sitzung durchrutschen lassen. Bei "jetzt live" ist das Fenster enger, damit
// die Mail nicht erst 15+ Minuten nach Kursbeginn ankommt.
// reminder24hSentAt/reminder1hSentAt/reminderStartSentAt verhindern
// doppelten Versand bei jedem Durchlauf.
async function findDueSessions(minutesBefore: number, windowMinutes: number, field: ReminderField) {
  const target = new Date(Date.now() + minutesBefore * 60 * 1000);
  const windowMs = windowMinutes * 60 * 1000;

  return prisma.classSession.findMany({
    where: {
      startsAt: { gte: new Date(target.getTime() - windowMs), lte: new Date(target.getTime() + windowMs) },
      [field]: null,
      joinUrl: { not: null },
    },
    include: {
      course: {
        include: {
          teacher: { select: { name: true, muslimName: true, email: true } },
          enrollments: {
            include: {
              user: { select: { name: true, muslimName: true, email: true } },
              participant: { select: { name: true, muslimName: true, email: true } },
            },
          },
        },
      },
    },
  });
}

async function sendRemindersFor(
  sessions: Awaited<ReturnType<typeof findDueSessions>>,
  kind: ReminderKind,
  field: ReminderField,
) {
  const appUrl = getAppUrl();
  const templateKey = REMINDER_TEMPLATES[kind];
  const render = await emailRenderer(templateKey);
  // Eine Stunde vorher bekommt auch die Lehrkraft eine Erinnerung mit dem Meeting-Link.
  const renderTeacher = kind === "1h" ? await emailRenderer("teacher_reminder_1h") : null;
  let emailCount = 0;

  for (const classSession of sessions) {
    const joinUrl = `${appUrl}/dashboard/classroom/${classSession.id}`;

    if (renderTeacher && classSession.joinUrl) {
      const teacher = classSession.course.teacher;
      try {
        // null: Die Lehrkraft hat die Erinnerung abbestellt.
        const links = await unsubscribeLinks(teacher.email, "teacher_reminder_1h");
        if (links !== null) {
          await deliverEmail({
            from: EMAIL_FROM,
            to: teacher.email,
            headers: links?.headers,
            ...renderTeacher(
              {
                name: callName(teacher),
                kurs: classSession.course.title,
                datum: formatReminderDate(classSession.startsAt),
                teilnehmer: String(classSession.course.enrollments.length),
                link: classSession.joinUrl,
              },
              links,
            ),
          });
          emailCount++;
        }
      } catch (err) {
        console.error(`Erinnerung an die Lehrkraft (${teacher.email}) fehlgeschlagen:`, err);
      }
    }

    for (const recipient of groupRecipients(classSession.course.enrollments)) {
      try {
        // null: Diese Adresse hat die Erinnerung abbestellt.
        const links = await unsubscribeLinks(recipient.email, templateKey);
        if (links === null) continue;
        await deliverEmail({
          from: EMAIL_FROM,
          to: recipient.email,
          headers: links?.headers,
          ...render(
            {
              name: recipient.greetingName,
              kurs: classSession.course.title,
              datum: formatReminderDate(classSession.startsAt),
              link: joinUrl,
              leseprobe:
                kind === "24h"
                  ? readingRequestHtml(
                      classSession.readingRequest,
                      `${appUrl}/dashboard/kurse/${classSession.courseId}/leseprobe?sitzung=${classSession.id}`,
                    )
                  : "",
            },
            links,
          ),
        });
        emailCount++;
      } catch (err) {
        console.error(`Reminder-E-Mail (${kind}) an ${recipient.email} fehlgeschlagen:`, err);
      }
    }

    await prisma.classSession.update({
      where: { id: classSession.id },
      data: { [field]: new Date() },
    });
  }

  return emailCount;
}

// Bitte um Feedback etwa 30 Minuten nach dem Ende jeder Stunde (siehe src/lib/session-feedback.ts).
// Eine Mail pro Teilnehmer, damit jeder seinen eigenen Link bekommt.
async function sendFeedbackRequests() {
  const sessionIds = await findSessionsDueForFeedback();
  if (sessionIds.length === 0) return 0;
  const appUrl = getAppUrl();
  const render = await emailRenderer("session_feedback");
  let emailCount = 0;

  for (const sessionId of sessionIds) {
    // Zuerst abhaken (atomar, falls zwei Durchlaeufe gleichzeitig laufen): lieber eine Bitte
    // verpassen als bei einem Fehler jede Viertelstunde erneut schicken.
    const claimed = await prisma.classSession.updateMany({
      where: { id: sessionId, feedbackRequestSentAt: null },
      data: { feedbackRequestSentAt: new Date() },
    });
    if (claimed.count === 0) continue;
    const prepared = await prepareFeedbackRequests(sessionId);
    if (!prepared) continue;
    const { classSession, requests } = prepared;
    for (const { enrollment, feedbackId } of requests) {
      const [recipient] = groupRecipients([enrollment]);
      try {
        // null: Diese Adresse hat die Bitte um Feedback abbestellt.
        const links = await unsubscribeLinks(recipient.email, "session_feedback");
        if (links === null) continue;
        await deliverEmail({
          from: EMAIL_FROM,
          to: recipient.email,
          headers: links?.headers,
          ...render({
            name: recipient.greetingName,
            kurs: classSession.course.title,
            stunde: classSession.title,
            datum: formatReminderDate(classSession.startsAt),
            lehrer: callName(classSession.course.teacher),
            teilnehmer: callName(enrollment.participant),
            link: `${appUrl}${feedbackPath(feedbackToken(feedbackId))}`,
          }, links),
        });
        emailCount++;
      } catch (err) {
        console.error(`Bitte um Feedback an ${recipient.email} fehlgeschlagen:`, err);
      }
    }
  }
  return emailCount;
}

export async function POST(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Nicht autorisiert." }, { status: 401 });
  }

  // Fuer die Ueberwachung im Admin-Bereich: wann der Taktgeber zuletzt angeklopft hat.
  await prisma.siteContent.upsert({
    where: { id: "main" },
    create: { id: "main", remindersLastRunAt: new Date() },
    update: { remindersLastRunAt: new Date() },
  });

  const sessions24h = await findDueSessions(24 * 60, 20, "reminder24hSentAt");
  const sent24h = await sendRemindersFor(sessions24h, "24h", "reminder24hSentAt");

  const sessions1h = await findDueSessions(60, 20, "reminder1hSentAt");
  const sent1h = await sendRemindersFor(sessions1h, "1h", "reminder1hSentAt");

  const sessionsStart = await findDueSessions(0, 8, "reminderStartSentAt");
  const sentStart = await sendRemindersFor(sessionsStart, "start", "reminderStartSentAt");

  // Probestunden (Gaeste ohne Konto): 24 Stunden und 1 Stunde vorher.
  const trialEmails =
    (await sendTrialReminders(24 * 60, 20, "reminder24hSentAt").catch((err) => {
      console.error("Erinnerungen an Probestunden (24 h) fehlgeschlagen:", err);
      return 0;
    })) +
    (await sendTrialReminders(60, 20, "reminder1hSentAt").catch((err) => {
      console.error("Erinnerungen an Probestunden (1 h) fehlgeschlagen:", err);
      return 0;
    }));

  const feedbackEmails = await sendFeedbackRequests().catch((err) => {
    console.error("Bitten um Feedback fehlgeschlagen:", err);
    return 0;
  });

  // Leseproben nach Ablauf der Aufbewahrungsfrist loeschen.
  const deletedSamples = await deleteExpiredSamples().catch((err) => {
    console.error("Abgelaufene Leseproben konnten nicht geloescht werden:", err);
    return 0;
  });
  const deletedTrialSamples = await deleteExpiredTrialSamples().catch((err) => {
    console.error("Abgelaufene Hoerproben von Probestunden konnten nicht geloescht werden:", err);
    return 0;
  });

  // Neues Feedback an Lehrkraft und Admins melden (gesammelt pro Stunde)
  const feedbackNotifications = await notifyNewFeedback().catch((err) => {
    console.error("Benachrichtigungen ueber neues Feedback fehlgeschlagen:", err);
    return 0;
  });

  const deletedFeedbackRecordings = await deleteExpiredFeedbackRecordings().catch((err) => {
    console.error("Abgelaufene Sprachnachrichten zum Feedback konnten nicht geloescht werden:", err);
    return 0;
  });

  return NextResponse.json({
    deletedSamples,
    deletedFeedbackRecordings,
    feedbackEmails,
    feedbackNotifications,
    deletedTrialSamples,
    sessions24h: sessions24h.length,
    sessions1h: sessions1h.length,
    sessionsStart: sessionsStart.length,
    emailsSent: sent24h + sent1h + sentStart,
    trialEmails,
  });
}
