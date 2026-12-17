"use server";

import { CourseContentMode, CourseFormat, CourseItemType } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { auth } from "@/auth";
import type { ActionResult } from "@/lib/account-actions";
import { safeUrl } from "@/lib/course-content-access";
import { defaultSectionTitle, ensureGeneralSection, GENERAL_TITLE } from "@/lib/course-content";
import { countFileInputs, deleteCourseFile as removeCourseFile, readFileInputs, resolveCourseFiles, setItemFiles } from "@/lib/course-files";
import { parseVideoUrl } from "@/lib/course-media";
import { prisma } from "@/lib/prisma";
import { richTextForStorage } from "@/lib/rich-text";
import { parseZonedDateTime } from "@/lib/schedule-time";
import { resolveViewTimeZone } from "@/lib/view-time-zone";

// Server-Aktionen des Kursaufbaus (docs/plan-kursaufbau.md, Phase 1). Jede Aktion prueft auf dem
// Server: Lehrkraefte nur in ihren eigenen Kursen, Admins in allen. Den Schalter (Aus/Team/An)
// legen anfangs nur Admins um (Entscheidung E1). "Ansehen als" sperrt alle Aenderungen schon
// in src/proxy.ts.

async function requireCourseEditor(courseId: string) {
  const session = await auth();
  if (!session || (session.user.role !== "TEACHER" && session.user.role !== "ADMIN")) throw new Error("Nicht berechtigt.");
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) throw new Error("Kurs nicht gefunden.");
  const isAdmin = session.user.role === "ADMIN";
  if (!isAdmin && course.teacherId !== session.user.id) throw new Error("Nicht berechtigt.");
  return { session, course, isAdmin };
}

function text(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function base(courseId: string) {
  return `/teacher/courses/${courseId}`;
}

function revalidateContent(courseId: string) {
  revalidatePath(base(courseId), "layout");
  revalidatePath(`/dashboard/kurse/${courseId}`, "layout");
  revalidatePath("/dashboard");
}

// Zurueck auf die Kursseite im Bearbeitungsmodus, an die Stelle des Abschnitts.
function backToCourse(courseId: string, anchor?: string): never {
  redirect(`${base(courseId)}?bearbeiten=1${anchor ? `#${anchor}` : ""}`);
}

// "Ab Datum freigeben": Eingabe in der Zeitzone der Lehrkraft, gespeichert in UTC.
async function parseAvailableFrom(value: string, userId: string) {
  if (!value.trim()) return { ok: true as const, date: null };
  try {
    const { timeZone } = await resolveViewTimeZone(userId);
    return { ok: true as const, date: parseZonedDateTime(value.trim(), timeZone) };
  } catch {
    return { ok: false as const };
  }
}

// --- Schalter und Format -------------------------------------------------------------------

export async function setContentMode(formData: FormData) {
  const { course, isAdmin } = await requireCourseEditor(text(formData, "courseId"));
  if (!isAdmin) throw new Error("Den Kursaufbau schalten anfangs nur Admins um.");
  const mode = z.nativeEnum(CourseContentMode).parse(text(formData, "mode"));
  await prisma.courseContentSettings.upsert({
    where: { courseId: course.id },
    create: { courseId: course.id, mode },
    update: { mode },
  });
  if (mode !== "OFF") await ensureGeneralSection(course.id);
  revalidateContent(course.id);
}

export async function setCourseFormat(formData: FormData) {
  const { course } = await requireCourseEditor(text(formData, "courseId"));
  const format = z.nativeEnum(CourseFormat).parse(text(formData, "format"));
  await prisma.courseContentSettings.upsert({
    where: { courseId: course.id },
    create: { courseId: course.id, format },
    update: { format },
  });
  revalidateContent(course.id);
  const back = text(formData, "back");
  if (back === "kurs") backToCourse(course.id);
}

// --- Abschnitte ------------------------------------------------------------------------------

async function firstTopLevelId(courseId: string) {
  const first = await prisma.courseSection.findFirst({
    where: { courseId, parentId: null },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    select: { id: true },
  });
  return first?.id ?? null;
}

async function sectionOfCourse(courseId: string, sectionId: string) {
  const section = await prisma.courseSection.findFirst({ where: { id: sectionId, courseId } });
  if (!section) throw new Error("Abschnitt nicht gefunden.");
  return section;
}

export async function addSection(formData: FormData) {
  const { course } = await requireCourseEditor(text(formData, "courseId"));
  await ensureGeneralSection(course.id);
  const parentId = text(formData, "parentId") || null;
  if (parentId) {
    const parent = await sectionOfCourse(course.id, parentId);
    if (parent.parentId) throw new Error("Unterabschnitte gehen nur eine Ebene tief.");
  }
  const settings = await prisma.courseContentSettings.findUnique({ where: { courseId: course.id } });
  const siblings = await prisma.courseSection.findMany({ where: { courseId: course.id, parentId }, select: { position: true } });
  const position = siblings.reduce((max, s) => Math.max(max, s.position), 0) + 1;
  // Ohne "Allgemein" gezaehlt: der erste neue Abschnitt ist Woche 1 bzw. Thema 1.
  const number = parentId ? siblings.length + 1 : siblings.length;
  const title = parentId ? `Unterabschnitt ${number}` : defaultSectionTitle(settings?.format ?? "TOPICS", course.startsOn, number);
  const section = await prisma.courseSection.create({ data: { courseId: course.id, parentId, title, position } });
  revalidateContent(course.id);
  backToCourse(course.id, `abschnitt-${section.id}`);
}

const sectionSchema = z.object({
  title: z.string().trim().min(1, "Bitte gib einen Titel an.").max(200, "Der Titel ist zu lang."),
});

export async function updateSection(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const { course, session } = await requireCourseEditor(text(formData, "courseId"));
  const section = await sectionOfCourse(course.id, text(formData, "sectionId"));
  const general = section.id === (await firstTopLevelId(course.id));

  const parsed = sectionSchema.safeParse({ title: text(formData, "title") });
  if (!parsed.success) return { ok: false, errors: { title: parsed.error.issues[0].message } };
  const from = await parseAvailableFrom(general ? "" : text(formData, "availableFrom"), session.user.id);
  if (!from.ok) return { ok: false, errors: { availableFrom: "Bitte Datum und Uhrzeit vollständig angeben." } };

  // Oberabschnitt aendern: nur auf einen Abschnitt der obersten Ebene, nicht "Allgemein" selbst,
  // und nur, wenn der Abschnitt selbst keine Unterabschnitte hat (eine Ebene).
  let parentId = section.parentId;
  if (!general && formData.has("parentId")) {
    const wanted = text(formData, "parentId") || null;
    if (wanted !== section.parentId) {
      if (wanted) {
        const parent = await sectionOfCourse(course.id, wanted);
        const hasChildren = await prisma.courseSection.count({ where: { parentId: section.id } });
        if (parent.parentId || parent.id === section.id) return { ok: false, errors: { parentId: "Dieser Abschnitt geht nicht als Oberabschnitt." } };
        if (hasChildren) return { ok: false, errors: { parentId: "Ein Abschnitt mit eigenen Unterabschnitten kann nicht selbst Unterabschnitt werden." } };
      }
      parentId = wanted;
    }
  }
  const moved = parentId !== section.parentId;
  const position = moved
    ? (await prisma.courseSection.findMany({ where: { courseId: course.id, parentId }, select: { position: true } })).reduce(
        (max, s) => Math.max(max, s.position),
        0,
      ) + 1
    : section.position;

  await prisma.courseSection.update({
    where: { id: section.id },
    data: {
      title: general ? GENERAL_TITLE : parsed.data.title,
      summary: richTextForStorage(text(formData, "summary")),
      isHidden: general ? false : formData.get("isHidden") === "on",
      availableFrom: from.date,
      parentId,
      position,
    },
  });
  revalidateContent(course.id);
  return { ok: true, message: "Abschnitt gespeichert." };
}

// Nach oben / nach unten unter den Geschwistern. "Allgemein" bleibt immer oben.
export async function moveSection(formData: FormData) {
  const { course } = await requireCourseEditor(text(formData, "courseId"));
  const section = await sectionOfCourse(course.id, text(formData, "sectionId"));
  const direction = text(formData, "direction") === "up" ? -1 : 1;
  const generalId = await firstTopLevelId(course.id);
  const siblings = (
    await prisma.courseSection.findMany({ where: { courseId: course.id, parentId: section.parentId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] })
  ).filter((s) => s.id !== generalId);
  const index = siblings.findIndex((s) => s.id === section.id);
  const target = index + direction;
  if (index >= 0 && target >= 0 && target < siblings.length) {
    const reordered = [...siblings];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    await prisma.$transaction(reordered.map((s, i) => prisma.courseSection.update({ where: { id: s.id }, data: { position: i + 1 } })));
    revalidateContent(course.id);
  }
  backToCourse(course.id, `abschnitt-${section.id}`);
}

export async function toggleSectionHidden(formData: FormData) {
  const { course } = await requireCourseEditor(text(formData, "courseId"));
  const section = await sectionOfCourse(course.id, text(formData, "sectionId"));
  if (section.id === (await firstTopLevelId(course.id))) throw new Error("„Allgemein“ lässt sich nicht verbergen.");
  await prisma.courseSection.update({ where: { id: section.id }, data: { isHidden: !section.isHidden } });
  revalidateContent(course.id);
  backToCourse(course.id, `abschnitt-${section.id}`);
}

export async function deleteSection(formData: FormData) {
  const { course } = await requireCourseEditor(text(formData, "courseId"));
  const section = await sectionOfCourse(course.id, text(formData, "sectionId"));
  if (section.id === (await firstTopLevelId(course.id))) throw new Error("„Allgemein“ lässt sich nicht löschen.");
  // Unterabschnitte und Inhalte loeschen sich mit (onDelete: Cascade).
  await prisma.courseSection.delete({ where: { id: section.id } });
  revalidateContent(course.id);
  backToCourse(course.id);
}

// --- Inhalte -------------------------------------------------------------------------------

const ITEM_TYPES = [
  CourseItemType.PAGE,
  CourseItemType.TEXT,
  CourseItemType.LINK,
  CourseItemType.FILE,
  CourseItemType.FOLDER,
  CourseItemType.VIDEO,
] as const;
const HAS_FILES: CourseItemType[] = [CourseItemType.FILE, CourseItemType.FOLDER];

async function itemOfCourse(courseId: string, itemId: string) {
  const item = await prisma.courseItem.findFirst({ where: { id: itemId, courseId } });
  if (!item) throw new Error("Inhalt nicht gefunden.");
  return item;
}

type ItemInput = {
  title: string;
  body: string | null;
  url: string | null;
  isHidden: boolean;
  availableFrom: Date | null;
  sectionId: string;
};

// Gemeinsame Pruefung fuer Anlegen und Bearbeiten.
async function parseItem(formData: FormData, type: CourseItemType, courseId: string, userId: string): Promise<{ ok: true; data: ItemInput } | { ok: false; result: ActionResult }> {
  const errors: Record<string, string> = {};
  const body = richTextForStorage(text(formData, "body"));
  let title = text(formData, "title").trim().replace(/\s+/g, " ");
  // Ein Textfeld steht direkt auf der Kursseite; sein Titel dient nur der Verwaltung.
  if (type === "TEXT" && !title) title = "Textfeld";
  // Datei ohne Titel: spaeter der Titel der Datei (siehe applyFiles)
  if (!title && type !== "FILE") errors.title = "Bitte gib einen Titel an.";
  else if (title.length > 200) errors.title = "Der Titel ist zu lang.";
  if (type === "TEXT" && !body) errors.body = "Bitte schreib einen Text.";
  if (type === "PAGE" && !body) errors.body = "Die Textseite braucht einen Inhalt.";
  let url: string | null = null;
  if (type === "LINK") {
    const raw = text(formData, "url").trim();
    url = safeUrl(raw && !/^[a-z]+:/i.test(raw) ? `https://${raw}` : raw);
    if (!url) errors.url = "Bitte gib eine Adresse mit https:// an.";
  }
  if (type === "VIDEO") {
    const video = parseVideoUrl(text(formData, "url"));
    if (!video) errors.url = "Bitte gib einen Link zu einem Video auf YouTube oder Vimeo an.";
    // Originaladresse behalten (z. B. Startzeit ?t=30); eingebettet wird nur ueber parseVideoUrl
    else url = text(formData, "url").trim().slice(0, 500);
  }
  if (HAS_FILES.includes(type)) {
    const count = countFileInputs(readFileInputs(formData));
    if (type === "FILE" && count !== 1) errors.files = count === 0 ? "Bitte wähle eine Datei oder lade eine hoch." : "Bitte genau eine Datei wählen (für mehrere: Verzeichnis).";
    if (type === "FOLDER" && count === 0) errors.files = "Bitte wähle mindestens eine Datei oder lade welche hoch.";
  }
  const from = await parseAvailableFrom(text(formData, "availableFrom"), userId);
  if (!from.ok) errors.availableFrom = "Bitte Datum und Uhrzeit vollständig angeben.";
  const section = await prisma.courseSection.findFirst({ where: { id: text(formData, "sectionId"), courseId }, select: { id: true } });
  if (!section) errors.sectionId = "Bitte wähle einen Abschnitt.";
  if (Object.keys(errors).length || !from.ok || !section) {
    return { ok: false, result: { ok: false, message: "Bitte prüfe die markierten Felder.", errors } };
  }
  return {
    ok: true,
    data: { title, body, url, isHidden: formData.get("isHidden") === "on", availableFrom: from.date, sectionId: section.id },
  };
}

// Dateien eines Inhalts verarbeiten (nach allen anderen Pruefungen, damit nichts umsonst
// hochgeladen wird). Ein leerer Titel einer Datei wird zum Titel der Datei.
async function applyFiles(itemId: string, type: CourseItemType, courseId: string, user: { id: string; isAdmin: boolean }, formData: FormData) {
  if (!HAS_FILES.includes(type)) return null;
  const resolved = await resolveCourseFiles(courseId, user, readFileInputs(formData));
  if ("error" in resolved) return resolved.error;
  await setItemFiles(itemId, resolved.ids);
  if (type === "FILE" && !text(formData, "title").trim()) {
    const file = await prisma.courseFile.findUnique({ where: { id: resolved.ids[0] }, select: { title: true } });
    if (file) await prisma.courseItem.update({ where: { id: itemId }, data: { title: file.title } });
  }
  return null;
}

export async function createItem(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const { course, session } = await requireCourseEditor(text(formData, "courseId"));
  const { isAdmin } = await requireCourseEditor(course.id);
  const type = z.enum(ITEM_TYPES).parse(text(formData, "type"));
  const parsed = await parseItem(formData, type, course.id, session.user.id);
  if (!parsed.ok) return parsed.result;
  const last = await prisma.courseItem.findFirst({ where: { sectionId: parsed.data.sectionId }, orderBy: { position: "desc" }, select: { position: true } });
  const created = await prisma.courseItem.create({
    data: {
      ...parsed.data,
      title: parsed.data.title || "Datei",
      courseId: course.id,
      type,
      position: (last?.position ?? 0) + 1,
      // Textseite und Link koennen spaeter (Phase 3) "angesehen" bzw. abgehakt werden.
      completion: "NONE",
      createdById: session.user.id,
    },
  });
  const fileError = await applyFiles(created.id, type, course.id, { id: session.user.id, isAdmin }, formData);
  if (fileError) {
    // Inhalt ohne gueltige Dateien nicht stehen lassen (hochgeladene Dateien bleiben Kursdateien)
    await prisma.courseItem.delete({ where: { id: created.id } });
    return { ok: false, message: fileError, errors: { files: fileError } };
  }
  revalidateContent(course.id);
  // Kein redirect() hier: Das Formular (ActionForm) leitet nach Erfolg selbst zur Kursseite.
  return { ok: true, message: "Angelegt." };
}

export async function updateItem(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const { course, session, isAdmin } = await requireCourseEditor(text(formData, "courseId"));
  const item = await itemOfCourse(course.id, text(formData, "itemId"));
  const parsed = await parseItem(formData, item.type, course.id, session.user.id);
  if (!parsed.ok) return parsed.result;
  let position = item.position;
  // In einen anderen Abschnitt verschoben: dort ans Ende.
  if (parsed.data.sectionId !== item.sectionId) {
    const last = await prisma.courseItem.findFirst({ where: { sectionId: parsed.data.sectionId }, orderBy: { position: "desc" }, select: { position: true } });
    position = (last?.position ?? 0) + 1;
  }
  const fileError = await applyFiles(item.id, item.type, course.id, { id: session.user.id, isAdmin }, formData);
  if (fileError) return { ok: false, message: fileError, errors: { files: fileError } };
  await prisma.courseItem.update({
    where: { id: item.id },
    // leerer Titel einer Datei: den eben gesetzten Dateititel behalten
    data: { ...parsed.data, ...(parsed.data.title ? {} : { title: undefined }), position },
  });
  revalidateContent(course.id);
  return { ok: true, message: "Gespeichert." };
}

export async function moveItem(formData: FormData) {
  const { course } = await requireCourseEditor(text(formData, "courseId"));
  const item = await itemOfCourse(course.id, text(formData, "itemId"));
  const direction = text(formData, "direction") === "up" ? -1 : 1;
  const siblings = await prisma.courseItem.findMany({ where: { sectionId: item.sectionId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
  const index = siblings.findIndex((s) => s.id === item.id);
  const target = index + direction;
  if (target >= 0 && target < siblings.length) {
    const reordered = [...siblings];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    await prisma.$transaction(reordered.map((s, i) => prisma.courseItem.update({ where: { id: s.id }, data: { position: i + 1 } })));
    revalidateContent(course.id);
  }
  backToCourse(course.id, `inhalt-${item.id}`);
}

export async function toggleItemHidden(formData: FormData) {
  const { course } = await requireCourseEditor(text(formData, "courseId"));
  const item = await itemOfCourse(course.id, text(formData, "itemId"));
  await prisma.courseItem.update({ where: { id: item.id }, data: { isHidden: !item.isHidden } });
  revalidateContent(course.id);
  backToCourse(course.id, `inhalt-${item.id}`);
}

export async function deleteItem(formData: FormData) {
  const { course } = await requireCourseEditor(text(formData, "courseId"));
  const item = await itemOfCourse(course.id, text(formData, "itemId"));
  await prisma.courseItem.delete({ where: { id: item.id } });
  revalidateContent(course.id);
  backToCourse(course.id, `abschnitt-${item.sectionId}`);
}

// --- Kursdateien -------------------------------------------------------------------------

export async function deleteCourseFile(formData: FormData) {
  const { course } = await requireCourseEditor(text(formData, "courseId"));
  const result = await removeCourseFile(course.id, text(formData, "courseFileId"));
  revalidateContent(course.id);
  const target = `${base(course.id)}/dateien`;
  redirect("error" in result ? `${target}?fehler=${encodeURIComponent(result.error)}` : `${target}?hinweis=${encodeURIComponent("Datei gelöscht.")}`);
}
