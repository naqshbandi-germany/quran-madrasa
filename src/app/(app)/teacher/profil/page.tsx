import Link from "next/link";

import { auth } from "@/auth";
import { EmailSettingsForm } from "@/components/email-settings-form";
import { TimeZoneForm } from "@/components/time-zone-form";
import { ownEmailSettings } from "@/lib/email-optout";
import { notificationsBasePath } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { teacherTimeZone } from "@/lib/time-zones";

export const metadata = { title: "Mein Profil" };
export const dynamic = "force-dynamic";

export default async function TeacherProfilePage() {
  const session = await auth();
  if (!session) return null;
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { timeZone: true, email: true } });
  const emailSettings = user ? await ownEmailSettings(user.email, "teacher") : null;

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold text-azure-800">Mein Profil</h1>

      <section className="space-y-3 border border-gold-400/40 bg-white p-5">
        <h2 className="font-semibold text-azure-800">Zeitzone</h2>
        <p className="text-sm text-brand-600">
          Standard ist deutsche Zeit (MEZ/MESZ). Lebst du woanders, wähle deine Zeitzone: Dann zeigt der Lehrer-Bereich
          alle Zeiten in deiner Ortszeit, und du gibst Termine und Stundenplan in deiner Ortszeit ein. Über den Schalter
          oberhalb der Termine kannst du jederzeit auf MEZ wechseln. Schüler sehen immer deutsche Zeit.
        </p>
        <TimeZoneForm timeZone={teacherTimeZone(user)} />
      </section>

      {emailSettings && (
        <section id="emails" className="space-y-3 border border-gold-400/40 bg-white p-5">
          <h2 className="font-semibold text-azure-800">E-Mail-Benachrichtigungen</h2>
          <p className="text-sm text-brand-600">
            Welche automatischen Mails du an {user?.email} bekommst. Bei welchen Ereignissen in deinen Kursen (z. B.
            neue Anmeldung, Hörprobe) du eine Mail bekommst, stellst du unter{" "}
            <Link href={`${notificationsBasePath(session.user.role)}/einstellungen`} className="font-medium underline">
              Benachrichtigungen › E-Mail-Einstellungen
            </Link>{" "}
            ein.
          </p>
          <EmailSettingsForm token={emailSettings.token} groups={emailSettings.groups} wanted={emailSettings.wanted} />
        </section>
      )}

      <p className="text-sm text-brand-600">
        Name, muslimischen Namen und Passwort änderst du unter{" "}
        <Link href="/konto" className="font-medium underline">
          Mein Konto
        </Link>
        .
      </p>
    </div>
  );
}
