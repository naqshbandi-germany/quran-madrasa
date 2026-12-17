// Datenbank-Tests fuer Kursdateien (Entscheidung E5): Eine Datei, die noch gebraucht wird, darf nie
// geloescht werden. Laufen in der CI (Postgres-Dienst, DATABASE_URL) und lokal mit
//   node --env-file=.env --import tsx --test tests/
// Ohne DATABASE_URL werden sie uebersprungen. Legen einen eigenen Testkurs an und raeumen ihn ab.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";

const enabled = Boolean(process.env.DATABASE_URL) && !process.env.DATABASE_URL.includes("prisma.io");
const opts = { skip: enabled ? false : "keine lokale Test-Datenbank (DATABASE_URL)" };

let prisma, files, course, teacher;

function upload(name, content, type = "application/pdf") {
  return new File([content], name, { type });
}
const pdf = (text) => `%PDF-1.4\n${text}\n%%EOF`;

before(async () => {
  if (!enabled) return;
  ({ prisma } = await import("../src/lib/prisma.ts"));
  files = await import("../src/lib/course-files.ts");
  const tag = randomBytes(4).toString("hex");
  teacher = await prisma.user.create({ data: { email: `test-${tag}@example.test`, name: "Test", role: "TEACHER", passwordHash: "-" } });
  course = await prisma.course.create({
    data: { slug: `test-dateien-${tag}`, title: "Test Dateien", description: "-", category: "Test", priceCents: 0, teacherId: teacher.id },
  });
});

after(async () => {
  if (!enabled) return;
  await prisma.course.delete({ where: { id: course.id } }).catch(() => {});
  await files.cleanupOrphanStoredFiles();
  await prisma.user.delete({ where: { id: teacher.id } }).catch(() => {});
  await prisma.$disconnect();
});

async function addUploads(...uploads) {
  const result = await files.resolveCourseFiles(course.id, { id: teacher.id, isAdmin: false }, {
    courseFileIds: [],
    mediaFileIds: [],
    uploads,
    blobUploads: [],
  });
  assert.ok("ids" in result, JSON.stringify(result));
  return result.ids;
}

test("gleiche Datei wird nur einmal gespeichert", opts, async () => {
  const content = pdf(`doppelt-${Date.now()}`);
  const [a, b] = await addUploads(upload("a.pdf", content), upload("b.pdf", content));
  const [fa, fb] = await Promise.all([a, b].map((id) => prisma.courseFile.findUniqueOrThrow({ where: { id } })));
  assert.notEqual(fa.id, fb.id);
  assert.equal(fa.storedFileId, fb.storedFileId);
});

test("benutzte Kursdatei laesst sich nicht loeschen", opts, async () => {
  const [id] = await addUploads(upload("benutzt.pdf", pdf(`benutzt-${Date.now()}`)));
  const section = await prisma.courseSection.create({ data: { courseId: course.id, title: "Allgemein", position: 0 } });
  const item = await prisma.courseItem.create({
    data: { courseId: course.id, sectionId: section.id, type: "FILE", title: "x", position: 1, createdById: teacher.id },
  });
  await files.setItemFiles(item.id, [id]);
  const result = await files.deleteCourseFile(course.id, id);
  assert.ok("error" in result);
  assert.ok(await prisma.courseFile.findUnique({ where: { id } }));
  // auch direkt in der Datenbank verweigert
  await assert.rejects(prisma.courseFile.delete({ where: { id } }));
});

test("Inhalt bleibt, solange eine andere Kursdatei darauf verweist", opts, async () => {
  const content = pdf(`geteilt-${Date.now()}`);
  const [a, b] = await addUploads(upload("x.pdf", content), upload("y.pdf", content));
  const { storedFileId } = await prisma.courseFile.findUniqueOrThrow({ where: { id: a } });
  assert.deepEqual(await files.deleteCourseFile(course.id, a), { ok: true });
  assert.ok(await prisma.storedFile.findUnique({ where: { id: storedFileId } }), "Inhalt noch da");
  await assert.rejects(prisma.storedFile.delete({ where: { id: storedFileId } }), "Datenbank verweigert das Loeschen");
  assert.deepEqual(await files.deleteCourseFile(course.id, b), { ok: true });
  assert.equal(await prisma.storedFile.findUnique({ where: { id: storedFileId } }), null, "letzter Verweis weg: Inhalt geloescht");
});

test("falscher Dateityp und falsche PDF werden abgelehnt", opts, async () => {
  const bad = await files.resolveCourseFiles(course.id, { id: teacher.id, isAdmin: false }, {
    courseFileIds: [], mediaFileIds: [], uploads: [upload("boese.exe", "MZ")], blobUploads: [],
  });
  assert.ok("error" in bad);
  const fake = await files.resolveCourseFiles(course.id, { id: teacher.id, isAdmin: false }, {
    courseFileIds: [], mediaFileIds: [], uploads: [upload("kein.pdf", "hallo")], blobUploads: [],
  });
  assert.ok("error" in fake);
});

test("Kursdateien fremder Kurse koennen nicht verwendet werden", opts, async () => {
  const other = await prisma.courseFile.findFirst({ where: { courseId: { not: course.id } }, select: { id: true } });
  if (!other) return;
  const result = await files.resolveCourseFiles(course.id, { id: teacher.id, isAdmin: false }, {
    courseFileIds: [other.id], mediaFileIds: [], uploads: [], blobUploads: [],
  });
  assert.ok("error" in result);
});
