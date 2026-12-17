import { notFound, redirect } from "next/navigation";

import CourseProgressPage from "./progress-view";
import { auth } from "@/auth";
import { CourseContentView } from "@/components/course-content/course-content-view";
import { StudentCourseTabs } from "@/components/course-content/student-course-tabs";
import { showsContent } from "@/lib/course-content-access";
import { loadCourseContent, participantCourseAccess } from "@/lib/course-content";
import { prisma } from "@/lib/prisma";
import { resolveViewTimeZone } from "@/lib/view-time-zone";

export const dynamic = "force-dynamic";

// Kurs im Teilnehmerbereich. Schalter "An": Kursseite mit Abschnitten und Inhalten, der
// bisherige Lernverlauf unter "Bewertungen". Sonst wie bisher der Lernverlauf.
export default async function StudentCoursePage({ params }: { params: Promise<{ courseId: string }> }) {
  const session = await auth();
  if (!session) redirect("/auth/signin");
  const { courseId } = await params;
  const { course, mode, enrolled } = await participantCourseAccess(courseId, session.user.id);
  if (!course) notFound();
  if (!enrolled || !showsContent(mode, "participant")) return <CourseProgressPage params={Promise.resolve({ courseId })} />;

  const now = new Date();
  const [sections, { timeZone }, upcomingSessions] = await Promise.all([
    loadCourseContent(courseId, "participant", now),
    resolveViewTimeZone(session.user.id),
    prisma.classSession.findMany({
      where: { courseId, cancelledAt: null, startsAt: { gte: now } },
      orderBy: { startsAt: "asc" },
      take: 3,
      select: { id: true, title: true, startsAt: true },
    }),
  ]);

  return (
    <div className="space-y-6">
      <StudentCourseTabs courseId={courseId} title={course.title} active="kurs" />
      <CourseContentView
        courseId={courseId}
        sections={sections}
        staff={false}
        edit={false}
        itemBase={`/dashboard/kurse/${courseId}/inhalt`}
        timeZone={timeZone}
        upcomingSessions={upcomingSessions}
        now={now}
      />
    </div>
  );
}
