import { prisma } from "@/lib/prisma";

// E-Mail-Adressen (klein geschrieben) aller, die im Kurs eingeschrieben sind: Konto-Inhaber
// und Teilnehmer mit eigener Adresse. Wer darunter ist, gehoert nicht auf die Warteliste.
export async function enrolledEmails(courseId: string): Promise<Set<string>> {
  const enrollments = await prisma.enrollment.findMany({
    where: { courseId },
    select: {
      user: { select: { email: true } },
      participant: { select: { email: true } },
    },
  });
  const emails = new Set<string>();
  for (const e of enrollments) {
    if (e.user.email) emails.add(e.user.email.trim().toLowerCase());
    if (e.participant.email)
      emails.add(e.participant.email.trim().toLowerCase());
  }
  return emails;
}

// Entfernt Wartelisten-Eintraege von Personen, die inzwischen im Kurs eingeschrieben sind.
// Fehler werden nur protokolliert, damit die Einschreibung selbst nie daran scheitert.
export async function removeEnrolledFromWaitlist(courseId: string) {
  try {
    const emails = [...(await enrolledEmails(courseId))];
    if (emails.length === 0) return;
    await prisma.waitlistEntry.deleteMany({
      where: { courseId, email: { in: emails, mode: "insensitive" } },
    });
  } catch (err) {
    console.error(
      "Warteliste: Bereinigung nach Einschreibung fehlgeschlagen",
      err,
    );
  }
}
