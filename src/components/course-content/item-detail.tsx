import { PdfPreview, PdfToggle } from "@/components/course-content/pdf-preview";
import { RichText } from "@/components/rich-text";
import { VideoConsent } from "@/components/course-content/video-consent";
import { FILE_KIND_LABELS, fileKindOf, parseVideoUrl } from "@/lib/course-media";
import { formatBytes } from "@/lib/media";

// Inhalt einer Aktivitaet auf ihrer eigenen Seite (Lehrkraft und Teilnehmer gleich):
// Beschreibung, Dateien mit Vorschau bzw. Player, Link, Video nach Klick.

type DetailFile = {
  courseFile: { id: string; title: string; fileName: string; storedFile: { mimeType: string; sizeBytes: number } };
};

export type DetailItem = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  url: string | null;
  files: DetailFile[];
};

function fileUrl(itemId: string, fileId: string, download = false) {
  return `/api/kurs/datei/${itemId}/${fileId}${download ? "?download=1" : ""}`;
}

function FilePreview({ itemId, file }: { itemId: string; file: DetailFile["courseFile"] }) {
  const kind = fileKindOf(file.storedFile.mimeType);
  const src = fileUrl(itemId, file.id);
  switch (kind) {
    case "pdf":
      return <PdfToggle src={src} downloadUrl={fileUrl(itemId, file.id, true)} title={file.title} />;
    case "image":
      // eslint-disable-next-line @next/next/no-img-element -- geschuetzte Datei ueber eigene Route
      return <img src={src} alt={file.title} className="max-h-[70vh] max-w-full border border-brand-200" loading="lazy" />;
    case "audio":
      return <audio controls preload="metadata" src={src} className="w-full" />;
    case "video":
      return <video controls preload="metadata" src={src} className="max-h-[70vh] w-full bg-black" />;
    default:
      return null;
  }
}

function FileBlock({ itemId, file }: { itemId: string; file: DetailFile["courseFile"] }) {
  const kind = fileKindOf(file.storedFile.mimeType);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold text-azure-800" dir="auto">
          {file.title}
        </p>
        <p className="text-sm text-brand-600">
          {FILE_KIND_LABELS[kind]} · {formatBytes(file.storedFile.sizeBytes)} ·{" "}
          <a href={fileUrl(itemId, file.id, true)} className="text-azure-800 underline">
            Herunterladen
          </a>
        </p>
      </div>
      <FilePreview itemId={itemId} file={file} />
    </div>
  );
}

export function ItemDetail({ item }: { item: DetailItem }) {
  const video = item.type === "VIDEO" && item.url ? parseVideoUrl(item.url) : null;
  const single = item.type === "FILE";
  // Einzelne PDF-Datei: Betrachter ohne zusaetzlichen Rahmen, der Titel steht schon als Ueberschrift
  const soloPdf =
    single && item.files.length === 1 && fileKindOf(item.files[0].courseFile.storedFile.mimeType) === "pdf"
      ? item.files[0].courseFile
      : null;
  return (
    <div className="space-y-4">
      {video && <VideoConsent embedUrl={video.embedUrl} label={video.label} title={item.title} />}
      {item.type === "LINK" && item.url && (
        <p>
          <a href={item.url} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold text-azure-800 underline">
            Webseite öffnen ↗
          </a>
        </p>
      )}
      {item.body && (
        <div className="border border-gold-400/40 bg-white p-4 sm:p-6">
          <RichText value={item.body} />
        </div>
      )}
      {soloPdf && (
        <PdfPreview
          src={fileUrl(item.id, soloPdf.id)}
          downloadUrl={fileUrl(item.id, soloPdf.id, true)}
          title={soloPdf.fileName}
          showTitle={false}
        />
      )}
      {!soloPdf && item.files.length > 0 && (
        <ul className="space-y-6 border border-gold-400/40 bg-white p-4 sm:p-6">
          {item.files.map((f) => (
            <li key={f.courseFile.id}>
              <FileBlock itemId={item.id} file={f.courseFile} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
