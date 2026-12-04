import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionForm } from "@/components/action-form";
import { TrashIcon } from "@/components/icons";
import { InviteForm } from "@/components/invite-form";
import { PageHeader } from "@/components/page-header";
import { ROW_ACTION_DANGER } from "@/components/row-action";
import { SubmitButton } from "@/components/submit-button";
import { TeacherPhotoForm } from "@/components/teacher-photo-form";
import { updateTeacherProfile } from "@/lib/admin-actions";
import { COURSE_STATUS_CLASSES, courseStatus, courseStatusText } from "@/lib/course-status";
import { resendStaffInvite } from "@/lib/invite-actions";
import { fullName } from "@/lib/names";
import { prisma } from "@/lib/prisma";
import { isPlaceholderEmail } from "@/lib/teacher-admin";
import { TIME_ZONE_OPTIONS, teacherTimeZone } from "@/lib/time-zones";

export const metadata = { title: "Lehrkraft" };
export const dynamic = "force-dynamic";

const dateFormat = new Intl.DateTimeFormat("de-DE", { dateStyle: "long", timeZone: "Europe/Berlin" });
const SECTION = "space-y-4 border border-gold-400/40 bg-white p-6";
const INPUT = "mt-1 w-full border border-brand-300 bg-white px-3 py-2 font-normal";
const LABEL = "text-sm font-medium text-brand-700";
const HINT = "mt-1 block text-xs font-normal text-brand-600";

function SectionHeading({ id, title, description }: { id: string; title: string; description?: string }) {
  return (
    <div>
      <h2 id={id} className="text-lg font-semibold text-azure-800">
        {title}
      </h2>
      {description && <p className="mt-0.5 text-sm text-brand-600">{description}</p>}
    </div>
  );
}

// Detailseite einer Lehrkraft fuer Admins: Foto, Angaben (Name, Anmeldung, Unterricht, Vita),
// Kurse, Einladung und Loeschen, jeweils als eigener Abschnitt.
export default async function AdminTeacherPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const teacher = await prisma.user.findFirst({
    where: { id, role: "TEACHER" },
    include: {
      taughtCourses: {
        orderBy: { title: "asc" },
        select: {
          id: true,
          title: true,
          isPublished: true,
          isHidden: true,
          startedAt: true,
          _count: { select: { enrollments: true } },
        },
      },
    },
  });
  if (!teacher) notFound();

  const placeholder = isPlaceholderEmail(teacher.email);

  return (
    <div className="max-w-4xl space-y-8">
      <PageHeader
        title={fullName(teacher)}
        description={`Lehrkraft seit ${dateFormat.format(teacher.createdAt)} · ${
          placeholder ? "noch keine E-Mail-Adresse" : teacher.email
        }`}
      />

      {placeholder && (
        <p role="status" className="border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Für diese Lehrkraft ist noch keine echte E-Mail-Adresse hinterlegt, sie kann sich daher nicht
          anmelden. Trage unter „Angaben“ ihre Adresse ein, speichere und sende danach unter „Zugang“ die
          Einladung.
        </p>
      )}

      <section aria-labelledby="foto" className={SECTION}>
        <SectionHeading id="foto" title="Foto" />
        <TeacherPhotoForm teacherId={teacher.id} teacherName={teacher.name} image={teacher.image} />
      </section>

      <section aria-labelledby="angaben" className={SECTION}>
        <SectionHeading id="angaben" title="Angaben" />
        <ActionForm action={updateTeacherProfile} className="space-y-6">
          <input type="hidden" name="teacherId" value={teacher.id} />

          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-brand-600">Person</legend>
            <label className={LABEL}>
              Name
              <input name="name" required minLength={2} defaultValue={teacher.name} className={INPUT} />
            </label>
            <label className={LABEL}>
              Muslimischer Name (optional)
              <input name="muslimName" defaultValue={teacher.muslimName ?? ""} className={INPUT} />
              <span className={HINT}>Wird für die Anrede in E-Mails verwendet.</span>
            </label>
          </fieldset>

          <fieldset className="grid gap-4 border-t border-brand-100 pt-5 sm:grid-cols-2">
            <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-brand-600">
              Anmeldung und Unterricht
            </legend>
            <label className={LABEL}>
              E-Mail-Adresse (Anmeldung)
              <input
                name="email"
                type="email"
                required={!placeholder}
                defaultValue={placeholder ? "" : teacher.email}
                placeholder={placeholder ? "name@beispiel.de" : undefined}
                className={INPUT}
              />
              <span className={HINT}>Nach einer Änderung unten die Einladung erneut senden.</span>
            </label>
            <label className={LABEL}>
              Zoom-Konto (E-Mail-Adresse bei Zoom)
              <input
                name="zoomEmail"
                type="email"
                placeholder="name@beispiel.de"
                defaultValue={teacher.zoomEmail ?? ""}
                className={INPUT}
              />
              <span className={HINT}>Unter diesem Konto entstehen die Meetings. Kein Link.</span>
            </label>
            <label className={LABEL}>
              Zeitzone
              <select name="timeZone" defaultValue={teacherTimeZone(teacher)} className={INPUT}>
                {TIME_ZONE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <span className={HINT}>Für Kurszeiten und die Anzeige im Lehrer-Bereich.</span>
            </label>
          </fieldset>

          <fieldset className="border-t border-brand-100 pt-5">
            <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-brand-600">
              Profil auf der Website
            </legend>
            <label className={`${LABEL} block`}>
              Vita
              <textarea name="bio" rows={8} defaultValue={teacher.bio ?? ""} className={INPUT} />
              <span className={HINT}>Erscheint auf der Seite „Unsere Lehrer“.</span>
            </label>
          </fieldset>

          <SubmitButton>Angaben speichern</SubmitButton>
        </ActionForm>
      </section>

      <section aria-labelledby="kurse" className={SECTION}>
        <SectionHeading id="kurse" title={`Kurse (${teacher.taughtCourses.length})`} />
        {teacher.taughtCourses.length === 0 ? (
          <p className="text-sm text-brand-600">
            Noch keine Kurse. Kurse ordnest du in den Einstellungen des Kurses einer Lehrkraft zu.
          </p>
        ) : (
          <ul className="divide-y divide-brand-100 border border-brand-200">
            {teacher.taughtCourses.map((course) => (
              <li key={course.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
                <Link href={`/teacher/courses/${course.id}`} className="font-medium text-brand-900 underline hover:text-azure-800">
                  {course.title}
                </Link>
                <span className="flex items-center gap-3 text-brand-600">
                  {course._count.enrollments === 1 ? "1 Schüler" : `${course._count.enrollments} Schüler`}
                  <span className={`px-2 py-0.5 text-xs ${COURSE_STATUS_CLASSES[courseStatus(course)]}`}>
                    {courseStatusText(course)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="zugang" className={SECTION}>
        <SectionHeading
          id="zugang"
          title="Zugang"
          description={
            placeholder
              ? "Erst eine E-Mail-Adresse unter „Angaben“ eintragen und speichern."
              : `Neuer Link zum Festlegen des Passworts für ${teacher.email} (7 Tage gültig). Per E-Mail senden oder Link kopieren, z. B. für WhatsApp.`
          }
        />
        {!placeholder && (
          <InviteForm action={resendStaffInvite} mailLabel="Einladung erneut senden" linkLabel="Neuen Link erstellen">
            <input type="hidden" name="userId" value={teacher.id} />
          </InviteForm>
        )}
      </section>

      <section aria-labelledby="loeschen" className="space-y-3 border border-red-200 bg-white p-6">
        <SectionHeading
          id="loeschen"
          title="Konto löschen"
          description="Vorher werden die Kurse und die Mediathek einer anderen Lehrkraft zugeordnet. Hat die Lehrkraft nur eine neue E-Mail-Adresse, nicht löschen: oben die Adresse ändern und die Einladung erneut senden."
        />
        <Link href={`/admin/konten/${teacher.id}`} className={ROW_ACTION_DANGER}>
          <TrashIcon />
          Lehrer-Konto löschen …
        </Link>
      </section>
    </div>
  );
}
