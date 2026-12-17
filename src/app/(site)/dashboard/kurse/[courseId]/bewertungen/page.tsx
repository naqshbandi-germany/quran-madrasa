import { notFound, redirect } from "next/navigation";

import CourseProgressPage from "../progress-view";
import { auth } from "@/auth";
import { StudentCourseTabs } from "@/components/course-content/student-course-tabs";
import { showsContent } from "@/lib/course-content-access";
import { participantCourseAccess } from "@/lib/course-content";

export const dynamic = "force-dynamic";

// Reiter "Bewertungen" (Schalter "An"): der bisherige Lernverlauf.
export default async function StudentGradesPage({ params }: { params: Promise<{ courseId: string }> }) {
  const session = await auth();
  if (!session) redirect("/auth/signin");
  const { courseId } = await params;
  const { course, mode, enrolled } = await participantCourseAccess(courseId, session.user.id);
  if (!course) notFound();
  if (!enrolled || !showsContent(mode, "participant")) redirect(`/dashboard/kurse/${courseId}`);
  return (
    <div className="space-y-6">
      <StudentCourseTabs courseId={courseId} title={course.title} active="bewertungen" />
      <CourseProgressPage params={Promise.resolve({ courseId })} embedded />
    </div>
  );
}
