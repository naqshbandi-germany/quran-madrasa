import Link from "next/link";

import { RemoveForm } from "../remove-form";
import { SessionCancelButton } from "@/components/session-cancel-button";
import { ConfirmButton } from "@/components/confirm-button";
import { CourseStatusBadge } from "@/components/course-status-badge";
import { DateTimeField } from "@/components/date-time-fields";
import { EditableRow } from "@/components/editable-row";
import { SeriesForm } from "@/components/series-form";
import { SingleSessionForm } from "@/components/session-forms";
import { StickyOnScroll } from "@/components/sticky-on-scroll";
import { TimeZoneNotice, TimeZoneToggle } from "@/components/time-zone-notice";
import { getAppUrl } from "@/lib/app-url";
import { isZoomProvider } from "@/lib/classroom";
import { editableEmail, type EditableEmail } from "@/lib/email-templates";
import { groupRecipients } from "@/lib/enrollment-recipients";
import { requireManagedCourse } from "@/lib/course-manage";
import { prisma } from "@/lib/prisma";
import { formatGermanDateTime, formatZonedDateTime, toZonedInputValue } from "@/lib/schedule-time";
import { convertSeriesZone, dateKey, formatSeriesPeriod, formatSeriesTimes, seriesOccurrences } from "@/lib/series";
import { endSeries, startCourse } from "@/lib/series-actions";
import { deleteClassSession, updateClassSession } from "@/lib/teacher-actions";
import { teacherTimeZone, timeZoneLabel } from "@/lib/time-zones";
import { formatRating, unseenFeedback } from "@/lib/session-feedback";
import { resolveViewTimeZone } from "@/lib/view-time-zone";
import { JumpToButton } from "@/components/jump-to-button";
import { SubmitButton } from "@/components/submit-button";

const INPUT = "border border-brand-300 px-3 py-2";
const SAVE_BUTTON = "btn-primary px-4 py-2";
const BOX = "border border-gold-400/40 bg-white p-5";

// In der angezeigten Zeitzone; ausserhalb deutscher Zeit zusaetzlich die deutsche Zeit.
function formatDateTime(date: Date, timeZone: string) {
  if (timeZone === "Europe/Berlin") return `${formatGermanDateTime(date)} Uhr`;
  return `${formatZonedDateTime(date, timeZone)} Uhr (${formatGermanDateTime(date)} deutsche Zeit)`;
}

type SessionData = {
  id: string;
  title: string;
  startsAt: Date;
  durationMin: number;
  joinUrl: string | null;
  classroomType: string;
  lessonContent: string | null;
  seriesId: string | null;
  isException: boolean;
  cancelledAt: Date | null;
  _count: { evaluations: number };
  // Feedback der Teilnehmer (nur Stunden mit mindestens einer Antwort)
  feedback?: { count: number; content: number | null; tech: number | null; unseen: number };
};

// Aendert sich ein Wert, wird die Zeile neu aufgebaut und das Bearbeiten-Formular klappt zu.
function sessionKey(s: SessionData) {
  return `${s.id}-${s.startsAt.getTime()}-${s.title}-${s.durationMin}-${s.joinUrl ?? ""}-${s.cancelledAt?.getTime() ?? ""}`;
}

function SessionSummary({ s, courseId, isUpcoming, timeZone }: { s: SessionData; courseId: string; isUpcoming: boolean; timeZone: string }) {
  const linkLabel = s.classroomType === "JITSI" ? "Jitsi-Link" : "Zoom-Link";
  return (
    <div>
      <p className="font-medium">
        {s.title}
        {s.seriesId && s.isException && !s.cancelledAt && (
          <span className="ml-2 text-xs font-normal text-brand-600">einzeln geändert</span>
        )}
        {!s.seriesId && <span className="ml-2 text-xs font-normal text-brand-600">Einzeltermin</span>}
      </p>
      <p className="text-brand-600">
        {formatDateTime(s.startsAt, timeZone)} · {s.durationMin} Min. ·{" "}
        {s.joinUrl ? (
          <a href={s.joinUrl} target="_blank" rel="noopener noreferrer" className="underline">
            {linkLabel}
          </a>
        ) : (
          "kein Link hinterlegt"
        )}
      </p>
      <p className="mt-1">
        <Link href={`/teacher/courses/${courseId}/sitzungen/${s.id}`} className="font-medium text-azure-800 underline">
          {isUpcoming ? "Inhalt & Hausaufgabe" : "Stunde auswerten"}
        </Link>
        {(s._count.evaluations > 0 || s.lessonContent) && (
          <span className="ml-2 text-xs text-brand-600">
            ✓ ausgewertet
            {s._count.evaluations > 0 ? ` (${s._count.evaluations} Teilnehmer)` : ""}
          </span>
        )}
      </p>
      {s.feedback && (
        <p className="mt-1">
          <Link href={`/teacher/courses/${courseId}/sitzungen/${s.id}#feedback`} className="text-azure-800 underline">
            Feedback: Inhalt <span className="text-amber-500">★</span> {formatRating(s.feedback.content)} · Technik{" "}
            <span className="text-amber-500">★</span> {formatRating(s.feedback.tech)} ({s.feedback.count}{" "}
            {s.feedback.count === 1 ? "Antwort" : "Antworten"})
          </Link>
          {s.feedback.unseen > 0 && (
            <span className="ml-2 bg-azure-800 px-1.5 py-0.5 text-xs font-semibold text-white">{s.feedback.unseen} neu</span>
          )}
        </p>
      )}
    </div>
  );
}

// Angaben fuer das Absage-Fenster (Mail-Vorschau und Zahl der Empfaenger)
type CancelData = {
  editable: EditableEmail;
  values: Record<string, string>;
  recipientCount: number;
  recipientLabel?: string;
};

function SessionRow({
  classSession: s,
  courseId,
  isUpcoming,
  running = false,
  timeZone,
  cancel,
}: {
  classSession: SessionData;
  courseId: string;
  isUpcoming: boolean;
  // Stunde hat begonnen und ist noch nicht vorbei: absagen ist noch moeglich.
  running?: boolean;
  timeZone: string;
  cancel: CancelData;
}) {
  // Abgesagte Stunde: durchgestrichen, ohne Bearbeiten. Einzeltermine lassen sich ganz entfernen.
  if (s.cancelledAt) {
    return (
      <li className="flex flex-wrap items-center gap-x-5 gap-y-2 border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-600">
        <div>
          <p className="font-medium line-through">{s.title}</p>
          <p>
            <span className="line-through">{formatDateTime(s.startsAt, timeZone)}</span> · abgesagt
          </p>
        </div>
        {!s.seriesId && (
          <RemoveForm
            action={deleteClassSession}
            fields={{ sessionId: s.id }}
            message="Diese abgesagte Stunde ganz aus der Liste entfernen?"
          />
        )}
      </li>
    );
  }

  return (
    <EditableRow
      summary={<SessionSummary s={s} courseId={courseId} isUpcoming={isUpcoming} timeZone={timeZone} />}
      removeAction={
        isUpcoming || running ? (
          <SessionCancelButton
            sessionId={s.id}
            running={running}
            editable={cancel.editable}
            values={{ ...cancel.values, stunde: s.title, datum: `${formatGermanDateTime(s.startsAt, "full")} Uhr (deutsche Zeit)` }}
            recipientCount={cancel.recipientCount}
            recipientLabel={cancel.recipientLabel}
          />
        ) : (
          <RemoveForm
            action={deleteClassSession}
            fields={{ sessionId: s.id }}
            message="Diese vergangene Stunde wirklich entfernen? Die Auswertung (Anwesenheit, Lernstand) wird dabei ebenfalls gelöscht."
          />
        )
      }
    >
      <form action={updateClassSession} className="grid gap-3 sm:grid-cols-2">
        <input type="hidden" name="sessionId" value={s.id} />
        <input name="title" required defaultValue={s.title} aria-label="Titel" className={`col-span-full ${INPUT}`} />
        <div className="flex flex-col text-brand-700">
          <label htmlFor={`stunde-${s.id}-date`}>Beginn</label>
          <DateTimeField name="startsAt" idPrefix={`stunde-${s.id}`} defaultValue={toZonedInputValue(s.startsAt, timeZone)} />
        </div>
        <label className="flex flex-col text-brand-700">
          Dauer in Minuten
          <input
            name="durationMin"
            type="number"
            min={5}
            max={480}
            required
            defaultValue={s.durationMin}
            className={`mt-1 ${INPUT}`}
          />
        </label>
        <label className="col-span-full flex flex-col text-brand-700">
          Eigener Link (ersetzt den automatisch erzeugten)
          <input name="joinUrl" type="url" defaultValue={s.joinUrl ?? ""} className={`mt-1 ${INPUT}`} />
        </label>
        <p className="col-span-full text-xs text-brand-600">
          Ändert nur diese eine Stunde{s.seriesId ? " (Ausnahme von der Serie)" : ""}. Wird sie verschoben, passen wir das
          Zoom-Meeting an, informieren die Teilnehmer und verschicken die Erinnerungen neu.
        </p>
        <SubmitButton className={SAVE_BUTTON} wrapperClassName="col-span-full" showSaved={false}>
          Speichern
        </SubmitButton>
      </form>
    </EditableRow>
  );
}

function dateInput(date: Date | null) {
  return date ? dateKey(date) : "";
}

// Reiter "Sitzungen": Kursstatus mit "Kurs starten", die Terminserien (daraus entstehen
// Stundenplan und Stunden) und die einzelnen Stunden mit Meeting-Link.
export default async function CourseSessionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ hinweis?: string; fehler?: string }>;
}) {
  const { id } = await params;
  const { hinweis, fehler } = await searchParams;
  const { session, course } = await requireManagedCourse(id);
  const { timeZone: viewTimeZone, ownTimeZone, showingOwn } = await resolveViewTimeZone(session.user.id);

  const [rawSessions, seriesList, teacher, unheardReading, unheardInvited, feedbackStats, enrollments, cancelEmail] = await Promise.all([
    prisma.classSession.findMany({
      where: { courseId: id },
      orderBy: { startsAt: "asc" },
      include: { _count: { select: { evaluations: true } } },
    }),
    prisma.sessionSeries.findMany({ where: { courseId: id }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    prisma.user.findUnique({ where: { id: course.teacherId }, select: { timeZone: true } }),
    prisma.readingSample.count({ where: { courseId: id, listenedAt: null } }),
    // Hoerproben zu Einladungen (noch nicht angemeldet)
    prisma.trialSample.count({ where: { invitation: { courseId: id }, listenedAt: null } }),
    prisma.sessionFeedback.groupBy({
      by: ["sessionId"],
      where: { session: { courseId: id }, answeredAt: { not: null } },
      _count: { _all: true },
      _avg: { contentRating: true, techRating: true },
    }),
    prisma.enrollment.findMany({
      where: { courseId: id },
      select: {
        user: { select: { name: true, muslimName: true, email: true } },
        participant: { select: { name: true, muslimName: true, email: true } },
      },
    }),
    editableEmail("session_cancelled", session.user.id),
  ]);
  // Absage-Mail: eine pro Adresse (Geschwister ueber denselben Elternteil zusammen)
  const recipients = groupRecipients(enrollments);
  const cancel: CancelData = {
    editable: cancelEmail,
    values: { name: recipients[0]?.greetingName ?? "", kurs: course.title, link: `${getAppUrl()}/dashboard` },
    recipientCount: recipients.length,
    recipientLabel:
      recipients.length > 1 ? `${recipients[0].greetingName} und ${recipients.length - 1} weitere` : recipients[0]?.greetingName,
  };
  const feedbackBySession = new Map(
    feedbackStats.map((f) => [
      f.sessionId,
      { count: f._count._all, content: f._avg.contentRating, tech: f._avg.techRating },
    ]),
  );
  // Feedback, das die Lehrkraft noch nicht angesehen hat (Hinweis oben und "neu" an der Stunde)
  const newFeedback = await unseenFeedback([id]);
  const unseenBySession = new Map(newFeedback.map((f) => [f.id, f.count]));
  const sessions = rawSessions.map((s) => {
    const stats = feedbackBySession.get(s.id);
    return { ...s, feedback: stats ? { ...stats, unseen: unseenBySession.get(s.id) ?? 0 } : undefined };
  });
  const unheardSamples = unheardReading + unheardInvited;
  // Serien gelten in der Ortszeit der Lehrkraft des Kurses.
  const courseTimeZone = teacherTimeZone(teacher ?? { timeZone: null });

  const now = new Date();
  const upcomingSessions = sessions.filter((s) => s.startsAt >= now);
  // Laufende Stunden stehen oben bei den kommenden, damit man sie kurzfristig absagen kann.
  const isRunning = (s: SessionData) =>
    !s.cancelledAt && s.startsAt < now && s.startsAt.getTime() + s.durationMin * 60_000 > now.getTime();
  const runningSessions = sessions.filter(isRunning);
  const pastSessions = sessions.filter((s) => s.startsAt < now && !isRunning(s)).reverse();
  const upcomingBySeries = new Map<string, number>();
  for (const s of upcomingSessions) {
    if (s.seriesId && !s.cancelledAt) upcomingBySeries.set(s.seriesId, (upcomingBySeries.get(s.seriesId) ?? 0) + 1);
  }
  // Vor dem Start: wie viele Stunden "Kurs starten" anlegen wuerde.
  const plannedCount = seriesList.reduce(
    (sum, s) => sum + seriesOccurrences(s, courseTimeZone).filter((o) => o.startsAt > now).length,
    0,
  );
  const undated = seriesList.filter((s) => !s.firstDate || !s.lastDate);
  // Serien sind in der Ortszeit der Lehrkraft gespeichert, angezeigt und bearbeitet werden sie
  // (wie die Stunden) in der angezeigten Zeitzone.
  const shownSeries = seriesList.map((s) => convertSeriesZone(s, courseTimeZone, viewTimeZone));

  const zoom = isZoomProvider();
  const zoneHint = viewTimeZone === "Europe/Berlin" ? "" : ` Datum und Uhrzeit in ${timeZoneLabel(viewTimeZone)}.`;
  const meetingDescription = zoom ? "ein Zoom-Meeting im Zoom-Konto der Lehrkraft" : "ein Jitsi-Link";
  const started = Boolean(course.startedAt);

  return (
    <div className="space-y-8">
      {fehler && (
        <p role="alert" className="border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
          {fehler}
        </p>
      )}
      {hinweis && (
        <p role="status" className="border border-green-700/30 bg-green-50 px-4 py-3 text-sm text-green-900">
          {hinweis}
        </p>
      )}
      <TimeZoneNotice timeZone={viewTimeZone} ownTimeZone={ownTimeZone} showingOwn={showingOwn} />

      {newFeedback.length > 0 && (
        <section id="neues-feedback" className="scroll-mt-6 space-y-2 border border-azure-800/30 bg-azure-50 px-4 py-3 text-sm">
          <h2 className="font-semibold text-azure-800">Neues Feedback der Teilnehmer</h2>
          <ul className="space-y-1">
            {newFeedback.map((f) => (
              <li key={f.id}>
                <Link href={`/teacher/courses/${course.id}/sitzungen/${f.id}#feedback`} className="font-medium text-azure-800 underline">
                  {f.title} am {formatDateTime(f.startsAt, viewTimeZone)}
                </Link>{" "}
                <span className="text-brand-700">
                  ({f.count} {f.count === 1 ? "neue Antwort" : "neue Antworten"})
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <StickyOnScroll
        title={course.title}
        extra={<TimeZoneToggle ownTimeZone={ownTimeZone} showingOwn={showingOwn} />}
        actions={
          <>
            <JumpToButton targetId="neue-serie">Neue Terminserie</JumpToButton>
            <JumpToButton targetId="neue-stunde">Einzelne Stunde</JumpToButton>
          </>
        }
      >
        <div className="flex flex-wrap justify-end gap-3">
          <JumpToButton targetId="neue-serie">Neue Terminserie</JumpToButton>
          <JumpToButton targetId="neue-stunde">Einzelne Stunde</JumpToButton>
        </div>
      </StickyOnScroll>

      {/* Kursstatus */}
      <section className={`${BOX} space-y-3`}>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-semibold text-azure-800">Kursstatus</h2>
          <CourseStatusBadge course={course} />
        </div>
        {started ? (
          <p className="text-sm text-brand-700">
            Der Kurs läuft seit {new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", dateStyle: "medium" }).format(course.startedAt!)}. Neue oder geänderte
            Serien wirken sich sofort auf die kommenden Stunden aus.
          </p>
        ) : (
          <>
            <p className="text-sm text-brand-700">
              Die Serien stehen schon im Stundenplan{course.isPublished ? "" : " (sobald der Kurs veröffentlicht ist)"}.
              Stunden mit Zoom-Link und Erinnerungen entstehen erst, wenn du den Kurs startest, z. B. sobald genug
              Teilnehmer angemeldet sind. Veröffentlichen oder auf Entwurf setzen kannst du unter{" "}
              <Link href={`/teacher/courses/${course.id}/einstellungen`} className="underline">
                Einstellungen
              </Link>
              .
            </p>
            {seriesList.length === 0 ? (
              <p className="text-sm text-brand-600">Lege zuerst unten eine Terminserie an.</p>
            ) : undated.length > 0 ? (
              <p className="text-sm text-brand-600">
                Zum Starten braucht jede Serie einen ersten und letzten Tag.
              </p>
            ) : (
              <form action={startCourse}>
                <input type="hidden" name="courseId" value={course.id} />
                <ConfirmButton
                  message={`Kurs jetzt starten? Es werden ${plannedCount} Stunden mit ${zoom ? "Zoom" : "Meeting"}-Links angelegt, die Teilnehmer werden vor jeder Stunde erinnert.`}
                  className={SAVE_BUTTON}
                >
                  Kurs starten ({plannedCount} Stunden anlegen)
                </ConfirmButton>
              </form>
            )}
          </>
        )}
      </section>

      {/* Terminserien */}
      <section className="space-y-4">
        <div>
          <h2 className="font-semibold text-azure-800">Terminserien</h2>
          <p className="text-sm text-brand-600">
            Eine Serie sind die festen Kurszeiten, z. B. Montag und Mittwoch 18:00–19:00. Daraus entsteht der Stundenplan
            auf der Website und, sobald der Kurs läuft, jede einzelne Stunde mit eigenem {zoom ? "Zoom" : "Meeting"}-Link.
            Änderungen an der Serie gelten für alle kommenden Stunden, einzeln geänderte oder abgesagte Stunden bleiben,
            wie sie sind.{zoneHint.replace("Datum und Uhrzeit", "Uhrzeiten")}
          </p>
        </div>
        {shownSeries.length > 0 && (
          <ul className="space-y-2">
            {shownSeries.map((s) => {
              const period = formatSeriesPeriod(s);
              const upcoming = upcomingBySeries.get(s.id) ?? 0;
              return (
                <EditableRow
                  key={`${s.id}-${s.title}-${s.weekdays.join()}-${s.startTime}-${s.endTime}-${period}-${s.note ?? ""}`}
                  summary={
                    <div>
                      <p className="font-medium">{s.title}</p>
                      <p className="text-brand-600">
                        {formatSeriesTimes(s)} · {period ?? "Zeitraum noch offen"}
                        {started && ` · ${upcoming} kommende ${upcoming === 1 ? "Stunde" : "Stunden"}`}
                        {s.note && ` · ${s.note}`}
                      </p>
                    </div>
                  }
                  removeAction={
                    <RemoveForm
                      action={endSeries}
                      fields={{ courseId: course.id, seriesId: s.id }}
                      label={upcoming > 0 ? "Beenden" : "Entfernen"}
                      message={
                        upcoming > 0
                          ? `Serie „${s.title}“ beenden? Die ${upcoming} kommenden Stunden und ihre Zoom-Meetings werden gelöscht, die Teilnehmer bekommen eine E-Mail. Vergangene Stunden bleiben.`
                          : `Serie „${s.title}“ entfernen? Sie verschwindet auch aus dem Stundenplan.`
                      }
                    />
                  }
                >
                  <SeriesForm
                    courseId={course.id}
                    started={started}
                    courseEndsOn={dateInput(course.endsOn) || null}
                    submitLabel={started ? "Für alle kommenden Stunden speichern" : "Speichern"}
                    defaults={{
                      id: s.id,
                      title: s.title,
                      weekdays: s.weekdays,
                      startTime: s.startTime,
                      endTime: s.endTime,
                      firstDate: dateInput(s.firstDate),
                      lastDate: dateInput(s.lastDate),
                      note: s.note ?? "",
                    }}
                  />
                </EditableRow>
              );
            })}
          </ul>
        )}
        <details id="neue-serie" className={`${BOX} max-w-4xl scroll-mt-6`} open={seriesList.length === 0}>
          <summary className="cursor-pointer font-semibold text-azure-800">Neue Terminserie</summary>
          <div className="mt-4">
            <SeriesForm
              courseId={course.id}
              started={started}
                    courseEndsOn={dateInput(course.endsOn) || null}
              submitLabel="Serie anlegen"
              defaults={{
                title: course.title,
                weekdays: [],
                startTime: "",
                endTime: "",
                firstDate: dateInput(course.startsOn),
                lastDate: dateInput(course.endsOn),
                note: "",
              }}
            />
          </div>
        </details>
      </section>

      {/* Stunden */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold text-azure-800">Stunden</h2>
          <Link href={`/teacher/courses/${course.id}/leseproben`} className="text-sm font-medium text-azure-800 underline">
            Leseproben{unheardSamples > 0 ? ` (${unheardSamples} neu)` : ""}
          </Link>
        </div>
        {runningSessions.length > 0 && (
          <p className="text-xs font-semibold uppercase tracking-wider text-red-700">Läuft gerade</p>
        )}
        {runningSessions.length > 0 && (
          <ul className="space-y-2" aria-label="Läuft gerade">
            {runningSessions.map((s) => (
              <SessionRow
                key={sessionKey(s)}
                classSession={s}
                courseId={course.id}
                isUpcoming={false}
                running
                timeZone={viewTimeZone}
                cancel={cancel}
              />
            ))}
          </ul>
        )}
        {upcomingSessions.length === 0 && runningSessions.length === 0 && (
          <p className="text-sm text-brand-600">
            {started ? "Keine kommenden Stunden." : "Noch keine Stunden: Sie entstehen beim Start des Kurses."}
          </p>
        )}
        <ul className="space-y-2">
          {upcomingSessions.map((s) => (
            <SessionRow
              key={sessionKey(s)}
              classSession={s}
              courseId={course.id}
              isUpcoming
              timeZone={viewTimeZone}
              cancel={cancel}
            />
          ))}
        </ul>
        {pastSessions.length > 0 && (
          <details className="text-sm" open={newFeedback.length > 0}>
            <summary className="cursor-pointer font-medium text-brand-700">
              Vergangene Stunden ({pastSessions.length})
            </summary>
            <ul className="mt-2 space-y-2">
              {pastSessions.map((s) => (
                <SessionRow
                  key={sessionKey(s)}
                  classSession={s}
                  courseId={course.id}
                  isUpcoming={false}
                  timeZone={viewTimeZone}
                  cancel={cancel}
                />
              ))}
            </ul>
          </details>
        )}

        <details id="neue-stunde" className={`${BOX} max-w-4xl scroll-mt-6`}>
          <summary className="cursor-pointer font-semibold text-azure-800">Einzelne Stunde anlegen</summary>
          <p className="mb-3 mt-2 text-sm text-brand-600">
            Für Zusatz- oder Ersatztermine außerhalb einer Serie. Ohne eigenen Link wird automatisch {meetingDescription}{" "}
            erzeugt.{zoneHint}
          </p>
          <SingleSessionForm courseId={course.id} />
        </details>
      </section>
    </div>
  );
}

