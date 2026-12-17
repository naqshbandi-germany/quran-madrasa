import { notFound } from "next/navigation";

import { ContentForm } from "@/components/course-content/content-form";
import { DateTimeField } from "@/components/date-time-fields";
import { PageHeader } from "@/components/page-header";
import { RichTextEditor } from "@/components/rich-text-editor";
import { SubmitButton } from "@/components/submit-button";
import { showsContent } from "@/lib/course-content-access";
import { updateSection } from "@/lib/course-content-actions";
import { getContentSettings } from "@/lib/course-content";
import { requireManagedCourse } from "@/lib/course-manage";
import { prisma } from "@/lib/prisma";
import { toZonedInputValue } from "@/lib/schedule-time";
import { resolveViewTimeZone } from "@/lib/view-time-zone";

export const dynamic = "force-dynamic";

const INPUT = "mt-1 w-full border border-brand-300 bg-white px-3 py-2";
const LABEL = "block text-sm font-medium text-brand-800";

// Abschnitt bearbeiten: Titel, Einleitung, verbergen, ab Datum freigeben, Oberabschnitt.
// "Allgemein" (erster Abschnitt) hat nur die Einleitung.
export default async function EditSectionPage({ params }: { params: Promise<{ id: string; sectionId: string }> }) {
  const { id, sectionId } = await params;
  const { course, session } = await requireManagedCourse(id);
  if (!showsContent((await getContentSettings(id)).mode, "staff")) notFound();
  const [section, top, { timeZone }] = await Promise.all([
    prisma.courseSection.findFirst({ where: { id: sectionId, courseId: id }, include: { _count: { select: { children: true } } } }),
    prisma.courseSection.findMany({ where: { courseId: id, parentId: null }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] }),
    resolveViewTimeZone(session.user.id),
  ]);
  if (!section) notFound();
  const general = top[0]?.id === section.id;
  // Moegliche Oberabschnitte: oberste Ebene ausser "Allgemein" und dem Abschnitt selbst.
  const parents = top.slice(1).filter((s) => s.id !== section.id);
  const canNest = !general && section._count.children === 0;

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title={general ? "Einleitung bearbeiten" : "Abschnitt bearbeiten"} description={general ? "Der Abschnitt „Allgemein“ steht immer oben." : undefined} />
      <ContentForm action={updateSection} successHref={`/teacher/courses/${id}?bearbeiten=1#abschnitt-${section.id}`} className="space-y-5">
        <input type="hidden" name="courseId" value={course.id} />
        <input type="hidden" name="sectionId" value={section.id} />
        {general ? (
          <input type="hidden" name="title" value={section.title} />
        ) : (
          <div>
            <label htmlFor="section-title" className={LABEL}>
              Titel
            </label>
            <input id="section-title" name="title" defaultValue={section.title} maxLength={200} dir="auto" required className={INPUT} />
          </div>
        )}
        <div>
          <label htmlFor="section-summary" className={LABEL}>
            Einleitung (optional, steht über den Inhalten)
          </label>
          <RichTextEditor id="section-summary" name="summary" label="Einleitung" defaultValue={section.summary} minHeight="8rem" />
        </div>
        {!general && (
          <>
            <div className="grid gap-5 sm:grid-cols-2">
              {canNest && (
                <div>
                  <label htmlFor="section-parent" className={LABEL}>
                    Gehört zu
                  </label>
                  <select id="section-parent" name="parentId" defaultValue={section.parentId ?? ""} className={INPUT}>
                    <option value="">Eigener Abschnitt (oberste Ebene)</option>
                    {parents.map((p) => (
                      <option key={p.id} value={p.id}>
                        Unterabschnitt von „{p.title}“
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <span className={LABEL} id="section-from-label">
                  Erst ab diesem Zeitpunkt freigeben (optional)
                </span>
                <DateTimeField
                  name="availableFrom"
                  idPrefix="section-from"
                  describedBy="section-from-label"
                  defaultValue={section.availableFrom ? toZonedInputValue(section.availableFrom, timeZone) : ""}
                />
                <p className="mt-1 text-xs text-brand-600">Bis dahin sehen Teilnehmer nur den Titel.</p>
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm text-brand-800">
              <input type="checkbox" name="isHidden" defaultChecked={section.isHidden} className="h-4 w-4" />
              Für Teilnehmer verbergen
            </label>
          </>
        )}
        <SubmitButton>Speichern und zur Kursseite</SubmitButton>
      </ContentForm>
    </div>
  );
}
