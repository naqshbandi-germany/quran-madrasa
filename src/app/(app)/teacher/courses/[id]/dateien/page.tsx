import Link from "next/link";
import { notFound } from "next/navigation";

import { ConfirmButton } from "@/components/confirm-button";
import { ROW_ACTION_DANGER } from "@/components/row-action";
import { showsContent } from "@/lib/course-content-access";
import { deleteCourseFile } from "@/lib/course-content-actions";
import { getContentSettings } from "@/lib/course-content";
import { FILE_KIND_LABELS, fileKindOf } from "@/lib/course-media";
import { requireManagedCourse } from "@/lib/course-manage";
import { formatBytes } from "@/lib/media";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

// "Mehr › Kursdateien": alle Dateien, die dem Kurs gehoeren (Entscheidung E4), mit den Inhalten,
// in denen sie stehen. Loeschen nur, wenn kein Inhalt sie mehr nutzt.
export default async function CourseFilesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ hinweis?: string; fehler?: string }>;
}) {
  const { id } = await params;
  const { course } = await requireManagedCourse(id);
  if (!showsContent((await getContentSettings(id)).mode, "staff")) notFound();
  const { hinweis, fehler } = await searchParams;
  const files = await prisma.courseFile.findMany({
    where: { courseId: id },
    orderBy: { createdAt: "desc" },
    include: {
      storedFile: { select: { mimeType: true, sizeBytes: true } },
      items: { include: { item: { select: { id: true, title: true } } } },
    },
  });
  const base = `/teacher/courses/${id}`;
  const total = files.reduce((sum, f) => sum + f.storedFile.sizeBytes, 0);

  return (
    <div className="space-y-4">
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
      <div>
        <h1 className="text-2xl font-bold text-azure-800">Kursdateien</h1>
        <p className="mt-1 text-sm text-brand-600">
          Dateien gehören dem Kurs und bleiben bei einem Lehrkraftwechsel oder beim Löschen in der Mediathek erhalten. Hinzufügen über
          „+ Aktivität oder Material hinzufügen“ › Datei oder Verzeichnis. {files.length > 0 && `${files.length} Dateien, ${formatBytes(total)}.`}
        </p>
      </div>
      {files.length === 0 ? (
        <p className="text-sm text-brand-700">Noch keine Dateien im Kurs.</p>
      ) : (
        <div className="overflow-x-auto border border-gold-400/40 bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-brand-50 text-left">
              <tr>
                <th scope="col" className="px-3 py-2 font-semibold text-azure-800">
                  Datei
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  Art
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  Größe
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  Verwendet in
                </th>
                <th scope="col" className="px-3 py-2">
                  <span className="sr-only">Aktionen</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {files.map((f) => (
                <tr key={f.id} className="border-t border-brand-100 align-top">
                  <td className="px-3 py-2">
                    <span className="font-medium text-brand-900" dir="auto">
                      {f.title}
                    </span>
                    <span className="block text-xs text-brand-600">{f.fileName}</span>
                  </td>
                  <td className="px-3 py-2">{FILE_KIND_LABELS[fileKindOf(f.storedFile.mimeType)]}</td>
                  <td className="whitespace-nowrap px-3 py-2">{formatBytes(f.storedFile.sizeBytes)}</td>
                  <td className="px-3 py-2">
                    {f.items.length === 0 ? (
                      <span className="text-brand-500">nirgends</span>
                    ) : (
                      <ul>
                        {f.items.map(({ item }) => (
                          <li key={item.id}>
                            <Link href={`${base}/inhalt/${item.id}`} className="text-azure-800 underline" dir="auto">
                              {item.title}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {f.items.length === 0 && (
                      <form action={deleteCourseFile}>
                        <input type="hidden" name="courseId" value={course.id} />
                        <input type="hidden" name="courseFileId" value={f.id} />
                        <ConfirmButton message={`„${f.title}“ aus dem Kurs löschen?`} className={ROW_ACTION_DANGER}>
                          Löschen
                        </ConfirmButton>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
