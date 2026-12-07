import Link from "next/link";
import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { EmailSettingsForm } from "@/components/email-settings-form";
import { ownEmailSettings } from "@/lib/email-optout";
import { prisma } from "@/lib/prisma";
import { EmailForm, ParticipantEditor, PasswordForm, ProfileForm } from "./konto-forms";

export const metadata = { title: "Mein Konto" };

// Hängt von der Anmeldung ab und darf nicht zwischengespeichert werden.
export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const session = await auth();
  if (!session) redirect("/auth/signin?callbackUrl=/konto");

  const user = await prisma.user.findUniqueOrThrow({ where: { id: session.user.id } });
  const participants = await prisma.participant.findMany({
    where: { ownerId: user.id },
    orderBy: { createdAt: "asc" },
    include: { enrollments: { select: { course: { select: { title: true } } } } },
  });
  const emailSettings = await ownEmailSettings(user.email, "participant");

  return (
    <div className="mx-auto max-w-2xl space-y-10">
      <div>
        <h1 className="text-4xl font-semibold text-azure-800">Mein Konto</h1>
        <p className="mt-1 text-brand-900/75">
          Hier verwaltest du deine Angaben, dein Passwort und die Personen, die du zu Kursen
          anmeldest.
        </p>
      </div>

      <section aria-labelledby="profil" className="space-y-4">
        <h2 id="profil" className="text-2xl font-semibold text-azure-800">
          Profil
        </h2>
        <ProfileForm name={user.name} muslimName={user.muslimName} email={user.email} />
      </section>

      <section aria-labelledby="email" className="space-y-4">
        <h2 id="email" className="text-2xl font-semibold text-azure-800">
          E-Mail-Adresse ändern
        </h2>
        <p className="text-brand-900/75">
          Wir schicken einen Link an die neue Adresse. Erst wenn du ihn bestätigst, wird umgestellt.
        </p>
        <EmailForm />
      </section>

      <section aria-labelledby="passwort" className="space-y-4">
        <h2 id="passwort" className="text-2xl font-semibold text-azure-800">
          Passwort ändern
        </h2>
        <PasswordForm />
        <p className="text-sm text-brand-900/70">
          Du hast dich mit Google angemeldet oder dein Passwort vergessen?{" "}
          <Link href="/auth/passwort-vergessen" className="font-medium text-azure-800 underline">
            Neues Passwort per E-Mail festlegen
          </Link>
          .
        </p>
      </section>

      <section aria-labelledby="benachrichtigungen" className="space-y-4">
        <h2 id="benachrichtigungen" className="text-2xl font-semibold text-azure-800">
          E-Mail-Benachrichtigungen
        </h2>
        <p className="text-brand-900/75">
          Welche automatischen Mails möchtest du an {user.email} bekommen? Wichtige Mails zu deinem Konto, zu
          Zahlungen und zu Änderungen am Kurs (z. B. eine abgesagte Stunde) kommen immer. Teilnehmer mit eigener
          E-Mail-Adresse stellen das über den Link unter jeder Mail selbst ein.
        </p>
        <EmailSettingsForm token={emailSettings.token} groups={emailSettings.groups} wanted={emailSettings.wanted} />
      </section>

      <section aria-labelledby="teilnehmer" className="space-y-4">
        <h2 id="teilnehmer" className="text-2xl font-semibold text-azure-800">
          Meine Teilnehmer
        </h2>
        <p className="text-brand-900/75">
          Das sind die Personen, die du angemeldet hast. Neue Teilnehmer legst du bei der
          Anmeldung zu einem Kurs an.
        </p>
        {participants.length === 0 ? (
          <p className="border border-gold-400/40 bg-white p-4 text-sm text-brand-900/75">
            Du hast noch keine Teilnehmer.{" "}
            <Link href="/" className="font-medium text-azure-800 underline">
              Zum Kursangebot
            </Link>
          </p>
        ) : (
          <ul className="space-y-3">
            {participants.map((participant) => (
              <li key={participant.id}>
                <ParticipantEditor
                  participant={{
                    id: participant.id,
                    name: participant.name,
                    muslimName: participant.muslimName,
                    relation: participant.relation,
                    birthYear: participant.birthYear,
                    email: participant.email,
                    whatsapp: participant.whatsapp,
                    courses: participant.enrollments.map((e) => e.course.title),
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="abos" className="space-y-3">
        <h2 id="abos" className="text-2xl font-semibold text-azure-800">
          Kurse und Abos
        </h2>
        <p className="text-brand-900/75">
          Deine Kurse mit den nächsten Terminen findest du unter{" "}
          <Link href="/dashboard" className="font-medium text-azure-800 underline">
            Meine Kurse
          </Link>
          . Zahlungsmethode, Rechnungen und Kündigung verwaltest du unter{" "}
          <Link href="/dashboard/billing" className="font-medium text-azure-800 underline">
            Abo verwalten
          </Link>
          .
        </p>
      </section>

      <section aria-labelledby="loeschen" className="space-y-2 border-t border-brand-200 pt-6">
        <h2 id="loeschen" className="text-lg font-semibold text-azure-800">
          Konto und Daten löschen
        </h2>
        <p className="text-sm text-brand-900/75">
          Du möchtest dein Konto und alle zugehörigen Daten löschen lassen? Beende zuerst deine
          Abos und schreibe uns kurz an{" "}
          <a href="mailto:admin@islamunterfreunden.de" className="font-medium text-azure-800 underline">
            admin@islamunterfreunden.de
          </a>
          .
        </p>
      </section>
    </div>
  );
}
