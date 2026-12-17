import Link from "next/link";
import { notFound } from "next/navigation";

import { showsContent } from "@/lib/course-content-access";
import { getContentSettings } from "@/lib/course-content";
import { nameWithMuslimName, requireManagedCourse } from "@/lib/course-manage";
import { prisma } from "@/lib/prisma";
import { formatZonedDateTime } from "@/lib/schedule-time";
import { ATTENDANCE_LABELS, formatSurahPosition, TAJWEED_LABELS } from "@/lib/surahs";
import { resolveViewTimeZone } from "@/lib/view-time-zone";

export const dynamic = "force-dynamic";

// Reiter "Bewertungen" (wie die Bewertungsuebersicht in Moodle): eine Zeile pro Teilnehmer,
// eine Spalte pro vergangener Stunde, darin Anwesenheit, Stand und Tadschwid aus "Stunde
// auswerten". In Phase 1 nur Anzeige der vorhandenen Daten; Aufgaben und Tests kommen spaeter.
export default async function GradesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session } = await requireManagedCourse(id);
  if (!showsContent((await getContentSettings(id)).mode, "staff")) notFound();
  const now = new Date();
  const [enrollments, sessions, { timeZone }] = await Promise.all([
    prisma.enrollment.findMany({ where: { courseId: id }, include: { participant: true }, orderBy: { participant: { name: "asc" } } }),
    prisma.classSession.findMany({
      where: { courseId: id, cancelledAt: null, startsAt: { lt: now } },
      orderBy: { startsAt: "desc" },
      take: 12,
      include: { evaluations: true },
    }),
    resolveViewTimeZone(session.user.id),
  ]);
  const base = `/teacher/courses/${id}`;

  if (sessions.length === 0 || enrollments.length === 0) {
    return <p className="text-sm text-brand-700">Noch keine ausgewerteten Stunden. Bewertungen entstehen unter „Mehr › Termine und Sitzungen“ bei „Stunde auswerten“.</p>;
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-brand-700">Die letzten {sessions.length} Stunden. Ein Klick auf das Datum öffnet „Stunde auswerten“.</p>
      <div className="overflow-x-auto border border-gold-400/40 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-brand-50 text-left">
            <tr>
              <th scope="col" className="sticky left-0 bg-brand-50 px-3 py-2 font-semibold text-azure-800">
                Teilnehmer
              </th>
              {sessions.map((s) => (
                <th key={s.id} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold">
                  <Link href={`${base}/sitzungen/${s.id}`} className="text-azure-800 underline">
                    {formatZonedDateTime(s.startsAt, timeZone).split(",")[0]}
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {enrollments.map(({ participant: p }) => (
              <tr key={p.id} className="border-t border-brand-100 align-top">
                <th scope="row" className="sticky left-0 whitespace-nowrap bg-white px-3 py-2 text-left font-medium text-brand-900">
                  {nameWithMuslimName(p)}
                </th>
                {sessions.map((s) => {
                  const e = s.evaluations.find((ev) => ev.participantId === p.id);
                  return (
                    <td key={s.id} className="min-w-32 px-3 py-2 text-brand-800">
                      {!e ? (
                        <span className="text-brand-400">–</span>
                      ) : (
                        <>
                          {e.attendance && <span className={e.attendance === "ABSENT" ? "text-red-800" : ""}>{ATTENDANCE_LABELS[e.attendance]}</span>}
                          {e.surah && <span className="block text-xs">{formatSurahPosition(e.surah, e.ayah)}</span>}
                          {e.tajweedRating && <span className="block text-xs text-brand-600">Tadschwid: {TAJWEED_LABELS[e.tajweedRating]}</span>}
                        </>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
