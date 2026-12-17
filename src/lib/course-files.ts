import { createHash } from "node:crypto";

import { put } from "@vercel/blob";
import { Prisma } from "@prisma/client";

import { blobAccess, blobPathPrefix, deleteBlob, isBlobConfigured, openBlob } from "@/lib/blob";
import { MAX_BLOB_FILE_BYTES, MAX_FILE_BYTES, formatBytes, mimeTypeFor, safeFileName } from "@/lib/media";
import { prisma } from "@/lib/prisma";

// Kursdateien (docs/plan-kursaufbau.md, Abschnitt 5.4). Grundsaetze:
// - Jeder Dateiinhalt liegt nur einmal im Speicher (StoredFile, eindeutig ueber SHA-256).
// - Eine Kursdatei (CourseFile) gehoert dem Kurs und verweist auf den Inhalt.
// - Ein Inhalt, auf den noch etwas verweist, wird nie geloescht: Die Datenbank verweigert es
//   (onDelete: Restrict), geloescht wird nur in einer Transaktion nach erneutem Zaehlen, und der
//   Blob erst danach und nur, wenn kein Eintrag mehr auf seinen Pfad zeigt.

const STORED_PREFIX = "kursdateien/";

function sha256(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function readBlobBytes(pathname: string) {
  const blob = await openBlob(pathname);
  if (!blob || blob.statusCode !== 200 || !blob.stream) throw new Error("Datei im Speicher nicht gefunden.");
  return new Uint8Array(await new Response(blob.stream).arrayBuffer());
}

function isUniqueViolation(err: unknown) {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

// Prueft Typ und Inhalt einer Datei. Liefert eine Fehlermeldung oder null.
export function checkFile(fileName: string, bytes: Uint8Array, maxBytes: number): { error: string } | { mimeType: string } {
  const mimeType = mimeTypeFor(fileName);
  if (!mimeType) return { error: `„${fileName}“: Dieser Dateityp ist nicht erlaubt.` };
  if (bytes.byteLength > maxBytes) return { error: `„${fileName}“ ist zu groß (${formatBytes(bytes.byteLength)}, höchstens ${formatBytes(maxBytes)}).` };
  if (bytes.byteLength === 0) return { error: `„${fileName}“ ist leer.` };
  if (mimeType === "application/pdf" && Buffer.from(bytes.subarray(0, 5)).toString("latin1") !== "%PDF-") {
    return { error: `„${fileName}“ ist keine gültige PDF-Datei.` };
  }
  return { mimeType };
}

// Legt einen Inhalt ab oder findet den vorhandenen (gleiche Pruefsumme). Gleichzeitiges
// Hochladen derselben Datei faengt die eindeutige Pruefsumme ab.
async function storeBytes(bytes: Uint8Array, mimeType: string) {
  const hash = sha256(bytes);
  const existing = await prisma.storedFile.findUnique({ where: { sha256: hash } });
  if (existing) return existing;

  let blobPathname: string | null = null;
  if (isBlobConfigured()) {
    const result = await put(`${STORED_PREFIX}${hash}`, Buffer.from(bytes), {
      access: blobAccess(),
      contentType: mimeType,
      addRandomSuffix: false,
      allowOverwrite: true,
    });
    blobPathname = result.pathname;
  }
  try {
    return await prisma.storedFile.create({
      data: { sha256: hash, mimeType, sizeBytes: bytes.byteLength, data: blobPathname ? null : Buffer.from(bytes), blobPathname },
    });
  } catch (err) {
    if (isUniqueViolation(err)) return prisma.storedFile.findUniqueOrThrow({ where: { sha256: hash } });
    throw err;
  }
}

// Vom Browser direkt in den Blob-Speicher geladene Datei uebernehmen (nur im eigenen Ordner).
async function storeUploadedBlob(pathname: string, fileName: string, userId: string) {
  if (!pathname.startsWith(blobPathPrefix(userId))) throw new Error("Ungültiger Pfad.");
  const bytes = await readBlobBytes(pathname);
  const checked = checkFile(fileName, bytes, MAX_BLOB_FILE_BYTES);
  if ("error" in checked) {
    await deleteBlob(pathname);
    return { error: checked.error };
  }
  const hash = sha256(bytes);
  const existing = await prisma.storedFile.findUnique({ where: { sha256: hash } });
  if (existing) {
    // Inhalt gibt es schon: die neue Kopie wieder entfernen
    await deleteBlob(pathname);
    return { stored: existing };
  }
  try {
    const stored = await prisma.storedFile.create({
      data: { sha256: hash, mimeType: checked.mimeType, sizeBytes: bytes.byteLength, blobPathname: pathname },
    });
    return { stored };
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    await deleteBlob(pathname);
    return { stored: await prisma.storedFile.findUniqueOrThrow({ where: { sha256: hash } }) };
  }
}

function titleFrom(fileName: string) {
  return fileName.replace(/\.[A-Za-z0-9]{2,5}$/, "").slice(0, 120) || fileName;
}

export type FileInputs = {
  courseFileIds: string[];
  mediaFileIds: string[];
  uploads: File[];
  blobUploads: { pathname: string; fileName: string }[];
};

export function readFileInputs(formData: FormData): FileInputs {
  const strings = (key: string) => formData.getAll(key).filter((v): v is string => typeof v === "string" && v.length > 0);
  let blobUploads: FileInputs["blobUploads"] = [];
  try {
    const raw = formData.get("blobUploads");
    if (typeof raw === "string" && raw) {
      blobUploads = (JSON.parse(raw) as unknown[]).filter(
        (u): u is { pathname: string; fileName: string } =>
          !!u && typeof (u as { pathname?: unknown }).pathname === "string" && typeof (u as { fileName?: unknown }).fileName === "string",
      );
    }
  } catch {
    blobUploads = [];
  }
  return {
    courseFileIds: strings("courseFileIds"),
    mediaFileIds: strings("mediaFileIds"),
    uploads: formData.getAll("uploads").filter((v): v is File => v instanceof File && v.size > 0),
    blobUploads,
  };
}

export function countFileInputs(input: FileInputs) {
  return input.courseFileIds.length + input.mediaFileIds.length + input.uploads.length + input.blobUploads.length;
}

// Macht aus allen Angaben des Formulars Kursdateien und liefert deren IDs in der Reihenfolge:
// vorhandene Kursdateien, Mediathek, neue Uploads. Pruefungen auf dem Server:
// Kursdateien nur aus diesem Kurs, Mediathek nur eigene (Admins: alle), Uploads nur erlaubte Typen.
export async function resolveCourseFiles(
  courseId: string,
  user: { id: string; isAdmin: boolean },
  input: FileInputs,
): Promise<{ ids: string[] } | { error: string }> {
  const ids: string[] = [];

  if (input.courseFileIds.length) {
    const found = await prisma.courseFile.findMany({ where: { courseId, id: { in: input.courseFileIds } }, select: { id: true } });
    if (found.length !== new Set(input.courseFileIds).size) return { error: "Eine gewählte Kursdatei gibt es nicht mehr." };
    ids.push(...input.courseFileIds.filter((id, i, all) => all.indexOf(id) === i));
  }

  for (const mediaFileId of new Set(input.mediaFileIds)) {
    const media = await prisma.mediaFile.findUnique({ where: { id: mediaFileId } });
    if (!media || (!user.isAdmin && media.ownerId !== user.id)) return { error: "Eine gewählte Mediathek-Datei gibt es nicht." };
    // Schon als Kursdatei aus dieser Mediathek-Datei vorhanden? Dann wiederverwenden.
    const known = await prisma.courseFile.findFirst({ where: { courseId, sourceMediaFileId: media.id }, select: { id: true } });
    if (known) {
      ids.push(known.id);
      continue;
    }
    const bytes = media.data ? new Uint8Array(media.data) : media.blobPathname ? await readBlobBytes(media.blobPathname) : null;
    if (!bytes) return { error: `„${media.title}“ konnte nicht gelesen werden.` };
    const stored = await storeBytes(bytes, media.mimeType);
    const file = await prisma.courseFile.create({
      data: { courseId, storedFileId: stored.id, title: media.title, fileName: media.fileName, addedById: user.id, sourceMediaFileId: media.id },
    });
    ids.push(file.id);
  }

  for (const upload of input.uploads) {
    const fileName = safeFileName(upload.name);
    const bytes = new Uint8Array(await upload.arrayBuffer());
    const checked = checkFile(fileName, bytes, MAX_FILE_BYTES);
    if ("error" in checked) return { error: checked.error };
    const stored = await storeBytes(bytes, checked.mimeType);
    const file = await prisma.courseFile.create({
      data: { courseId, storedFileId: stored.id, title: titleFrom(fileName), fileName, addedById: user.id },
    });
    ids.push(file.id);
  }

  for (const upload of input.blobUploads) {
    const fileName = safeFileName(upload.fileName);
    const result = await storeUploadedBlob(upload.pathname, fileName, user.id);
    if ("error" in result) return { error: result.error ?? "Upload fehlgeschlagen." };
    const file = await prisma.courseFile.create({
      data: { courseId, storedFileId: result.stored.id, title: titleFrom(fileName), fileName, addedById: user.id },
    });
    ids.push(file.id);
  }

  return { ids };
}

// Setzt die Dateien eines Inhalts (Reihenfolge = Position). Entfernte Dateien bleiben als
// Kursdatei erhalten (Übersicht "Kursdateien").
export async function setItemFiles(itemId: string, courseFileIds: string[]) {
  await prisma.$transaction([
    prisma.courseItemFile.deleteMany({ where: { itemId } }),
    prisma.courseItemFile.createMany({ data: courseFileIds.map((courseFileId, i) => ({ itemId, courseFileId, position: i + 1 })) }),
  ]);
}

// Kursdatei loeschen: nur, wenn kein Inhalt sie mehr nutzt. Den gespeicherten Inhalt nur, wenn
// keine andere Kursdatei darauf verweist. Alles in einer Transaktion; der Blob wird erst danach
// entfernt und nur, wenn kein Eintrag mehr seinen Pfad nutzt.
export async function deleteCourseFile(courseId: string, courseFileId: string): Promise<{ ok: true } | { error: string }> {
  type Outcome = { error: string } | { ok: true; blobPathname: string | null };
  const result = await prisma.$transaction(async (tx): Promise<Outcome> => {
    const file = await tx.courseFile.findFirst({ where: { id: courseFileId, courseId }, include: { _count: { select: { items: true } } } });
    if (!file) return { error: "Kursdatei nicht gefunden." };
    if (file._count.items > 0) return { error: "Die Datei wird noch in einem Inhalt verwendet. Entferne sie dort zuerst." };
    await tx.courseFile.delete({ where: { id: file.id } });
    const remaining = await tx.courseFile.count({ where: { storedFileId: file.storedFileId } });
    if (remaining > 0) return { ok: true, blobPathname: null };
    const stored = await tx.storedFile.delete({ where: { id: file.storedFileId } });
    return { ok: true, blobPathname: stored.blobPathname };
  });
  if ("error" in result) return { error: result.error };
  if (result.blobPathname) {
    // Noch einmal pruefen: Wurde derselbe Inhalt inzwischen neu abgelegt, gehoert der Pfad ihm.
    const reused = await prisma.storedFile.count({ where: { blobPathname: result.blobPathname } });
    const usedByMedia = await prisma.mediaFile.count({ where: { blobPathname: result.blobPathname } });
    if (reused === 0 && usedByMedia === 0) await deleteBlob(result.blobPathname);
  }
  return { ok: true };
}

const FILE_SELECT = { id: true, title: true, fileName: true } as const;

// Auswahl fuer das Formular "Datei"/"Verzeichnis": Kursdateien und die eigene Mediathek.
export async function fileChoices(courseId: string, userId: string, selected: string[] = []) {
  const [courseFiles, mediaFiles] = await Promise.all([
    prisma.courseFile.findMany({
      where: { courseId },
      orderBy: { createdAt: "desc" },
      select: { ...FILE_SELECT, storedFile: { select: { mimeType: true, sizeBytes: true } } },
    }),
    prisma.mediaFile.findMany({
      where: { ownerId: userId },
      orderBy: { createdAt: "desc" },
      select: { ...FILE_SELECT, mimeType: true, sizeBytes: true },
    }),
  ]);
  return {
    courseFiles: courseFiles.map((f) => ({ id: f.id, title: f.title, fileName: f.fileName, mimeType: f.storedFile.mimeType, sizeBytes: f.storedFile.sizeBytes })),
    mediaFiles,
    selected,
    maxUploadBytes: isBlobConfigured() ? MAX_BLOB_FILE_BYTES : MAX_FILE_BYTES,
  };
}

export function blobUploadConfig(userId: string) {
  return isBlobConfigured() ? { access: blobAccess(), userId } : null;
}

// Gespeicherte Inhalte ohne jeden Verweis entfernen (z. B. nach dem Loeschen eines ganzen Kurses).
// Je Inhalt in einer Transaktion neu gezaehlt; der Blob erst danach und nur ohne Verweis.
export async function cleanupOrphanStoredFiles() {
  const orphans = await prisma.storedFile.findMany({ where: { courseFiles: { none: {} } }, select: { id: true } });
  for (const { id } of orphans) {
    const pathname = await prisma.$transaction(async (tx) => {
      if ((await tx.courseFile.count({ where: { storedFileId: id } })) > 0) return null;
      const stored = await tx.storedFile.delete({ where: { id } });
      return stored.blobPathname;
    });
    if (pathname) {
      const reused = await prisma.storedFile.count({ where: { blobPathname: pathname } });
      const usedByMedia = await prisma.mediaFile.count({ where: { blobPathname: pathname } });
      if (reused === 0 && usedByMedia === 0) await deleteBlob(pathname);
    }
  }
}
