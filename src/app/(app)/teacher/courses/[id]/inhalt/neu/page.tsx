import Link from "next/link";
import { notFound } from "next/navigation";

import { ContentForm } from "@/components/course-content/content-form";
import { ItemFields } from "@/components/course-content/item-fields";
import { PageHeader } from "@/components/page-header";
import { showsContent } from "@/lib/course-content-access";
import { createItem } from "@/lib/course-content-actions";
import { getContentSettings, ITEM_TYPE_LABELS, sectionOptions } from "@/lib/course-content";
import { blobUploadConfig, fileChoices } from "@/lib/course-files";
import { requireManagedCourse } from "@/lib/course-manage";

export const dynamic = "force-dynamic";

// Auswahl "Aktivität oder Material hinzufügen" wie in Moodle (Reiter Alle/Aktivitäten/
// Arbeitsmaterial) und danach das Formular fuer den gewaehlten Typ. In Phase 1 gibt es nur
// Arbeitsmaterial; die Aktivitaeten folgen in spaeteren Phasen und stehen ausgegraut da.

const MATERIAL = [
  { type: "PAGE", text: "Eine Seite mit formatiertem Text, z. B. eine Erklärung oder Übersetzung." },
  { type: "TEXT", text: "Text, der direkt auf der Kursseite steht, z. B. ein Hinweis oder eine Überschrift." },
  { type: "LINK", text: "Verweis auf eine Webseite, z. B. eine Quran-App." },
  { type: "FILE", text: "PDF, Bild, Audio, Video oder Dokument; mit Vorschau bzw. Player." },
  { type: "FOLDER", text: "Mehrere Dateien zusammen, z. B. alle Arbeitsblätter einer Sure." },
  { type: "VIDEO", text: "Video von YouTube oder Vimeo, lädt erst nach Klick." },
] as const;

const LATER = [
  { label: "Aufgabe", phase: 4, text: "Schüler laden eine Aufnahme oder Datei hoch." },
  { label: "Hörprobe", phase: 4, text: "Schüler nehmen eine Rezitation auf." },
  { label: "Test", phase: 5, text: "Fragen mit automatischer Auswertung." },
] as const;

const TABS = [
  { key: "alle", label: "Alle" },
  { key: "aktivitaeten", label: "Aktivitäten" },
  { key: "material", label: "Arbeitsmaterial" },
] as const;

export default async function NewItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ abschnitt?: string; typ?: string; reiter?: string }>;
}) {
  const { id } = await params;
  const { course, session } = await requireManagedCourse(id);
  if (!showsContent((await getContentSettings(id)).mode, "staff")) notFound();
  const sp = await searchParams;
  const sections = await sectionOptions(id);
  const sectionId = sections.some((s) => s.id === sp.abschnitt) ? sp.abschnitt! : sections[0]?.id;
  if (!sectionId) notFound();
  const base = `/teacher/courses/${id}`;
  const here = `${base}/inhalt/neu?abschnitt=${sectionId}`;
  const sectionLabel = sections.find((s) => s.id === sectionId)?.label.replace(/^— /, "");
  const type = MATERIAL.find((m) => m.type === sp.typ)?.type;

  if (type) {
    return (
      <div className="max-w-4xl space-y-6">
        <PageHeader title={`${ITEM_TYPE_LABELS[type]} hinzufügen`} description={`Im Abschnitt „${sectionLabel}“.`} />
        <ContentForm
          action={createItem}
          successHref={`${base}?bearbeiten=1#abschnitt-${sectionId}`}
          className="space-y-5"
          blob={blobUploadConfig(session.user.id)}
        >
          <input type="hidden" name="courseId" value={course.id} />
          <input type="hidden" name="type" value={type} />
          <ItemFields
            type={type}
            sections={sections}
            values={{ sectionId }}
            submitLabel="Speichern und zur Kursseite"
            files={type === "FILE" || type === "FOLDER" ? await fileChoices(id, session.user.id) : undefined}
          />
        </ContentForm>
        <Link href={here} className="text-sm text-azure-800 underline">
          Anderen Typ wählen
        </Link>
      </div>
    );
  }

  const tab = TABS.find((t) => t.key === sp.reiter)?.key ?? "alle";
  const card = "flex min-h-28 flex-col gap-1 border p-4";
  return (
    <div className="space-y-6">
      <PageHeader title="Aktivität oder Material hinzufügen" description={`Im Abschnitt „${sectionLabel}“.`} />
      <nav aria-label="Art" className="flex gap-1 border-b border-gold-400/50">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`${here}&reiter=${t.key}`}
            aria-current={tab === t.key ? "page" : undefined}
            className={`-mb-px border-b-[3px] px-4 py-2 text-sm font-semibold ${tab === t.key ? "border-gold-400 text-azure-800" : "border-transparent text-brand-700 hover:text-azure-800"}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tab !== "aktivitaeten" &&
          MATERIAL.map((m) => (
            <li key={m.type}>
              <Link href={`${here}&typ=${m.type}`} className={`${card} border-gold-400/60 bg-white hover:border-azure-800 hover:bg-brand-50`}>
                <span className="font-semibold text-azure-800">{ITEM_TYPE_LABELS[m.type]}</span>
                <span className="text-sm text-brand-700">{m.text}</span>
              </Link>
            </li>
          ))}
        {LATER.filter((l) => (tab === "alle" ? true : tab === "aktivitaeten" ? l.phase >= 4 : l.phase < 4)).map((l) => (
          <li key={l.label}>
            <div className={`${card} border-brand-200 bg-brand-50 text-brand-500`} aria-disabled="true">
              <span className="font-semibold">{l.label}</span>
              <span className="text-sm">{l.text}</span>
              <span className="mt-auto text-xs">Kommt später</span>
            </div>
          </li>
        ))}
      </ul>
      <Link href={`${base}?bearbeiten=1#abschnitt-${sectionId}`} className="text-sm text-azure-800 underline">
        Zurück zur Kursseite
      </Link>
    </div>
  );
}
