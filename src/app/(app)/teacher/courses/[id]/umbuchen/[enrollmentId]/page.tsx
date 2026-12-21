import Link from "next/link";
import { notFound } from "next/navigation";

import { MoveEnrollmentForm } from "@/components/enrollment-move-forms";
import { PageHeader } from "@/components/page-header";
import { nameWithMuslimName, requireManagedCourse } from "@/lib/course-manage";
import { fitsParticipant, moveTargets } from "@/lib/enrollment-move";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Umbuchen" };

// Einen Teilnehmer in einen anderen Quran-Kurs umbuchen (z. B. falscher Kurs gewaehlt oder
// Level 2 statt Level 1). Ziele: passende Kurse aller Lehrkraefte mit freiem Platz.
export default async function MoveEnrollmentPage({ params }: { params: Promise<{ id: string; enrollmentId: string }> }) {
  const { id, enrollmentId } = await params;
  const { course } = await requireManagedCourse(id);
  const enrollment = await prisma.enrollment.findUnique({
    where: { id: enrollmentId },
    include: { participant: true },
  });
  if (!enrollment) notFound();
  // Gerade umgebucht (die Seite wird danach neu geladen, bevor es zur Teilnehmerliste geht).
  if (enrollment.courseId !== course.id) {
    return (
      <p className="text-sm text-brand-800">
        Diese Einschreibung gehört nicht mehr zu diesem Kurs.{" "}
        <Link href={`/teacher/courses/${course.id}`} className="font-medium text-azure-800 underline">
          Zur Teilnehmerliste
        </Link>
      </p>
    );
  }

  const name = nameWithMuslimName(enrollment.participant);
  const targets = await moveTargets(course);
  const alreadyIn = new Set(
    (
      await prisma.enrollment.findMany({
        where: { participantId: enrollment.participantId },
        select: { courseId: true },
      })
    ).map((e) => e.courseId),
  );
  const options = targets.filter((t) => !alreadyIn.has(t.id) && fitsParticipant(t.ageGroups, enrollment.participant.relation));
  const back = `/teacher/courses/${course.id}`;

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={`${name} umbuchen`}
        description={`Wechsel aus „${course.title}“ in einen anderen Kurs, ab sofort. Das Abo läuft unverändert weiter; der Teilnehmer bzw. das Elternteil bekommt automatisch eine E-Mail mit dem neuen Kurs, den Zeiten und der Lehrkraft.`}
      />
      {!course.quranStage ? (
        <p className="text-sm text-brand-800">Umbuchen geht bisher nur zwischen Quran-Kursen.</p>
      ) : options.length === 0 ? (
        <div className="space-y-3 text-sm text-brand-800">
          <p>
            Es gibt gerade keinen passenden Kurs: Als Ziel kommen nur veröffentlichte Quran-Kurse mit freiem Platz, gleicher
            Zielgruppe und gleichem Preis in Frage.
          </p>
          <Link href={back} className="font-medium text-azure-800 underline">
            Zurück zum Kurs
          </Link>
        </div>
      ) : (
        <MoveEnrollmentForm enrollmentId={enrollment.id} participantName={name} targets={options} cancelHref={back} />
      )}
    </div>
  );
}
