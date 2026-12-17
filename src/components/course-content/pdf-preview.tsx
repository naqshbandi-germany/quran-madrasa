"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

// pdf.js wird nur geladen, wenn wirklich ein PDF angezeigt wird (eigenes Paket, nicht im Seitenbundle).
const PdfViewer = dynamic(() => import("@/components/course-content/pdf-viewer"), {
  ssr: false,
  loading: () => <div className="h-[75vh] border border-brand-200 bg-brand-100/70" />,
});

export function PdfPreview(props: { src: string; downloadUrl: string; title: string; showTitle?: boolean }) {
  return <PdfViewer {...props} />;
}

// Im Verzeichnis: Vorschau erst auf Klick, damit eine Liste mit vielen PDFs schnell bleibt
export function PdfToggle({ src, downloadUrl, title }: { src: string; downloadUrl: string; title: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-2">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="text-sm font-semibold text-azure-800 underline">
        {open ? "Vorschau schließen" : "Vorschau anzeigen"}
      </button>
      {open && <PdfViewer src={src} downloadUrl={downloadUrl} title={title} showTitle={false} height="70vh" />}
    </div>
  );
}
