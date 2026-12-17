import Link from "next/link";
import { notFound } from "next/navigation";

import { ItemDetail } from "@/components/course-content/item-detail";
import { showsContent } from "@/lib/course-content-access";
import { getContentSettings, ITEM_TYPE_LABELS, loadVisibleItem } from "@/lib/course-content";
import { requireManagedCourse } from "@/lib/course-manage";

export const dynamic = "force-dynamic";

// Einzelansicht eines Inhalts (Textseite, Link), wie die Teilnehmer sie sehen.
export default async function ItemPage({ params }: { params: Promise<{ id: string; itemId: string }> }) {
  const { id, itemId } = await params;
  await requireManagedCourse(id);
  if (!showsContent((await getContentSettings(id)).mode, "staff")) notFound();
  const item = await loadVisibleItem(id, itemId, "staff");
  if (!item) notFound();
  const base = `/teacher/courses/${id}`;

  return (
    <article className="max-w-4xl space-y-4">
      <p className="text-sm text-brand-600">
        <Link href={`${base}#abschnitt-${item.sectionId}`} className="underline">
          {item.section.parent ? `${item.section.parent.title} › ` : ""}
          {item.section.title}
        </Link>{" "}
        · {ITEM_TYPE_LABELS[item.type]}
        {item.isHidden && <span className="ml-2 bg-red-50 px-2 py-0.5 text-xs text-red-800">Für Teilnehmer verborgen</span>}
      </p>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-2xl font-bold text-azure-800" dir="auto">
          {item.title}
        </h1>
        <Link href={`${base}/inhalt/${item.id}/bearbeiten`} className="btn-primary whitespace-nowrap px-4 py-2 text-sm">
          Bearbeiten
        </Link>
      </div>
      <ItemDetail item={item} />
    </article>
  );
}
