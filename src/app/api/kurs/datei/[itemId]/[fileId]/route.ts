import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { canSeeItem, modeOf, showsContent } from "@/lib/course-content-access";
import { showsInline } from "@/lib/course-media";
import { streamMediaFile } from "@/lib/media-stream";
import { prisma } from "@/lib/prisma";

// Abruf einer Kursdatei ueber den Inhalt, in dem sie steht (docs/plan-kursaufbau.md 5.4).
// Erlaubt: Lehrkraft des Kurses und Admins (ab Schalter Team), Konto-Inhaber eines
// eingeschriebenen Teilnehmers (nur bei Schalter An, Inhalt nicht verborgen und freigegeben).
// Der Blob-Speicher bleibt privat; die Datei laeuft immer ueber diese Pruefung.

// Bis zu dieser Groesse mit Teilbereichen (Range), damit Safari/iOS Audio und Video abspielt.
// streamMediaFile puffert dafuer die ganze Datei.
const RANGE_MAX_BYTES = 30 * 1024 * 1024;

const notFound = () => NextResponse.json({ error: "Nicht gefunden." }, { status: 404 });

export async function GET(request: Request, { params }: { params: Promise<{ itemId: string; fileId: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Bitte anmelden." }, { status: 401 });
  const { itemId, fileId } = await params;

  const link = await prisma.courseItemFile.findFirst({
    where: { itemId, courseFileId: fileId },
    include: {
      item: { include: { section: { include: { parent: true } }, course: { select: { id: true, teacherId: true, contentSettings: true } } } },
      courseFile: { include: { storedFile: true } },
    },
  });
  if (!link) return notFound();
  const { item, courseFile } = link;
  const mode = modeOf(item.course.contentSettings);

  const isStaff = session.user.role === "ADMIN" || (session.user.role === "TEACHER" && item.course.teacherId === session.user.id);
  if (isStaff) {
    if (!showsContent(mode, "staff")) return notFound();
  } else {
    if (!showsContent(mode, "participant")) return notFound();
    const enrolled = await prisma.enrollment.count({ where: { courseId: item.course.id, participant: { ownerId: session.user.id } } });
    if (!enrolled || !canSeeItem("participant", item, item.section, new Date(), item.section.parent)) return notFound();
  }

  const stored = courseFile.storedFile;
  const url = new URL(request.url);
  const inline = url.searchParams.get("download") !== "1" && showsInline(stored.mimeType);
  const file = {
    fileName: courseFile.fileName,
    mimeType: stored.mimeType,
    sizeBytes: stored.sizeBytes,
    data: stored.data,
    blobPathname: stored.blobPathname,
  };
  const media = stored.mimeType.startsWith("audio/") || stored.mimeType.startsWith("video/");
  if (inline && media && stored.sizeBytes <= RANGE_MAX_BYTES) {
    return streamMediaFile(file, { inline, range: request.headers.get("range") });
  }
  return streamMediaFile(file, { inline });
}
