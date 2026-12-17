import type { CourseFormat, CourseItem, CourseSection } from "@prisma/client";

import { canSeeItem, canSeeSection, isUpcomingSection, modeOf, type ContentMode, type Viewer } from "@/lib/course-content-access";
import { prisma } from "@/lib/prisma";

// Laden und Sortieren des Kursaufbaus (Abschnitte, Unterabschnitte, Inhalte). Wer was sieht,
// entscheidet src/lib/course-content-access.ts; diese Datei filtert nur danach.

export type SectionNode = CourseSection & {
  items: CourseItem[];
  children: (CourseSection & { items: CourseItem[] })[];
  // Fuer Teilnehmer: sichtbar, aber erst spaeter freigegeben ("Nicht verfügbar, bis …")
  upcoming: boolean;
};

export const GENERAL_TITLE = "Allgemein";

export async function getContentSettings(courseId: string): Promise<{ mode: ContentMode; format: CourseFormat }> {
  const settings = await prisma.courseContentSettings.findUnique({ where: { courseId } });
  return { mode: modeOf(settings), format: settings?.format ?? "TOPICS" };
}

// Der Abschnitt "Allgemein" steht immer oben (wie in Moodle): Er ist der erste Abschnitt der
// obersten Ebene und laesst sich weder loeschen noch verschieben noch verbergen.
export function isGeneralSection(section: { parentId: string | null; position: number }, firstTopLevelId: string | null, id: string) {
  return section.parentId === null && id === firstTopLevelId;
}

export async function ensureGeneralSection(courseId: string) {
  const exists = await prisma.courseSection.findFirst({ where: { courseId, parentId: null }, select: { id: true } });
  if (exists) return;
  await prisma.courseSection.create({ data: { courseId, title: GENERAL_TITLE, position: 0 } });
}

const byPosition = (a: { position: number; createdAt: Date }, b: { position: number; createdAt: Date }) =>
  a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime();

// Ganzer Kursaufbau eines Kurses, gefiltert fuer die Person, die ihn ansieht.
export async function loadCourseContent(courseId: string, viewer: Viewer, now = new Date()): Promise<SectionNode[]> {
  const [sections, items] = await Promise.all([
    prisma.courseSection.findMany({ where: { courseId } }),
    prisma.courseItem.findMany({ where: { courseId } }),
  ]);
  const itemsOf = (sectionId: string) => items.filter((i) => i.sectionId === sectionId).sort(byPosition);
  const top = sections.filter((s) => s.parentId === null).sort(byPosition);

  const result: SectionNode[] = [];
  for (const section of top) {
    const upcoming = isUpcomingSection(viewer, section, now);
    if (!upcoming && !canSeeSection(viewer, section, now)) continue;
    const children = sections
      .filter((c) => c.parentId === section.id)
      .sort(byPosition)
      .filter((c) => canSeeSection(viewer, c, now, section))
      .map((c) => ({ ...c, items: itemsOf(c.id).filter((i) => canSeeItem(viewer, i, c, now, section)) }));
    result.push({
      ...section,
      upcoming,
      // Noch nicht freigegebene Abschnitte zeigen nur ihren Titel.
      items: upcoming ? [] : itemsOf(section.id).filter((i) => canSeeItem(viewer, i, section, now)),
      children: upcoming ? [] : children,
    });
  }
  return result;
}

// Ein Inhalt mit Abschnitt, falls die Person ihn sehen darf (sonst null).
export async function loadVisibleItem(courseId: string, itemId: string, viewer: Viewer, now = new Date()) {
  const item = await prisma.courseItem.findFirst({
    where: { id: itemId, courseId },
    include: {
      section: { include: { parent: true } },
      // Dateien ohne Inhalt (data) laden, nur Typ und Groesse
      files: {
        orderBy: { position: "asc" },
        include: { courseFile: { select: { id: true, title: true, fileName: true, storedFile: { select: { mimeType: true, sizeBytes: true } } } } },
      },
    },
  });
  if (!item) return null;
  if (!canSeeItem(viewer, item, item.section, now, item.section.parent)) return null;
  return item;
}

// Wochenformat: Woche n (ab 1) beginnt am Kursbeginn + (n-1) Wochen, ohne Kursbeginn ab heute.
export function weekRange(startsOn: Date | null, week: number, now = new Date()) {
  const base = startsOn ?? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(base.getTime() + (week - 1) * 7 * 86_400_000);
  const end = new Date(start.getTime() + 6 * 86_400_000);
  const f = new Intl.DateTimeFormat("de-DE", { timeZone: "UTC", day: "2-digit", month: "2-digit" });
  return `${f.format(start)} – ${f.format(end)}`;
}

export function defaultSectionTitle(format: CourseFormat, startsOn: Date | null, weekNumber: number) {
  return format === "WEEKS" ? `Woche ${weekNumber} · ${weekRange(startsOn, weekNumber)}` : `Thema ${weekNumber}`;
}

export const ITEM_TYPE_LABELS = {
  PAGE: "Textseite",
  TEXT: "Text- und Medienfeld",
  LINK: "Link",
  FILE: "Datei",
  FOLDER: "Verzeichnis",
  VIDEO: "Video (YouTube/Vimeo)",
} as const;

// Auswahlliste "Abschnitt" in den Formularen: oberste Ebene, Unterabschnitte eingerueckt.
export async function sectionOptions(courseId: string) {
  const sections = await prisma.courseSection.findMany({ where: { courseId } });
  const top = sections.filter((s) => s.parentId === null).sort(byPosition);
  return top.flatMap((s) => [
    { id: s.id, label: s.title },
    ...sections
      .filter((c) => c.parentId === s.id)
      .sort(byPosition)
      .map((c) => ({ id: c.id, label: `— ${c.title}` })),
  ]);
}

// Teilnehmer-Sicht: Darf das Konto die Kursseite sehen? Nur bei Schalter "An" und wenn ein
// eigener Teilnehmer (selbst, Kind, ...) im Kurs eingeschrieben ist.
export async function participantCourseAccess(courseId: string, userId: string) {
  const [course, settings, enrolled] = await Promise.all([
    prisma.course.findUnique({ where: { id: courseId }, select: { id: true, title: true } }),
    getContentSettings(courseId),
    prisma.enrollment.count({ where: { courseId, participant: { ownerId: userId } } }),
  ]);
  return { course, mode: settings.mode, enrolled: enrolled > 0 };
}
