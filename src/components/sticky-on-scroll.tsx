"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

// Seitenkopf, der beim Scrollen im festen Kopfbereich (unter der Brotkrumen-Zeile, siehe
// src/app/(app)/layout.tsx, Element #sticky-page-bar) als kompakte Leiste erscheint: kleiner Titel,
// dazu die Knoepfe und ggf. der Zeitzonen-Umschalter. Erst wenn der eigentliche Kopf aus dem Bild
// gescrollt ist; nur auf grossen Bildschirmen (dort ist der Kopfbereich fest).
export function StickyOnScroll({
  title,
  actions,
  extra,
  children,
}: {
  title: React.ReactNode;
  actions?: React.ReactNode;
  extra?: React.ReactNode;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Der Kopfbereich ist oben fest; "aus dem Bild" heisst: unter ihm verschwunden.
    const header = document.getElementById("app-header");
    const top = header ? header.getBoundingClientRect().height : 0;
    const observer = new IntersectionObserver(
      ([entry]) => setHidden(!entry.isIntersecting && entry.boundingClientRect.top < top),
      { rootMargin: `-${Math.round(top)}px 0px 0px 0px` },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Erst nach dem Scrollen (nur im Browser) wird die Leiste in den Kopfbereich gesetzt.
  const slot = hidden ? document.getElementById("sticky-page-bar") : null;

  return (
    <>
      <div ref={ref}>{children}</div>
      {slot &&
        createPortal(
          <div className="mx-auto hidden max-w-screen-2xl items-center justify-between gap-4 px-4 py-2 sm:px-8 lg:flex">
            <p className="min-w-0 truncate text-lg font-semibold text-azure-800">{title}</p>
            <div className="flex shrink-0 items-center gap-3">
              {extra}
              {actions}
            </div>
          </div>,
          slot,
        )}
    </>
  );
}
