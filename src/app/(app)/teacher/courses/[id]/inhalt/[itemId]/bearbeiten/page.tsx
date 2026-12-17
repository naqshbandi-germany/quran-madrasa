import { notFound } from "next/navigation";

import { ContentForm } from "@/components/course-content/content-form";
import { ItemFields } from "@/components/course-content/item-fields";
import { PageHeader } from "@/components/page-header";
import { showsContent } from "@/lib/course-content-access";
import { updateItem } from "@/lib/course-content-actions";
import { getContentSettings, ITEM_TYPE_LABELS, sectionOptions } from "@/lib/course-content";
import { blobUploadConfig, fileChoices } from "@/lib/course-files";
import { requireManagedCourse } from "@/lib/course-manage";
import { prisma } from "@/lib/prisma";
import { toZonedInputValue } from "@/lib/schedule-time";
import { resolveViewTimeZone } from "@/lib/view-time-zone";

export const dynamic = "force-dynamic";

export default async function EditItemPage({ params }: { params: Promise<{ id: string; itemId: string }> }) {
  const { id, itemId } = await params;
  const { course, session } = await requireManagedCourse(id);
  if (!showsContent((await getContentSettings(id)).mode, "staff")) notFound();
  const item = await prisma.courseItem.findFirst({
    where: { id: itemId, courseId: id },
    include: { files: { orderBy: { position: "asc" }, select: { courseFileId: true } } },
  });
  if (!item) notFound();
  const [sections, { timeZone }] = await Promise.all([sectionOptions(id), resolveViewTimeZone(session.user.id)]);

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title={`${ITEM_TYPE_LABELS[item.type]} bearbeiten`} />
      <ContentForm action={updateItem} successHref={`/teacher/courses/${id}?bearbeiten=1#inhalt-${item.id}`} className="space-y-5" blob={blobUploadConfig(session.user.id)}>
        <input type="hidden" name="courseId" value={course.id} />
        <input type="hidden" name="itemId" value={item.id} />
        <ItemFields
          type={item.type}
          sections={sections}
          values={{
            title: item.type === "TEXT" && item.title === "Textfeld" ? "" : item.title,
            body: item.body,
            url: item.url,
            sectionId: item.sectionId,
            isHidden: item.isHidden,
            availableFrom: item.availableFrom ? toZonedInputValue(item.availableFrom, timeZone) : "",
          }}
          submitLabel="Speichern und zur Kursseite"
          files={
            item.type === "FILE" || item.type === "FOLDER"
              ? await fileChoices(id, session.user.id, item.files.map((f) => f.courseFileId))
              : undefined
          }
        />
      </ContentForm>
    </div>
  );
}
