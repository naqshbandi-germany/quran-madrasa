// Vorschau einer Mail (Lehrkraft vor dem Versand, Admin beim Bearbeiten der Texte). Deutlich als
// Vorschau gekennzeichnet: gestrichelter Rahmen, Hinweis "nur zur Ansicht", Links und Buttons
// sind nicht anklickbar und der Button ist ausgegraut, damit niemand die Vorschau mit der Seite
// verwechselt oder versehentlich z. B. "Einladung annehmen" klickt.

const PREVIEW_CSS =
  "a{pointer-events:none;cursor:default}" +
  'a[style*="background"]{background:#9aa3ad !important;color:#fff !important}' +
  "body{margin:16px;background:#fff}";

export function EmailPreviewFrame({ html, className = "h-[24rem]" }: { html: string; className?: string }) {
  return (
    <div className="border-2 border-dashed border-brand-300 bg-brand-50 p-2">
      <p className="mb-2 flex flex-wrap items-center gap-2 text-xs text-brand-700">
        <span className="bg-brand-700 px-1.5 py-0.5 font-semibold uppercase tracking-wide text-white">Vorschau</span>
        So sieht die Mail beim Empfänger aus. Nur zur Ansicht: Links und Buttons funktionieren erst in der echten Mail.
      </p>
      <iframe
        title="Vorschau der E-Mail (nur zur Ansicht)"
        sandbox=""
        tabIndex={-1}
        srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>${PREVIEW_CSS}</style></head><body>${html}</body></html>`}
        className={`w-full border border-brand-200 bg-white ${className}`}
      />
    </div>
  );
}
