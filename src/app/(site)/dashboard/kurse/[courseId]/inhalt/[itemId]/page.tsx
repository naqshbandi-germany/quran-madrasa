import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { auth } from "@/auth";
import { RichText } from "@/components/rich-text";
import { showsContent } from "@/lib/course-content-access";
import { loadVisibleItem, participantCourseAccess } from "@/lib/course-content";

export const dynamic = "force-dynamic";

// Einzelansicht einer Textseite bzw. eines Links fuer Teilnehmer (nur bei Schalter "An").
export default async function StudentItemPage({ params }: { params: Promise<{ courseId: string; itemId: string }> }) {
  const session = await auth();
  if (!session) redirect("/auth/signin");
  const { courseId, itemId } = await params;
  const { course, mode, enrolled } = await participantCourseAccess(courseId, session.user.id);
  if (!course || !enrolled || !showsContent(mode, "participant")) notFound();
  const item = await loadVisibleItem(courseId, itemId, "participant");
  if (!item || item.type === "TEXT") notFound();

  return (
    <article className="space-y-4">
      <p className="text-sm text-brand-600">
        <Link href={`/dashboard/kurse/${courseId}`} className="underline">
          {course.title}
        </Link>
        {" › "}
        <Link href={`/dashboard/kurse/${courseId}#abschnitt-${item.sectionId}`} className="underline" dir="auto">
          {item.section.title}
        </Link>
      </p>
      <h1 className="text-2xl font-bold text-azure-800" dir="auto">
        {item.title}
      </h1>
      {item.type === "LINK" && item.url && (
        <p>
          <a href={item.url} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold text-azure-800 underline">
            Webseite öffnen ↗
          </a>
        </p>
      )}
      {item.body && (
        <div className="border border-gold-400/40 bg-white p-4 sm:p-6">
          <RichText value={item.body} />
        </div>
      )}
    </article>
  );
}
