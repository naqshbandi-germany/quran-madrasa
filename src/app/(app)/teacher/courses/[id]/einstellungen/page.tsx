import Link from "next/link";

import { RemoveForm } from "../remove-form";
import { ConfirmButton } from "@/components/confirm-button";
import { CopyButton } from "@/components/copy-button";
import { CourseDetailsForm } from "@/components/course-details-form";
import { CourseStatusBadge } from "@/components/course-status-badge";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { regenerateAccessCode, updateCourseSettings } from "@/lib/admin-actions";
import { getAppUrl } from "@/lib/app-url";
import { deleteCourse, promoteCourse } from "@/lib/course-manage-actions";
import { requireManagedCourse } from "@/lib/course-manage";
import { courseStatus } from "@/lib/course-status";
import { audienceKey, STAGE_LABELS, STAGES } from "@/lib/course-stage";
import { prisma } from "@/lib/prisma";
import { togglePublish } from "@/lib/teacher-actions";

const INPUT = "mt-1 w-full border border-brand-300 bg-white px-3 py-2";
const SECTION = "space-y-4 border border-gold-400/40 bg-white p-6";

function dateInput(date: Date | null) {
  return date ? date.toISOString().slice(0, 10) : "";
}

// Vorauswahl beim Aufsteigen: die naechsthoehere Stufe (Einstufung -> Level 1).
function nextStage(stage: string) {
  const i = STAGES.indexOf(stage as (typeof STAGES)[number]);
  return STAGES[Math.min(i + 1, STAGES.length - 1)] === stage ? STAGES[STAGES.length - 2] : STAGES[i + 1];
}

function euro(cents: number | null) {
  return cents != null ? (cents / 100).toFixed(2).replace(".", ",") : "";
}

// Reiter "Einstellungen": Kursdaten und Laufzeit (Lehrkraft und Admin), Preis, Stripe und
// Sichtbarkeit (nur Admin), Veroeffentlichen und Loeschen.
export default async function CourseSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ hinweis?: string; fehler?: string }>;
}) {
  const { id } = await params;
  const { hinweis, fehler } = await searchParams;
  const { course, isAdmin } = await requireManagedCourse(id);
  const enrolled = await prisma.enrollment.count({ where: { courseId: id } });
  const teachers = isAdmin
    ? await prisma.user.findMany({
        where: { role: { in: ["TEACHER", "ADMIN"] } },
        orderBy: [{ role: "asc" }, { name: "asc" }],
        select: { id: true, name: true, muslimName: true, role: true },
      })
    : [];
  const secretLink = isAdmin && course.isHidden && course.accessCode ? `${getAppUrl()}/zugang/${course.accessCode}` : null;

  return (
    <div className="max-w-4xl space-y-8">
      {fehler && (
        <p role="alert" className="border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
          {fehler}
        </p>
      )}
      {hinweis && (
        <p role="status" className="border border-green-700/30 bg-green-50 px-4 py-3 text-sm text-green-900">
          {hinweis}
        </p>
      )}
      <section aria-labelledby="kursdaten" className={SECTION}>
        <h2 id="kursdaten" className="text-lg font-semibold text-azure-800">
          Kursdaten
        </h2>
        <CourseDetailsForm
          key={`${course.title}-${course.quranStage ?? ""}`}
          course={{
            id: course.id,
            title: course.title,
            description: course.description,
            category: course.category,
            quranStage: course.quranStage ?? "",
            audience: audienceKey(course.ageGroups),
            maxParticipants: course.maxParticipants != null ? String(course.maxParticipants) : "",
            startsOn: dateInput(course.startsOn),
            endsOn: dateInput(course.endsOn),
          }}
        />
      </section>

      {isAdmin && (
        <section aria-labelledby="preis" className={SECTION}>
          <div>
            <h2 id="preis" className="text-lg font-semibold text-azure-800">
              Lehrkraft, Preis, Stripe und Sichtbarkeit
            </h2>
            <p className="text-sm text-brand-600">Nur für Admins sichtbar.</p>
          </div>
          <ActionForm action={updateCourseSettings} className="grid gap-4 text-sm sm:grid-cols-2">
            <input type="hidden" name="courseId" value={course.id} />
            <input type="hidden" name="from" value="einstellungen" />
            <label className="font-medium text-brand-700">
              Preis pro Monat in € (0 = kostenlos)
              <input name="price" inputMode="decimal" defaultValue={euro(course.priceCents)} className={INPUT} />
            </label>
            <label className="font-medium text-brand-700">
              Stripe-Preis-ID (monatlich, price_...)
              <input name="stripePriceId" defaultValue={course.stripePriceId ?? ""} className={`${INPUT} font-mono`} />
            </label>
            <label className="font-medium text-brand-700">
              Einmalige Anmeldegebühr in € (leer = keine)
              <input name="signupFee" inputMode="decimal" defaultValue={euro(course.signupFeeCents)} className={INPUT} />
            </label>
            <label className="font-medium text-brand-700">
              Stripe-Preis-ID der Gebühr (einmalig, price_...)
              <input
                name="signupFeePriceId"
                defaultValue={course.signupFeePriceId ?? ""}
                className={`${INPUT} font-mono`}
              />
            </label>
            <label className="font-medium text-brand-700 sm:col-span-2">
              Lehrkraft
              <select name="teacherId" defaultValue={course.teacherId} className={`${INPUT} sm:w-1/2`}>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.muslimName ? `${t.name} (${t.muslimName})` : t.name}
                    {t.role === "ADMIN" ? " – Admin" : ""}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-xs font-normal text-brand-600">
                Neue Stunden entstehen im Zoom-Konto der gewählten Lehrkraft. Schon angelegte Zoom-Meetings bleiben im Konto der bisherigen Lehrkraft.
              </span>
            </label>
            <div className="space-y-1 sm:col-span-2">
              <input type="hidden" name="familyPricingField" value="1" />
              <label className="flex items-center gap-2 font-medium text-brand-700">
                <input type="checkbox" name="familyPricing" defaultChecked={course.familyPricing} />
                Quran-Kinderkurs mit Familienpreis
              </label>
              <p className="pl-6 text-xs text-brand-600">
                Alle Quran-Kinderkurse mit Familienpreis nutzen dieselbe Stripe-Preis-ID: einen gestaffelten Monatspreis
                (1. Platz 20 €, 2. Platz 15 €, 3. Platz 10 €, ab dem 4. Platz 0 €, also 20 / 35 / 45 €). Eine Familie bekommt dafür ein
                gemeinsames Abo über alle diese Kurse. „Preis pro Monat“ ist dann der Preis für den ersten Platz.
              </p>
            </div>
            <label className="flex items-center gap-2 font-medium text-brand-700 sm:col-span-2">
              <input type="checkbox" name="isHidden" defaultChecked={course.isHidden} />
              Versteckt (nur über geheimen Link erreichbar)
            </label>
            <SubmitButton wrapperClassName="sm:col-span-2">Speichern</SubmitButton>
          </ActionForm>
          {secretLink && (
            <div className="border-t border-brand-200 pt-4 text-sm">
              <p className="text-brand-700">Geheimer Link (der Kurs muss außerdem veröffentlicht sein):</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <code className="break-all bg-brand-50 px-2 py-1">{secretLink}</code>
                <CopyButton text={secretLink} />
                <form action={regenerateAccessCode}>
                  <input type="hidden" name="courseId" value={course.id} />
                  <button className="underline">Neuen Link erzeugen</button>
                </form>
              </div>
            </div>
          )}
        </section>
      )}

      <section aria-labelledby="status" className={SECTION}>
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="status" className="text-lg font-semibold text-azure-800">
            Kursstatus
          </h2>
          <CourseStatusBadge course={course} />
        </div>
        <ol className="space-y-1 text-sm text-brand-700">
          {(
            [
              ["DRAFT", "Entwurf: nur für das Team sichtbar, nicht buchbar."],
              ["OPEN", "Anmeldung offen: auf der Website, buchbar, die Terminserien stehen im Stundenplan."],
              ["RUNNING", "Läuft: Die Stunden mit Zoom-Link sind angelegt, die Teilnehmer werden erinnert. Bleibt buchbar, solange der Kurs veröffentlicht ist."],
            ] as const
          ).map(([key, text], i) => (
            <li key={key} className={courseStatus(course) === key ? "font-semibold text-brand-900" : ""}>
              {i + 1}. {text}
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-4">
          <form action={togglePublish}>
            <input type="hidden" name="courseId" value={course.id} />
            <button className="border border-azure-800 px-4 py-2 text-sm font-medium text-azure-800 transition hover:bg-azure-800 hover:text-white">
              {course.isPublished ? "Auf Entwurf setzen" : "Zur Anmeldung öffnen"}
            </button>
          </form>
          {!course.startedAt && (
            <Link href={`/teacher/courses/${course.id}/sitzungen`} className="text-sm font-medium text-azure-800 underline">
              Kurs starten (Reiter Sitzungen)
            </Link>
          )}
        </div>
      </section>

      {course.quranStage && (
        <section id="aufsteigen" aria-labelledby="aufsteigen-titel" className={SECTION}>
          <div className="flex flex-wrap items-center gap-3">
            <h2 id="aufsteigen-titel" className="text-lg font-semibold text-azure-800">
              Aufsteigen lassen
            </h2>
            <span className="bg-azure-50 px-2 py-0.5 text-xs font-medium text-azure-800">
              Jetzt: {STAGE_LABELS[course.quranStage]}
            </span>
          </div>
          <p className="text-sm text-brand-700">
            Der ganze Kurs wechselt auf eine andere Stufe, z. B. nach der Einstufung auf Level 2 oder am Ende von
            Level 2 auf Level 3. Teilnehmer, Abos und Verlauf bleiben, Stufe und Titel ändern sich.
          </p>
          <form action={promoteCourse} className="space-y-3 text-sm">
            <input type="hidden" name="courseId" value={course.id} />
            <label className="flex flex-col font-medium text-brand-700 sm:w-72">
              Neue Stufe
              <select name="stage" required defaultValue={nextStage(course.quranStage)} className={INPUT}>
                {STAGES.filter((s) => s !== course.quranStage).map((s) => (
                  <option key={s} value={s}>
                    {STAGE_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" name="restart" defaultChecked={Boolean(course.startedAt)} className="mt-1" />
              <span>
                <strong>Neu starten:</strong> bisherige Terminserien beenden (kommende Stunden werden entfernt), der Kurs
                steht danach auf „Anmeldung offen“ und bekommt eine neue Serie.
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" name="reopen" defaultChecked className="mt-1" />
              <span>
                <strong>Zur Anmeldung öffnen,</strong> damit neue Schüler dazukommen können.
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" name="notify" defaultChecked className="mt-1" />
              <span>Teilnehmer per E-Mail informieren ({enrolled})</span>
            </label>
            <ConfirmButton
              message="Den Kurs jetzt aufsteigen lassen? Stufe und Titel ändern sich für alle Teilnehmer."
              className="btn-primary px-4 py-2"
            >
              Aufsteigen lassen
            </ConfirmButton>
          </form>
        </section>
      )}

      <section id="aufloesen" aria-labelledby="aufloesen-titel" className="space-y-3 border border-red-300 bg-white p-6">
        <h2 id="aufloesen-titel" className="text-lg font-semibold text-red-800">
          Kurs auflösen
        </h2>
        <p className="text-sm text-brand-700">
          Teilnehmer ({enrolled}), Eingeladene und Probestunden-Gäste wechseln in Schritten in andere Quran-Kurse
          (anhaken, Zielkurs wählen, übernehmen); jeder bekommt eine E-Mail. Wer am Ende noch eingeschrieben ist, wird
          nach ausdrücklicher Bestätigung ausgetragen. Danach steht der Kurs auf Entwurf und die kommenden Stunden entfallen.
        </p>
        <Link href={`/teacher/courses/${course.id}/aufloesen`} className="inline-block text-sm font-medium text-red-800 underline">
          Kurs auflösen …
        </Link>
      </section>

      <section aria-labelledby="loeschen" className="space-y-3 border border-red-300 bg-white p-6">
        <h2 id="loeschen" className="text-lg font-semibold text-red-800">
          Kurs löschen
        </h2>
        {enrolled > 0 ? (
          <p className="text-sm text-brand-700">
            Ein Kurs mit Teilnehmern lässt sich nicht löschen (Abos und Zahlungen hängen daran). Entferne
            zuerst alle {enrolled} Teilnehmer oder setze den Kurs auf Entwurf.
          </p>
        ) : (
          <>
            <p className="text-sm text-brand-700">
              Löscht den Kurs mit allen Stunden, Terminserien, Probestunden, Einladungen,
              Warteliste und Leseproben. Das lässt sich nicht rückgängig machen.
            </p>
            <RemoveForm
              action={deleteCourse}
              fields={{ courseId: course.id }}
              label="Kurs endgültig löschen"
              message={`Den Kurs „${course.title}“ wirklich endgültig löschen? Alle Sitzungen, Probestunden, Einladungen, die Warteliste und Leseproben werden mitgelöscht.`}
            />
          </>
        )}
      </section>
    </div>
  );
}
