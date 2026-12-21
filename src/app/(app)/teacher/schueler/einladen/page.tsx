import Link from "next/link";

import { auth } from "@/auth";
import { StudentInviteForm } from "@/components/student-invite-form";
import { fundAvailableMonthlyCents, placeValueCents } from "@/lib/fund";
import { editableEmail } from "@/lib/email-templates";
import { callName } from "@/lib/names";
import { prisma } from "@/lib/prisma";
import { formatZonedDateTime } from "@/lib/schedule-time";
import { timeZoneLabel } from "@/lib/time-zones";
import { resolveViewTimeZone } from "@/lib/view-time-zone";
import { PageHeader } from "@/components/page-header";

export const metadata = { title: "Schüler einladen" };
export const dynamic = "force-dynamic";

// Einladen zu einem Kurs (Anmeldung mit Bezahlung) oder zu einer kostenlosen Probestunde, auch
// mehrere Personen auf einmal. Mit ?gaeste=<Probestunde> stehen deren Gaeste schon in der Liste
// (z. B. um sie nach der Probestunde zum Kurs einzuladen).
export default async function InviteStudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ kurs?: string; probestunde?: string; gaeste?: string; art?: string; foerdertopf?: string }>;
}) {
  const session = await auth();
  if (!session) return null;
  const isAdmin = session.user.role === "ADMIN";
  const { kurs, probestunde, gaeste, art, foerdertopf } = await searchParams;

  const [courses, view, inviteEmail, trialEmail, sender] = await Promise.all([
    prisma.course.findMany({
      where: { isPublished: true, ...(isAdmin ? {} : { teacherId: session.user.id }) },
      orderBy: { title: "asc" },
      select: {
        id: true,
        title: true,
        isHidden: true,
        priceCents: true,
        teacher: { select: { name: true, muslimName: true } },
      },
    }),
    resolveViewTimeZone(session.user.id),
    editableEmail("student_invite", session.user.id),
    editableEmail("trial_invite", session.user.id),
    prisma.user.findUnique({ where: { id: session.user.id }, select: { name: true, muslimName: true } }),
  ]);
  const timeZone = view.timeZone;
  // Foerdertopf: Stand fuer den Hinweis im Formular (ohne Namen) und Wert eines Platzes je Kurs.
  const fundAvailable = await fundAvailableMonthlyCents();

  // Kommende Probestunden der sichtbaren Kurse, zu denen weitere Personen dazukommen koennen.
  const trials = await prisma.trialLesson.findMany({
    where: { canceledAt: null, startsAt: { gt: new Date() }, courseId: { in: courses.map((c) => c.id) } },
    orderBy: { startsAt: "asc" },
    include: { _count: { select: { guests: true } } },
  });
  const trialOptions = trials.map((t) => ({
    id: t.id,
    courseId: t.courseId,
    courseTitle: courses.find((c) => c.id === t.courseId)?.title ?? "",
    when: `${formatZonedDateTime(t.startsAt, timeZone)} Uhr`,
    label: `${formatZonedDateTime(t.startsAt, timeZone)} Uhr (${t._count.guests} eingeladen)`,
  }));
  const preselectedTrial = trials.find((t) => t.id === probestunde);

  // Probestunden der letzten 90 Tage und kommende, deren Gaeste sich uebernehmen lassen.
  const recentTrials = await prisma.trialLesson.findMany({
    where: {
      canceledAt: null,
      startsAt: { gt: new Date(new Date().getTime() - 90 * 86_400_000) },
      courseId: { in: courses.map((c) => c.id) },
      guests: { some: {} },
    },
    orderBy: { startsAt: "desc" },
    take: 30,
    include: { guests: { orderBy: { createdAt: "asc" }, select: { id: true, name: true, email: true } } },
  });
  const toEntries = (guests: { id: string; name: string; email: string }[]) =>
    guests.map((g) => ({ name: g.name, email: g.email, guestId: g.id }));
  const guestSources = recentTrials.map((t) => ({
    id: t.id,
    courseId: t.courseId,
    label: `${courses.find((c) => c.id === t.courseId)?.title ?? ""}, ${formatZonedDateTime(t.startsAt, timeZone)} Uhr (${t.guests.length} ${t.guests.length === 1 ? "Gast" : "Gäste"})`,
    guests: toEntries(t.guests),
  }));
  const guestTrial = recentTrials.find((t) => t.id === gaeste);

  const initialCourseId =
    preselectedTrial?.courseId ??
    guestTrial?.courseId ??
    courses.find((c) => c.id === kurs)?.id ??
    (courses.length === 1 ? courses[0].id : "");

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Schüler einladen"
        description={`Zum Kurs (Anmeldung, bezahlt wird wie gewohnt${isAdmin ? ", außer du wählst „ohne Zahlung“" : ""}) oder zu einer kostenlosen Probestunde. Gern mehrere Schüler auf einmal.`}
      />

      {courses.length === 0 ? (
        <p className="border border-brand-200 bg-white p-4 text-sm text-brand-600">
          Einladen ist möglich, sobald ein Kurs veröffentlicht ist.
        </p>
      ) : (
        <section className="border border-gold-400/40 bg-white p-5">
          <StudentInviteForm
            // Neue Vorbelegung (andere Probestunde) baut das Formular neu auf.
            key={gaeste ?? "leer"}
            courses={courses.map((c) => ({
              id: c.id,
              title: c.isHidden ? `${c.title} (versteckt)` : c.title,
              teacherName: callName(c.teacher),
            }))}
            initialCourseId={initialCourseId}
            emails={{ student_invite: inviteEmail, trial_invite: trialEmail }}
            senderName={sender ? callName(sender) : (session.user.name ?? "")}
            guestSources={guestSources}
            initialEntries={toEntries(guestTrial?.guests ?? [])}
            initialGuestSourceId={guestTrial?.id}
            trials={trialOptions}
            initialTrialId={preselectedTrial?.id}
            initialMode={art === "probestunde" ? "probestunde" : "kurs"}
            allowFree={isAdmin}
            fund={{
              availableCents: fundAvailable,
              placeValues: Object.fromEntries(courses.map((c) => [c.id, placeValueCents(c)])),
              initial: foerdertopf === "1",
            }}
            timeZoneHint={timeZone === "Europe/Berlin" ? "deutscher Zeit" : `deiner Zeitzone: ${timeZoneLabel(timeZone)}`}
          />
        </section>
      )}

      <Link href="/teacher/schueler" className="inline-block text-sm font-medium text-brand-700 underline">
        Zurück zur Schülerliste
      </Link>
    </div>
  );
}
