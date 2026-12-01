import Link from "next/link";

import { auth } from "@/auth";
import { ConfirmButton } from "@/components/confirm-button";
import { ClipboardCheckIcon, ExternalLinkIcon, TrashIcon, UserPlusIcon } from "@/components/icons";
import { ROW_ACTION, ROW_ACTION_DANGER, ROW_ACTIONS, RowActionLink } from "@/components/row-action";
import { RowToggle, RowToggleText } from "@/components/row-toggle";
import { CopyButton } from "@/components/copy-button";
import { TimeZoneNotice, TimeZoneToggle } from "@/components/time-zone-notice";
import { TrialCancelButton } from "@/components/trial-cancel-button";
import { TrialMoveButton } from "@/components/trial-move-button";
import { editableEmail } from "@/lib/email-templates";
import { prisma } from "@/lib/prisma";
import { formatReminderDate } from "@/lib/reminder-email";
import { removeTrialGuest, toggleTrialSampleListened } from "@/lib/trial-actions";
import { resolveViewTimeZone } from "@/lib/view-time-zone";
import { formatZonedDateTime, toZonedInputValue } from "@/lib/schedule-time";
import { timeZoneLabel } from "@/lib/time-zones";
import { ACTION_BUTTON, PageHeader } from "@/components/page-header";
import { SegmentedNav } from "@/components/segmented-nav";

export const metadata = { title: "Termine" };
export const dynamic = "force-dynamic";

const TH = "px-4 py-2 font-semibold";
const TD = "px-4 py-3 align-top";

// Alle Termine im Ueberblick: Kursstunden und Probestunden, jeweils in einer eigenen Tabelle.
// Lehrkraefte sehen ihre Kurse, Admins alle. Standard: kommende Termine; ?zeit=vergangen zeigt
// die letzten 60 Tage.
export default async function AppointmentsPage({ searchParams }: { searchParams: Promise<{ zeit?: string }> }) {
  const session = await auth();
  if (!session) return null;
  const isAdmin = session.user.role === "ADMIN";
  const { zeit } = await searchParams;
  const past = zeit === "vergangen";
  const { timeZone, ownTimeZone, showingOwn } = await resolveViewTimeZone(session.user.id);

  const now = new Date();
  const range = past ? { gte: new Date(now.getTime() - 60 * 24 * 3600_000), lt: now } : { gte: new Date(now.getTime() - 2 * 3600_000) };
  const courseWhere = isAdmin ? {} : { course: { teacherId: session.user.id } };

  const [sessions, trials, cancelEmail] = await Promise.all([
    prisma.classSession.findMany({
      where: { startsAt: range, cancelledAt: null, ...courseWhere },
      orderBy: { startsAt: past ? "desc" : "asc" },
      take: 200,
      include: {
        course: { select: { id: true, title: true, teacher: { select: { name: true } }, _count: { select: { enrollments: true } } } },
      },
    }),
    prisma.trialLesson.findMany({
      where: { startsAt: range, ...courseWhere },
      orderBy: { startsAt: past ? "desc" : "asc" },
      take: 200,
      include: {
        guests: {
          orderBy: { createdAt: "asc" },
          include: {
            samples: { orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true, durationSec: true, note: true, listenedAt: true } },
          },
        },
        course: { select: { id: true, title: true, teacher: { select: { name: true } } } },
      },
    }),
    editableEmail("trial_cancelled", session.user.id),
  ]);

  const when = (date: Date) => `${formatZonedDateTime(date, timeZone)} Uhr`;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Termine"
        stickyExtra={<TimeZoneToggle ownTimeZone={ownTimeZone} showingOwn={showingOwn} />}
        description={`${past ? "Termine der letzten 60 Tage." : "Kommende Kursstunden und Probestunden."} ${isAdmin ? "Alle Kurse." : "Deine Kurse."}`}
        actions={
          <>
            <Link href="/teacher/termine/neu" className={ACTION_BUTTON}>
              Termin anlegen
            </Link>
            <Link href="/teacher/schueler/einladen?art=probestunde" className={ACTION_BUTTON}>
              Schüler einladen
            </Link>
          </>
        }
      />

      <TimeZoneNotice timeZone={timeZone} ownTimeZone={ownTimeZone} showingOwn={showingOwn} />

      {/* Umschalter kommende / vergangene Termine, direkt ueber den Listen */}
      <SegmentedNav
        label="Zeitraum"
        options={[
          { href: "/teacher/termine", label: "Kommende", active: !past },
          { href: "/teacher/termine?zeit=vergangen", label: "Vergangene (60 Tage)", active: past },
        ]}
      />

      <section aria-labelledby="kurstermine" className="space-y-3">
        <h2 id="kurstermine" className="font-semibold text-azure-800">
          Kursstunden ({sessions.length})
        </h2>
        {sessions.length === 0 ? (
          <p className="border border-brand-200 bg-white p-4 text-sm text-brand-600">Keine Kursstunden in diesem Zeitraum.</p>
        ) : (
          <div className="overflow-x-auto border border-brand-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-brand-200 bg-brand-50 text-brand-700">
                <tr>
                  <th scope="col" className={TH}>Datum und Uhrzeit</th>
                  <th scope="col" className={TH}>Kurs</th>
                  <th scope="col" className={TH}>Stunde</th>
                  {isAdmin && <th scope="col" className={TH}>Lehrkraft</th>}
                  <th scope="col" className={TH}>Teilnehmer</th>
                  <th scope="col" className={TH}><span className="sr-only">Aktionen</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-200">
                {sessions.map((s) => (
                  <tr key={s.id}>
                    <td className={`${TD} whitespace-nowrap`}>
                      {when(s.startsAt)}
                      <span className="block text-xs text-brand-600">{s.durationMin} Minuten</span>
                    </td>
                    <td className={TD}>
                      <Link href={`/teacher/courses/${s.course.id}`} className="text-brand-700 underline">
                        {s.course.title}
                      </Link>
                    </td>
                    <td className={TD}>{s.title}</td>
                    {isAdmin && <td className={TD}>{s.course.teacher.name}</td>}
                    <td className={TD}>{s.course._count.enrollments}</td>
                    <td className={TD}>
                      <div className={ROW_ACTIONS}>
                        {s.joinUrl && !past && (
                          <RowActionLink href={s.joinUrl} external icon={<ExternalLinkIcon />}>
                            Raum öffnen
                          </RowActionLink>
                        )}
                        <RowActionLink href={`/teacher/courses/${s.course.id}/sitzungen/${s.id}`} icon={<ClipboardCheckIcon />}>
                          Auswerten
                        </RowActionLink>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="probestunden" className="space-y-3">
        <h2 id="probestunden" className="font-semibold text-azure-800">
          Probestunden ({trials.length})
        </h2>
        {trials.length === 0 ? (
          <p className="border border-brand-200 bg-white p-4 text-sm text-brand-600">
            Keine Probestunden in diesem Zeitraum.{" "}
            <Link href="/teacher/schueler/einladen?art=probestunde" className="underline">
              Jemanden zur Probestunde einladen
            </Link>
          </p>
        ) : (
          <div className="overflow-x-auto border border-brand-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-brand-200 bg-brand-50 text-brand-700">
                <tr>
                  <th scope="col" className="w-8 py-2 pl-4"><span className="sr-only">Details</span></th>
                  <th scope="col" className={TH}>Datum und Uhrzeit</th>
                  <th scope="col" className={TH}>Kurs</th>
                  {isAdmin && <th scope="col" className={TH}>Lehrkraft</th>}
                  <th scope="col" className={TH}>Teilnehmer</th>
                  <th scope="col" className={`${TH} text-right`}>Aktionen</th>
                </tr>
              </thead>
              {trials.map((t) => {
                const detailsId = `probestunde-${t.id}`;
                const active = !t.canceledAt && !past;
                const emailGuests = t.guests.filter((g) => g.email).length;
                const requested = t.guests.filter((g) => g.sampleRequest).length;
                const newSamples = t.guests.reduce((n, g) => n + g.samples.filter((s) => !s.listenedAt).length, 0);
                return (
                  // Je Probestunde ein tbody: Uebersichtszeile und aufklappbare Detailzeile.
                  <tbody key={t.id} className="border-b border-brand-200 last:border-b-0">
                    <tr className={t.canceledAt ? "text-brand-500" : undefined}>
                      <td className="py-3 pl-4 align-top">
                        <RowToggle targetId={detailsId} />
                      </td>
                      <td className={`${TD} whitespace-nowrap`}>
                        <span className={t.canceledAt ? "line-through" : undefined}>{when(t.startsAt)}</span>
                        <span className="block text-xs text-brand-600">
                          {t.canceledAt ? "abgesagt" : `${t.durationMin} Minuten`}
                        </span>
                      </td>
                      <td className={TD}>
                        <Link href={`/teacher/courses/${t.course.id}`} className="text-brand-700 underline">
                          {t.course.title}
                        </Link>
                      </td>
                      {isAdmin && <td className={TD}>{t.course.teacher.name}</td>}
                      <td className={TD}>
                        {t.guests.length === 0 ? (
                          <span className="text-brand-600">Noch niemand</span>
                        ) : (
                          <RowToggleText targetId={detailsId}>{t.guests.map((g) => g.name).join(", ")}</RowToggleText>
                        )}
                        {(requested > 0 || newSamples > 0) && (
                          <span className="mt-1 block text-xs text-brand-600">
                            {requested > 0 && `Hörprobe erbeten: ${requested}`}
                            {newSamples > 0 && (
                              <span className="ml-1 bg-gold-200 px-1.5 py-0.5 font-medium text-brand-900">
                                {newSamples} {newSamples === 1 ? "neue Aufnahme" : "neue Aufnahmen"}
                              </span>
                            )}
                          </span>
                        )}
                      </td>
                      <td className={TD}>
                        <div className={ROW_ACTIONS}>
                          {active && (
                            <>
                              <RowActionLink href={t.joinUrl} external icon={<ExternalLinkIcon />}>
                                Raum öffnen
                              </RowActionLink>
                              <TrialMoveButton
                                trialId={t.id}
                                startsAt={toZonedInputValue(t.startsAt, timeZone)}
                                durationMin={t.durationMin}
                                guestCount={emailGuests}
                                timeZoneHint={timeZone === "Europe/Berlin" ? "deutsche Zeit" : timeZoneLabel(timeZone)}
                              />
                              <TrialCancelButton
                                trialId={t.id}
                                editable={cancelEmail}
                                guestCount={emailGuests}
                                values={{
                                  ...(t.guests[0] ? { name: t.guests[0].name } : {}),
                                  kurs: t.course.title,
                                  datum: formatReminderDate(t.startsAt),
                                }}
                              />
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                    <tr id={detailsId} hidden className="bg-brand-50/60">
                      <td colSpan={isAdmin ? 6 : 5} className="px-4 pb-4 pl-12 pt-1">
                        <div className="flex flex-wrap items-center gap-2 border-b border-brand-200 py-2 text-sm">
                          {!t.canceledAt && t.guests.length > 0 && (
                            <RowActionLink
                              href={`/teacher/schueler/einladen?gaeste=${t.id}`}
                              icon={<UserPlusIcon />}
                              title="Die Gäste dieser Probestunde zur Anmeldung im Kurs einladen"
                            >
                              Gäste zum Kurs einladen
                            </RowActionLink>
                          )}
                          {active && (
                            <>
                              <RowActionLink href={`/teacher/schueler/einladen?probestunde=${t.id}`} icon={<UserPlusIcon />}>
                                Weitere einladen
                              </RowActionLink>
                              <CopyButton text={t.joinUrl} label="Link zum Raum kopieren" className={ROW_ACTION} />
                            </>
                          )}
                        </div>
                        <ul className="divide-y divide-brand-200">
                          {t.guests.map((g) => (
                            <li key={g.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-3">
                              <div className="min-w-0 space-y-1">
                                <p>
                                  <span className="font-medium text-brand-900">{g.name}</span>
                                  {g.email ? (
                                    <>
                                      {" · "}
                                      <a href={`mailto:${g.email}`} className="text-brand-700 underline">
                                        {g.email}
                                      </a>
                                    </>
                                  ) : (
                                    <span className="text-brand-600"> · ohne E-Mail (per Link eingeladen)</span>
                                  )}
                                </p>
                                {g.sampleRequest && (
                                  <div className="space-y-1 border-l-2 border-gold-400 pl-2 text-xs text-brand-700">
                                    <p>
                                      Hörprobe erbeten: {g.sampleRequest}
                                      {g.samples.length === 0 && <span className="text-brand-500"> · noch keine Aufnahme</span>}
                                    </p>
                                    {g.samples.map((s) => (
                                      <div key={s.id} className="space-y-1">
                                        <audio
                                          controls
                                          preload="none"
                                          src={`/api/probestunde/hoerprobe/${s.id}`}
                                          className="h-8 w-full max-w-xs"
                                        />
                                        <div className="flex flex-wrap items-center gap-2">
                                          <span>
                                            {when(s.createdAt)}
                                            {s.durationSec
                                              ? ` · ${Math.floor(s.durationSec / 60)}:${String(s.durationSec % 60).padStart(2, "0")} Min.`
                                              : ""}
                                          </span>
                                          <form action={toggleTrialSampleListened}>
                                            <input type="hidden" name="sampleId" value={s.id} />
                                            <button
                                              type="submit"
                                              className={s.listenedAt ? "text-green-800" : "font-medium text-azure-800 underline"}
                                            >
                                              {s.listenedAt ? "✓ gehört" : "Als gehört markieren"}
                                            </button>
                                          </form>
                                        </div>
                                        {s.note && <p>Hinweis: {s.note}</p>}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                              <form action={removeTrialGuest}>
                                <input type="hidden" name="guestId" value={g.id} />
                                <ConfirmButton
                                  message={`${g.name}${g.email ? ` (${g.email})` : ""} aus der Probestunde am ${when(t.startsAt)} entfernen? Eine Hörprobe wird mitgelöscht. Der Gast bekommt keine Nachricht.`}
                                  aria-label={`${g.name} entfernen`}
                                  className={ROW_ACTION_DANGER}
                                >
                                  <TrashIcon />
                                  Aus der Probestunde entfernen
                                </ConfirmButton>
                              </form>
                            </li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  </tbody>
                );
              })}
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
