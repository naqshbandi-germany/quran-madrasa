import Link from "next/link";

import { FinishDissolveForm, TransferForm, type DissolveItem } from "@/components/enrollment-move-forms";
import { PageHeader } from "@/components/page-header";
import { nameWithMuslimName, requireManagedCourse } from "@/lib/course-manage";
import { fitsParticipant, moveCandidates, pendingInvitationsWhere, pendingTrialGuests } from "@/lib/enrollment-move";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Kurs auflösen" };

// Kurs aufloesen in Schritten: Teilnehmer, Eingeladene und Probestunden-Gaeste anhaken und in einen
// Zielkurs uebernehmen (beliebig oft), danach den Kurs aufloesen. Wer dann noch eingeschrieben ist,
// wird nach ausdruecklicher Bestaetigung (Name eintippen) ausgetragen.
export default async function DissolveCoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { course } = await requireManagedCourse(id);
  const [enrollments, invitations, trialGuests, { targets, inviteTargets, excluded }] = await Promise.all([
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
    pendingTrialGuests(course.id),
    moveCandidates(course),
  ]);
  const dateFormat = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin" });

  const participantLabel = (e: (typeof enrollments)[number]) =>
    `${nameWithMuslimName(e.participant)}${e.participant.relation === "CHILD" ? ` (Kind, Konto: ${e.user.name})` : ""}`;
  const items: DissolveItem[] = [
    ...enrollments.map((e) => ({
      kind: "teilnehmer" as const,
      id: e.id,
      label: participantLabel(e),
      detail: "eingeschrieben, Abo läuft weiter",
      // Schon dort eingeschrieben oder Zielgruppe passt nicht zum Alter (Kind/Erwachsener)
      excluded: [
        ...e.participant.enrollments.map((x) => x.courseId),
        ...targets.filter((t) => !fitsParticipant(t.ageGroups, e.participant.relation)).map((t) => t.id),
      ],
    })),
    ...invitations.map((inv) => ({
      kind: "einladung" as const,
      id: inv.id,
      label: [inv.name || "ohne Namen", inv.email ?? "Link ohne E-Mail-Adresse"].join(" · "),
      detail: `Einladung gültig bis ${dateFormat.format(inv.expiresAt)}`,
    })),
    ...trialGuests.map((g) => ({
      kind: "gast" as const,
      id: g.id,
      label: [g.name, g.email || "ohne E-Mail-Adresse"].join(" · "),
      detail: `Probestunde am ${dateFormat.format(g.trialLesson.startsAt)}, noch nicht eingeladen`,
    })),
  ];
  const nothingToMove = course.quranStage && items.length > 0 && inviteTargets.length === 0;

  return (
    <div className="max-w-4xl space-y-8">
      <PageHeader
        title="Kurs auflösen"
        description={`Teilnehmer, Eingeladene und Probestunden-Gäste von „${course.title}“ wechseln in andere Kurse: anhaken, Zielkurs wählen, übernehmen. Das geht beliebig oft, z. B. erst drei nach Level 3, dann der Rest nach Level 2. Zum Schluss den Kurs auflösen.`}
      />
      {!course.quranStage && items.length > 0 && (
        <p className="text-sm text-brand-800">
          Umbuchen geht bisher nur zwischen Quran-Kursen. Teilnehmer dieses Kurses können nur ausgetragen werden.
        </p>
      )}
      {nothingToMove && (
        <p className="border border-orange-300 bg-orange-50 px-4 py-3 text-sm text-orange-950">
          Es gibt gerade keinen passenden Zielkurs (veröffentlicht, gleiche Zielgruppe). Lege zuerst den neuen Kurs an
          oder öffne ihn zur Anmeldung.
        </p>
      )}
      {excluded.length > 0 && items.length > 0 && (
        <details className="text-sm text-brand-800">
          <summary className="cursor-pointer font-medium text-azure-800">
            Warum fehlt ein Kurs in der Auswahl? ({excluded.length} {excluded.length === 1 ? "Kurs" : "Kurse"})
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {excluded.map((c) => (
              <li key={c.id}>
                {c.title} ({c.teacher}): {c.reason}
                {c.invitable && " – für Eingeladene und Probestunden-Gäste trotzdem wählbar"}
              </li>
            ))}
          </ul>
        </details>
      )}

      {course.quranStage && (
        <section aria-labelledby="uebernehmen" className="space-y-3">
          <h2 id="uebernehmen" className="text-lg font-semibold text-brand-900">
            1. In andere Kurse übernehmen
          </h2>
          <TransferForm courseId={course.id} items={items} targets={targets} inviteTargets={inviteTargets} />
        </section>
      )}

      <section aria-labelledby="aufloesen" className="space-y-3 border-t border-brand-100 pt-6">
        <h2 id="aufloesen" className="text-lg font-semibold text-brand-900">
          {course.quranStage ? "2. Kurs auflösen" : "Kurs auflösen"}
        </h2>
        <FinishDissolveForm
          courseId={course.id}
          courseTitle={course.title}
          rows={enrollments.map((e) => ({ enrollmentId: e.id, label: participantLabel(e), confirmName: e.participant.name.trim() }))}
          openInvitations={invitations.length}
          guests={trialGuests.length}
        />
      </section>

      <Link href={`/teacher/courses/${course.id}/einstellungen`} className="inline-block text-sm font-medium text-azure-800 underline">
        Abbrechen
      </Link>
    </div>
  );
}
