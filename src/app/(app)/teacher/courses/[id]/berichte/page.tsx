import { notFound } from "next/navigation";

import { showsContent } from "@/lib/course-content-access";
import { getContentSettings } from "@/lib/course-content";
import { nameWithMuslimName, requireManagedCourse } from "@/lib/course-manage";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

// Reiter "Berichte": Kennzahlen aus vorhandenen Daten (Anwesenheit, Hoerproben, Feedback zur
// Stunde). Feedback nur als Durchschnitt, ohne Namen (wie bisher fuer Lehrkraefte).
export default async function ReportsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireManagedCourse(id);
  if (!showsContent((await getContentSettings(id)).mode, "staff")) notFound();
  const now = new Date();
  const [enrollments, pastSessions, evaluations, samples, feedback, items] = await Promise.all([
    prisma.enrollment.findMany({ where: { courseId: id }, include: { participant: true }, orderBy: { participant: { name: "asc" } } }),
    prisma.classSession.count({ where: { courseId: id, cancelledAt: null, startsAt: { lt: now } } }),
    prisma.sessionEvaluation.findMany({ where: { session: { courseId: id } }, select: { participantId: true, attendance: true } }),
    prisma.readingSample.groupBy({ by: ["participantId"], where: { courseId: id }, _count: { _all: true } }),
    prisma.sessionFeedback.aggregate({
      where: { session: { courseId: id }, answeredAt: { not: null } },
      _avg: { contentRating: true, techRating: true },
      _count: { _all: true },
    }),
    prisma.courseItem.count({ where: { courseId: id } }),
  ]);
  const stars = (v: number | null) => (v == null ? "–" : `${v.toFixed(1).replace(".", ",")} von 5`);
  const tile = "border border-gold-400/40 bg-white p-4";

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className={tile}>
          <p className="text-sm text-brand-600">Teilnehmer</p>
          <p className="text-2xl font-bold text-azure-800">{enrollments.length}</p>
        </div>
        <div className={tile}>
          <p className="text-sm text-brand-600">Stattgefundene Stunden</p>
          <p className="text-2xl font-bold text-azure-800">{pastSessions}</p>
        </div>
        <div className={tile}>
          <p className="text-sm text-brand-600">Feedback Inhalt / Technik</p>
          <p className="text-lg font-bold text-azure-800">
            {stars(feedback._avg.contentRating)} · {stars(feedback._avg.techRating)}
          </p>
          <p className="text-xs text-brand-600">{feedback._count._all} Antworten</p>
        </div>
        <div className={tile}>
          <p className="text-sm text-brand-600">Inhalte im Kursaufbau</p>
          <p className="text-2xl font-bold text-azure-800">{items}</p>
        </div>
      </div>

      <div className="overflow-x-auto border border-gold-400/40 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-brand-50 text-left">
            <tr>
              <th scope="col" className="px-3 py-2 font-semibold text-azure-800">
                Teilnehmer
              </th>
              <th scope="col" className="px-3 py-2 font-semibold">
                Anwesend
              </th>
              <th scope="col" className="px-3 py-2 font-semibold">
                Entschuldigt
              </th>
              <th scope="col" className="px-3 py-2 font-semibold">
                Gefehlt
              </th>
              <th scope="col" className="px-3 py-2 font-semibold">
                Hörproben
              </th>
            </tr>
          </thead>
          <tbody>
            {enrollments.map(({ participant: p }) => {
              const own = evaluations.filter((e) => e.participantId === p.id);
              const count = (status: string) => own.filter((e) => e.attendance === status).length;
              return (
                <tr key={p.id} className="border-t border-brand-100">
                  <th scope="row" className="px-3 py-2 text-left font-medium text-brand-900">
                    {nameWithMuslimName(p)}
                  </th>
                  <td className="px-3 py-2">{count("PRESENT")}</td>
                  <td className="px-3 py-2">{count("EXCUSED")}</td>
                  <td className="px-3 py-2">{count("ABSENT")}</td>
                  <td className="px-3 py-2">{samples.find((s) => s.participantId === p.id)?._count._all ?? 0}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
