import { CourseTabs } from "./course-tabs";
import { CourseNav } from "@/components/course-content/course-nav";
import { showsContent } from "@/lib/course-content-access";
import { getContentSettings } from "@/lib/course-content";
import { formatCoursePeriod, requireManagedCourse } from "@/lib/course-manage";
import { prisma } from "@/lib/prisma";
import { CourseStatusBadge } from "@/components/course-status-badge";

export const dynamic = "force-dynamic";

// Rahmen der Kursverwaltung: Kurstitel und Reiter (Teilnehmer, Sitzungen, Nachrichten,
// Einstellungen) ueber dem Inhalt des jeweiligen Reiters. Ist der Kursaufbau fuer das Team
// eingeschaltet (Schalter Team oder An), steht dort stattdessen die Kursnavigation wie in Moodle.
export default async function CourseLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { course } = await requireManagedCourse(id);
  const [participants, unheardReading, unheardInvited, newFeedback, content] = await Promise.all([
    prisma.enrollment.count({ where: { courseId: id } }),
    prisma.readingSample.count({ where: { courseId: id, listenedAt: null } }),
    // Hoerproben zu Einladungen (noch nicht angemeldet)
    prisma.trialSample.count({ where: { invitation: { courseId: id }, listenedAt: null } }),
    // Feedback zu Stunden, das die Lehrkraft noch nicht angesehen hat
    prisma.sessionFeedback.count({ where: { seenAt: null, answeredAt: { not: null }, session: { courseId: id } } }),
    getContentSettings(id),
  ]);
  const counts = { participants, unheard: unheardReading + unheardInvited, newFeedback };
  const period = formatCoursePeriod(course.startsOn, course.endsOn);

  return (
    <div className="space-y-6">
      <div>
        <p className="font-display text-3xl font-bold leading-tight text-azure-800">{course.title}</p>
        <p className="mt-1 text-sm text-brand-600">
          <CourseStatusBadge course={course} />
          {period && ` Laufzeit ${period}`}
          {content.mode === "TEAM" && (
            <span className="ml-2 bg-gold-200 px-2 py-0.5 text-xs font-semibold text-brand-900">Kursaufbau: nur für das Team sichtbar</span>
          )}
        </p>
      </div>
      {showsContent(content.mode, "staff") ? <CourseNav courseId={course.id} counts={counts} /> : <CourseTabs courseId={course.id} counts={counts} />}
      {children}
    </div>
  );
}
