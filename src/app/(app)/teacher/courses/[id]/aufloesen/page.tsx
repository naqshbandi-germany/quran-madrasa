import Link from "next/link";

import { DissolveCourseForm, type DissolveInvitation, type DissolveRow } from "@/components/enrollment-move-forms";
import { PageHeader } from "@/components/page-header";
import { nameWithMuslimName, requireManagedCourse } from "@/lib/course-manage";
import { fitsParticipant, moveTargets, pendingInvitationsWhere } from "@/lib/enrollment-move";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Kurs auflösen" };

// Kurs aufloesen: alle Teilnehmer gesammelt oder einzeln in andere Quran-Kurse umbuchen; wer nicht
// uebernommen wird, wird nach ausdruecklicher Bestaetigung (Name eintippen) ausgetragen.
export default async function DissolveCoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { course } = await requireManagedCourse(id);
  const [enrollments, invitations, targets] = await Promise.all([
    prisma.enrollment.findMany({
      where: { courseId: course.id },
      include: {
        participant: { include: { enrollments: { select: { courseId: true } } } },
        user: { select: { name: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.invitation.findMany({
      where: pendingInvitationsWhere(course.id),
      select: { id: true, name: true, email: true, expiresAt: true },
      orderBy: { createdAt: "asc" },
    }),
    moveTargets(course),
  ]);
  const dateFormat = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin" });

  const rows: DissolveRow[] = enrollments.map((e) => ({
    enrollmentId: e.id,
    label: `${nameWithMuslimName(e.participant)}${e.participant.relation === "CHILD" ? ` (Kind, Konto: ${e.user.name})` : ""}`,
    confirmName: e.participant.name.trim(),
    // Schon dort eingeschrieben oder Zielgruppe passt nicht zum Alter (Kind/Erwachsener)
    excluded: [
      ...e.participant.enrollments.map((x) => x.courseId),
      ...targets.filter((t) => !fitsParticipant(t.ageGroups, e.participant.relation)).map((t) => t.id),
    ],
  }));

  const pending: DissolveInvitation[] = invitations.map((inv) => ({
    id: inv.id,
    label: [inv.name || "ohne Namen", inv.email ?? "Link ohne E-Mail-Adresse", `gültig bis ${dateFormat.format(inv.expiresAt)}`].join(" · "),
  }));

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title="Kurs auflösen"
        description={`Die Teilnehmer von „${course.title}“ wechseln in andere Kurse, gesammelt oder einzeln. Abos laufen unverändert weiter, jeder bekommt automatisch eine E-Mail mit dem neuen Kurs.`}
      />
      {!course.quranStage && (
        <p className="text-sm text-brand-800">
          Umbuchen geht bisher nur zwischen Quran-Kursen. Teilnehmer dieses Kurses können nur ausgetragen werden.
        </p>
      )}
      {course.quranStage && targets.length === 0 && enrollments.length > 0 && (
        <p className="border border-orange-300 bg-orange-50 px-4 py-3 text-sm text-orange-950">
          Es gibt gerade keinen passenden Zielkurs (veröffentlicht, freier Platz, gleiche Zielgruppe, gleicher Preis).
          Lege zuerst den neuen Kurs an oder öffne ihn zur Anmeldung.
        </p>
      )}
      {enrollments.length === 0 && pending.length === 0 && (
        <p className="text-sm text-brand-800">Der Kurs hat keine Teilnehmer; er wird nur beendet (Entwurf, kommende Stunden entfernt).</p>
      )}
      <DissolveCourseForm courseId={course.id} courseTitle={course.title} rows={rows} invitations={pending} targets={targets} />
      <Link href={`/teacher/courses/${course.id}/einstellungen`} className="inline-block text-sm font-medium text-azure-800 underline">
        Abbrechen
      </Link>
    </div>
  );
}
