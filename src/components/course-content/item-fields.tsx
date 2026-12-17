import { DateTimeField } from "@/components/date-time-fields";
import { RichTextEditor } from "@/components/rich-text-editor";
import { SubmitButton } from "@/components/submit-button";

// Felder fuer Textseite, Textfeld und Link (Anlegen und Bearbeiten).

const INPUT = "mt-1 w-full border border-brand-300 bg-white px-3 py-2";
const LABEL = "block text-sm font-medium text-brand-800";

export type SectionOption = { id: string; label: string };

export function ItemFields({
  type,
  sections,
  values,
  submitLabel,
}: {
  type: "PAGE" | "TEXT" | "LINK";
  sections: SectionOption[];
  values: { title?: string; body?: string | null; url?: string | null; sectionId: string; isHidden?: boolean; availableFrom?: string };
  submitLabel: string;
}) {
  return (
    <div className="space-y-5">
      <div>
        <label htmlFor="item-title" className={LABEL}>
          {type === "TEXT" ? "Titel (nur für die Verwaltung, optional)" : "Titel"}
        </label>
        <input id="item-title" name="title" defaultValue={values.title ?? ""} maxLength={200} dir="auto" className={INPUT} required={type !== "TEXT"} />
      </div>

      {type === "LINK" && (
        <div>
          <label htmlFor="item-url" className={LABEL}>
            Adresse der Webseite
          </label>
          <input id="item-url" name="url" type="url" inputMode="url" placeholder="https://" defaultValue={values.url ?? ""} className={INPUT} required />
          <p className="mt-1 text-xs text-brand-600">Nur Adressen mit https:// oder http://. Der Link öffnet sich in einem neuen Fenster.</p>
        </div>
      )}

      <div>
        <label htmlFor="item-body" className={LABEL}>
          {type === "PAGE" ? "Inhalt der Seite" : type === "TEXT" ? "Text (steht direkt auf der Kursseite)" : "Beschreibung (optional)"}
        </label>
        <RichTextEditor id="item-body" name="body" label="Text" defaultValue={values.body} minHeight={type === "LINK" ? "6rem" : "14rem"} />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="item-section" className={LABEL}>
            Abschnitt
          </label>
          <select id="item-section" name="sectionId" defaultValue={values.sectionId} className={INPUT}>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <span className={LABEL} id="item-from-label">
            Erst ab diesem Zeitpunkt zeigen (optional)
          </span>
          <DateTimeField name="availableFrom" defaultValue={values.availableFrom ?? ""} idPrefix="item-from" describedBy="item-from-label" />
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm text-brand-800">
        <input type="checkbox" name="isHidden" defaultChecked={values.isHidden ?? false} className="h-4 w-4" />
        Für Teilnehmer verbergen
      </label>

      <SubmitButton>{submitLabel}</SubmitButton>
    </div>
  );
}
