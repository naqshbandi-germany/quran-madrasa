"use client";

import { useState } from "react";

// Zwei-Klick-Loesung fuer YouTube/Vimeo: Erst nach dem Klick wird das Video vom Anbieter geladen
// (dabei gehen Daten wie die IP-Adresse an ihn). Vorher keine Verbindung zu YouTube/Vimeo.
export function VideoConsent({ embedUrl, label, title }: { embedUrl: string; label: string; title: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div className="relative aspect-video w-full overflow-hidden bg-azure-900">
      {loaded ? (
        <iframe
          src={`${embedUrl}${embedUrl.includes("?") ? "&" : "?"}autoplay=1`}
          title={title}
          className="absolute inset-0 h-full w-full"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-white">
          <button type="button" onClick={() => setLoaded(true)} className="btn-primary px-5 py-2.5 text-base">
            ▶ Video laden
          </button>
          <p className="max-w-md text-sm text-white/85">
            Beim Laden werden Daten (z. B. deine IP-Adresse) an {label} übertragen. Mehr dazu in der Datenschutzerklärung.
          </p>
        </div>
      )}
    </div>
  );
}
