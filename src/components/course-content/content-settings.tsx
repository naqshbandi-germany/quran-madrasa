import type { CourseFormat } from "@prisma/client";

import type { ContentMode } from "@/lib/course-content-access";
import { setContentMode, setCourseFormat } from "@/lib/course-content-actions";

// Abschnitt "Kursaufbau" unter Einstellungen: Schalter (nur Admins, Entscheidung E1) und
// Format Themen/Wochen (Lehrkraft und Admin, Entscheidung E6).

const MODES: { value: ContentMode; label: string; text: string }[] = [
  { value: "OFF", label: "Aus", text: "Wie bisher: Teilnehmer, Sitzungen, Nachrichten. Angelegte Inhalte bleiben gespeichert." },
  { value: "TEAM", label: "Team", text: "Lehrkraft und Admins sehen die neue Kursseite und bauen sie auf. Teilnehmer merken nichts." },
  { value: "ON", label: "An", text: "Teilnehmer sehen die Kursseite in ihrem Bereich, den bisherigen Lernverlauf unter „Bewertungen“." },
];

const FORMATS: { value: CourseFormat; label: string; text: string }[] = [
  { value: "TOPICS", label: "Themen", text: "Abschnitte frei benannt, z. B. nach Suren oder Tadschwid-Regeln." },
  { value: "WEEKS", label: "Wochen", text: "Neue Abschnitte heißen „Woche n“ mit Datum ab Kursbeginn." },
];

const OPTION = "flex cursor-pointer flex-col gap-0.5 border p-3 text-left aria-pressed:border-azure-800 aria-pressed:bg-azure-50";

export function ContentSettings({ courseId, mode, format, isAdmin }: { courseId: string; mode: ContentMode; format: CourseFormat; isAdmin: boolean }) {
  return (
    <section aria-labelledby="kursaufbau" className="space-y-5 border border-gold-400/40 bg-white p-6">
      <div>
        <h2 id="kursaufbau" className="text-lg font-semibold text-azure-800">
          Kursaufbau
        </h2>
        <p className="mt-1 text-sm text-brand-600">Kursseite mit Abschnitten und Inhalten wie in Moodle. Im Aufbau, deshalb zunächst ausprobieren mit „Team“.</p>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-brand-800">Schalter{!isAdmin && " (stellen die Admins um)"}</h3>
        {isAdmin ? (
          <form action={setContentMode} className="mt-2 grid gap-2 sm:grid-cols-3">
            <input type="hidden" name="courseId" value={courseId} />
            {MODES.map((m) => (
              <button key={m.value} name="mode" value={m.value} aria-pressed={mode === m.value} className={`${OPTION} border-brand-300`}>
                <span className="font-semibold text-azure-800">{m.label}</span>
                <span className="text-xs text-brand-700">{m.text}</span>
              </button>
            ))}
          </form>
        ) : (
          <p className="mt-1 text-sm text-brand-700">Aktuell: {MODES.find((m) => m.value === mode)?.label}</p>
        )}
      </div>

      {mode !== "OFF" && (
        <div>
          <h3 className="text-sm font-semibold text-brand-800">Format</h3>
          <form action={setCourseFormat} className="mt-2 grid gap-2 sm:grid-cols-2">
            <input type="hidden" name="courseId" value={courseId} />
            {FORMATS.map((f) => (
              <button key={f.value} name="format" value={f.value} aria-pressed={format === f.value} className={`${OPTION} border-brand-300`}>
                <span className="font-semibold text-azure-800">{f.label}</span>
                <span className="text-xs text-brand-700">{f.text}</span>
              </button>
            ))}
          </form>
          <p className="mt-1 text-xs text-brand-600">Umstellen ändert keine vorhandenen Abschnitte, nur die Titel neuer Abschnitte.</p>
        </div>
      )}
    </section>
  );
}
