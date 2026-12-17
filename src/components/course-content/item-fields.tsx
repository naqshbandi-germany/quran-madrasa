import { DateTimeField } from "@/components/date-time-fields";
import { RichTextEditor } from "@/components/rich-text-editor";
import { SubmitButton } from "@/components/submit-button";
import { FILE_KIND_LABELS, fileKindOf } from "@/lib/course-media";
import { ALLOWED_EXTENSIONS, formatBytes } from "@/lib/media";

// Felder fuer alle Inhalte des Kursaufbaus (Anlegen und Bearbeiten).

export type ItemFieldType = "PAGE" | "TEXT" | "LINK" | "FILE" | "FOLDER" | "VIDEO";
export type FileOption = { id: string; title: string; fileName: string; mimeType: string; sizeBytes: number };
export type FileChoices = {
  courseFiles: FileOption[];
  mediaFiles: FileOption[];
  selected: string[];
  maxUploadBytes: number;
};

const INPUT = "mt-1 w-full border border-brand-300 bg-white px-3 py-2";
const LABEL = "block text-sm font-medium text-brand-800";

export type SectionOption = { id: string; label: string };

export function ItemFields({
  type,
  sections,
  values,
  submitLabel,
  files,
}: {
  type: ItemFieldType;
  sections: SectionOption[];
  files?: FileChoices;
  values: { title?: string; body?: string | null; url?: string | null; sectionId: string; isHidden?: boolean; availableFrom?: string };
  submitLabel: string;
}) {
  return (
    <div className="space-y-5">
      <div>
        <label htmlFor="item-title" className={LABEL}>
          {type === "TEXT" ? "Titel (nur für die Verwaltung, optional)" : type === "FILE" ? "Titel (optional, sonst der Name der Datei)" : "Titel"}
        </label>
        <input id="item-title" name="title" defaultValue={values.title ?? ""} maxLength={200} dir="auto" className={INPUT} required={type !== "TEXT" && type !== "FILE"} />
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

      {type === "VIDEO" && (
        <div>
          <label htmlFor="item-url" className={LABEL}>
            Link zum Video auf YouTube oder Vimeo
          </label>
          <input id="item-url" name="url" type="url" inputMode="url" placeholder="https://www.youtube.com/watch?v=…" defaultValue={values.url ?? ""} className={INPUT} required />
          <p className="mt-1 text-xs text-brand-600">
            Das Video wird erst geladen, wenn jemand auf „Video laden“ klickt (Datenschutz). YouTube läuft über youtube-nocookie.com.
          </p>
        </div>
      )}

      {(type === "FILE" || type === "FOLDER") && files && <FilePicker type={type} files={files} />}

      <div>
        <label htmlFor="item-body" className={LABEL}>
          {type === "PAGE" ? "Inhalt der Seite" : type === "TEXT" ? "Text (steht direkt auf der Kursseite)" : "Beschreibung (optional)"}
        </label>
        <RichTextEditor id="item-body" name="body" label="Text" defaultValue={values.body} minHeight={type === "PAGE" || type === "TEXT" ? "14rem" : "6rem"} />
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

const FIELDSET = "space-y-2 border border-brand-200 p-3";

function FileList({ name, options, selected, single }: { name: string; options: FileOption[]; selected: string[]; single: boolean }) {
  return (
    <ul className="max-h-72 space-y-1 overflow-y-auto">
      {options.map((f) => (
        <li key={f.id}>
          <label className="flex items-start gap-2 text-sm text-brand-800">
            <input type="checkbox" name={name} value={f.id} defaultChecked={selected.includes(f.id)} className="mt-0.5 h-4 w-4 shrink-0" data-single={single || undefined} />
            <span className="min-w-0">
              <span className="font-medium" dir="auto">
                {f.title}
              </span>
              <span className="block text-xs text-brand-600">
                {FILE_KIND_LABELS[fileKindOf(f.mimeType)]} · {f.fileName} · {formatBytes(f.sizeBytes)}
              </span>
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}

// Dateien waehlen: schon im Kurs vorhandene Dateien, eigene Mediathek oder neu hochladen.
function FilePicker({ type, files }: { type: "FILE" | "FOLDER"; files: FileChoices }) {
  const single = type === "FILE";
  return (
    <div className="space-y-3">
      <p className={LABEL}>{single ? "Datei (genau eine)" : "Dateien des Verzeichnisses"}</p>
      <div className="space-y-2 border border-brand-200 p-3">
        <label htmlFor="item-uploads" className="text-sm font-medium text-brand-800">
          Neu hochladen
        </label>
        <input
          id="item-uploads"
          name="uploads"
          type="file"
          multiple={!single}
          accept={ALLOWED_EXTENSIONS.map((e) => "." + e).join(",")}
          className="block w-full text-sm file:mr-3 file:border-0 file:bg-brand-100 file:px-3 file:py-1.5 file:font-medium file:text-brand-700"
        />
        <p className="text-xs text-brand-600">
          Erlaubt: {ALLOWED_EXTENSIONS.join(", ")}. Höchstens {formatBytes(files.maxUploadBytes)} je Datei. Die Datei gehört danach dem Kurs.
        </p>
      </div>
      {files.courseFiles.length > 0 && (
        <fieldset className={FIELDSET}>
          <legend className="px-1 text-sm font-medium text-brand-800">Schon im Kurs</legend>
          <FileList name="courseFileIds" options={files.courseFiles} selected={files.selected} single={single} />
        </fieldset>
      )}
      {files.mediaFiles.length > 0 && (
        <fieldset className={FIELDSET}>
          <legend className="px-1 text-sm font-medium text-brand-800">Aus meiner Mediathek</legend>
          <FileList name="mediaFileIds" options={files.mediaFiles} selected={[]} single={single} />
          <p className="text-xs text-brand-600">Wird als Kursdatei übernommen. Löschen in der Mediathek ändert am Kurs nichts.</p>
        </fieldset>
      )}
    </div>
  );
}
