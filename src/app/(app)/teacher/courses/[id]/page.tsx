import Link from "next/link";

import CourseParticipantsPage from "./participants-view";
import { CourseContentView } from "@/components/course-content/course-content-view";
import { showsContent } from "@/lib/course-content-access";
import { setCourseFormat } from "@/lib/course-content-actions";
import { ensureGeneralSection, getContentSettings, loadCourseContent } from "@/lib/course-content";
import { requireManagedCourse } from "@/lib/course-manage";
import { prisma } from "@/lib/prisma";
import { resolveViewTimeZone } from "@/lib/view-time-zone";

export const dynamic = "force-dynamic";

// Einstieg in die Kursverwaltung. Schalter Aus: Reiter "Teilnehmer" wie bisher. Schalter Team
// oder An: die Kursseite im neuen Kursaufbau (docs/plan-kursaufbau.md), Teilnehmer unter
// /teilnehmer. Bearbeitungsmodus ueber ?bearbeiten=1 (Schalter oben rechts).
export default async function CoursePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ bearbeiten?: string }>;
}) {
  const { id } = await params;
  const { course, session } = await requireManagedCourse(id);
  const settings = await getContentSettings(id);
  if (!showsContent(settings.mode, "staff")) return <CourseParticipantsPage params={params} />;

  const edit = (await searchParams).bearbeiten === "1";
  await ensureGeneralSection(id);
  const now = new Date();
  const [sections, { timeZone }, upcomingSessions] = await Promise.all([
    loadCourseContent(id, "staff", now),
    resolveViewTimeZone(session.user.id),
    prisma.classSession.findMany({
      where: { courseId: id, cancelledAt: null, startsAt: { gte: now } },
      orderBy: { startsAt: "asc" },
      take: 3,
      select: { id: true, title: true, startsAt: true },
    }),
  ]);
  const base = `/teacher/courses/${id}`;
  const empty = sections.length <= 1 && sections.every((s) => s.items.length === 0 && s.children.length === 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-brand-700">
          {settings.mode === "TEAM"
            ? "Nur du und die Admins sehen diese Kursseite. Teilnehmer sehen sie erst, wenn der Schalter auf „An“ steht."
            : "Teilnehmer sehen diese Kursseite in ihrem Bereich."}
        </p>
        <Link
          href={edit ? base : `${base}?bearbeiten=1`}
          role="switch"
          aria-checked={edit}
          className="flex min-h-11 items-center gap-2 text-sm font-semibold text-azure-800"
        >
          <span className={`relative h-6 w-10 rounded-full transition ${edit ? "bg-green-700" : "bg-brand-400"}`}>
            <span className={`absolute top-1 h-4 w-4 rounded-full bg-white transition-all ${edit ? "left-5" : "left-1"}`} />
          </span>
          Bearbeitungsmodus
        </Link>
      </div>

      {edit && empty && (
        <section className="border border-gold-400/60 bg-gold-200/30 p-4">
          <h2 className="font-semibold text-azure-800">Wie soll der Kurs gegliedert sein?</h2>
          <p className="mt-1 text-sm text-brand-700">
            Themen: Abschnitte frei benannt, z. B. nach Suren oder Tadschwid-Regeln. Wochen: ein Abschnitt pro Woche ab Kursbeginn, mit
            Datum im Titel. Später unter „Einstellungen“ umstellbar, die Inhalte bleiben erhalten.
          </p>
          <form action={setCourseFormat} className="mt-3 flex flex-wrap gap-2">
            <input type="hidden" name="courseId" value={course.id} />
            <input type="hidden" name="back" value="kurs" />
            {(["TOPICS", "WEEKS"] as const).map((f) => (
              <button
                key={f}
                name="format"
                value={f}
                aria-pressed={settings.format === f}
                className="border border-azure-800 px-4 py-2 text-sm font-semibold text-azure-800 aria-pressed:bg-azure-800 aria-pressed:text-white"
              >
                {f === "TOPICS" ? "Themen" : "Wochen"}
              </button>
            ))}
          </form>
        </section>
      )}

      <CourseContentView
        courseId={course.id}
        sections={sections}
        staff
        edit={edit}
        itemBase={`${base}/inhalt`}
        timeZone={timeZone}
        upcomingSessions={upcomingSessions}
        now={now}
      />
    </div>
  );
}
