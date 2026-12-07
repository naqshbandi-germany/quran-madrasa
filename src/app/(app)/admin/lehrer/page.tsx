import Link from "next/link";

import { InviteForm } from "@/components/invite-form";
import { JumpToButton } from "@/components/jump-to-button";
import { PageHeader } from "@/components/page-header";
import { inviteStaff } from "@/lib/invite-actions";
import { fullName } from "@/lib/names";
import { prisma } from "@/lib/prisma";
import { isPlaceholderEmail } from "@/lib/teacher-admin";

export const metadata = { title: "Lehrer" };
export const dynamic = "force-dynamic";

// In der Liste nur die ersten Kurse (Kurztitel), dahinter die Gesamtzahl.
const SHOWN_COURSES = 2;

const dateFormat = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeZone: "Europe/Berlin" });

// Lehrkraefte als Liste wie bei den Schuelern: Name, E-Mail, Kurse, seit wann. Die Angaben
// (Profil, Zoom, Zeitzone, Einladung, Loeschen) stehen auf der Detailseite /admin/lehrer/<id>.
export default async function AdminTeachersPage() {
  const teachers = await prisma.user.findMany({
    where: { role: "TEACHER" },
    select: {
      id: true,
      name: true,
      muslimName: true,
      email: true,
      image: true,
      createdAt: true,
      taughtCourses: { select: { id: true, title: true }, orderBy: { title: "asc" } },
    },
  });
  const list = teachers.sort((a, b) => fullName(a).localeCompare(fullName(b), "de"));

  return (
    <div className="space-y-8">
      <PageHeader
        title="Lehrer"
        description="Alle Lehrkräfte mit ihren Kursen. Klick auf einen Namen, um Profil, Zoom-Konto und Zeitzone zu bearbeiten oder die Einladung erneut zu senden."
        actions={<JumpToButton targetId="lehrer-einladen">Lehrer einladen</JumpToButton>}
      />

      <section aria-labelledby="liste" className="space-y-3">
        <h2 id="liste" className="font-semibold text-azure-800">
          Lehrkräfte ({list.length})
        </h2>

        {list.length === 0 ? (
          <p className="border border-brand-200 bg-white p-4 text-sm text-brand-600">Noch keine Lehrer angelegt.</p>
        ) : (
          <div className="overflow-x-auto border border-brand-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-brand-200 bg-brand-50 text-brand-700">
                <tr>
                  <th scope="col" className="px-4 py-2 font-semibold">Name</th>
                  <th scope="col" className="px-4 py-2 font-semibold">E-Mail</th>
                  <th scope="col" className="px-4 py-2 font-semibold">Kurse</th>
                  <th scope="col" className="px-4 py-2 font-semibold">Seit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-200">
                {list.map((teacher) => (
                  <tr key={teacher.id} className="align-top">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {teacher.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={teacher.image} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
                        ) : (
                          <span
                            aria-hidden="true"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700"
                          >
                            {teacher.name.charAt(0)}
                          </span>
                        )}
                        <Link
                          href={`/admin/lehrer/${teacher.id}`}
                          className="font-medium text-brand-900 underline hover:text-azure-800"
                        >
                          {fullName(teacher)}
                        </Link>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-brand-800">
                      {isPlaceholderEmail(teacher.email) ? (
                        <span className="text-amber-800">noch keine E-Mail-Adresse</span>
                      ) : (
                        <a href={`mailto:${teacher.email}`} className="underline">
                          {teacher.email}
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {teacher.taughtCourses.length === 0 ? (
                        <span className="text-brand-600">keine</span>
                      ) : (
                        <>
                          <span className="line-clamp-1" title={teacher.taughtCourses.map((c) => c.title).join(", ")}>
                            {teacher.taughtCourses.slice(0, SHOWN_COURSES).map((course, i) => (
                              <span key={course.id}>
                                {i > 0 && ", "}
                                <Link href={`/teacher/courses/${course.id}`} className="text-brand-700 underline">
                                  {course.title.split(" – ")[0]}
                                </Link>
                              </span>
                            ))}
                            {teacher.taughtCourses.length > SHOWN_COURSES && " …"}
                          </span>
                          {teacher.taughtCourses.length > SHOWN_COURSES && (
                            <span className="block text-xs text-brand-600">
                              insgesamt {teacher.taughtCourses.length} Kurse
                            </span>
                          )}
                        </>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-brand-600">{dateFormat.format(teacher.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section id="lehrer-einladen" className="max-w-4xl scroll-mt-6 border border-gold-400/40 bg-white p-5">
        <h2 className="mb-2 font-semibold text-azure-800">Lehrer einladen</h2>
        <p className="mb-3 text-sm text-brand-600">
          Die Person bekommt einen Link (7 Tage gültig, einmal nutzbar), über den sie ihr eigenes
          Passwort festlegt. Danach meldet sie sich mit ihrer E-Mail-Adresse an. Den Link verschickst du
          per E-Mail oder kopierst ihn, z. B. für WhatsApp.
        </p>
        <InviteForm action={inviteStaff}>
          <input type="hidden" name="role" value="TEACHER" />
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              name="name"
              aria-label="Name"
              placeholder="Name"
              required
              minLength={2}
              className="border border-brand-300 px-3 py-2"
            />
            <input
              name="email"
              type="email"
              aria-label="E-Mail-Adresse (Anmeldung)"
              placeholder="E-Mail-Adresse (Anmeldung)"
              required
              className="border border-brand-300 px-3 py-2"
            />
          </div>
        </InviteForm>
      </section>
    </div>
  );
}
