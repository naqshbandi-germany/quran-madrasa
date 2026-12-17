"use client";

import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";

// Eigener PDF-Betrachter (pdf.js) statt des Browser-Betrachters: sieht ueberall gleich aus, zeigt auch
// auf dem iPhone alle Seiten und passt zur Seite. Seiten werden erst gezeichnet, wenn sie in die Naehe
// des sichtbaren Bereichs kommen. Klappt das Laden nicht (sehr alter Browser), bleiben Oeffnen und
// Herunterladen.
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const BUTTON =
  "inline-flex h-8 min-w-8 items-center justify-center rounded px-2 text-sm text-azure-800 hover:bg-brand-100 disabled:opacity-40 disabled:hover:bg-transparent";

// nur im Betrachter scrollen, nicht die ganze Seite
function scrollToPage(box: HTMLElement | null, page: number) {
  const el = box?.querySelector<HTMLElement>(`[data-page="${page}"]`);
  if (box && el) box.scrollTo({ top: el.offsetTop - 16 });
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

function LazyPage({
  pageNumber,
  width,
  ratio,
}: {
  pageNumber: number;
  width: number;
  ratio: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(pageNumber <= 2);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([e]) => e.isIntersecting && setNear(true),
      {
        root: el.closest("[data-pdf-scroll]"),
        rootMargin: "800px 0px",
      },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      data-page={pageNumber}
      className="mx-auto bg-white shadow-[0_1px_3px_rgb(0_0_0/0.12),0_4px_16px_rgb(0_0_0/0.06)]"
      style={{ width, minHeight: Math.round(width * ratio) }}
    >
      {near && (
        // eigene Suspense-Grenze je Seite: eine ladende Seite baut nicht die anderen neu auf
        <Suspense
          fallback={<div style={{ height: Math.round(width * ratio) }} />}
        >
          <Page
            pageNumber={pageNumber}
            width={width}
            loading={<div style={{ height: Math.round(width * ratio) }} />}
            renderAnnotationLayer
            renderTextLayer
          />
        </Suspense>
      )}
    </div>
  );
}

export default function PdfViewer({
  src,
  downloadUrl,
  title,
  showTitle = true,
  height = "75vh",
}: {
  src: string;
  downloadUrl: string;
  title: string;
  showTitle?: boolean;
  height?: string;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState(0);
  const [ratio, setRatio] = useState(1.414);
  const [current, setCurrent] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [available, setAvailable] = useState(0);
  const [failed, setFailed] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  // verfuegbare Breite messen (aendert sich bei Drehen des Handys und im Vollbild)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setAvailable(Math.floor(e.contentRect.width)),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onChange = () =>
      setFullscreen(document.fullscreenElement === frameRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // aktuelle Seite = die Seite, die das obere Drittel des Bereichs schneidet
  const currentRef = useRef(1);
  function showPage(page: number) {
    currentRef.current = page;
    setCurrent(page);
  }
  function onScroll() {
    const box = scrollRef.current;
    if (!box) return;
    const line = box.scrollTop + box.clientHeight / 3;
    let page = 1;
    box.querySelectorAll<HTMLElement>("[data-page]").forEach((el) => {
      if (el.offsetTop <= line) page = Number(el.dataset.page);
    });
    if (page !== currentRef.current) showPage(page);
  }

  // Seitenbreite: auf breiten Bildschirmen hoechstens 820 px (gut lesbar), beim Zoomen breiter
  const base = Math.min(Math.max(available, 200), 820);
  const width = Math.round(base * zoom);
  const zoomIndex = ZOOM_STEPS.indexOf(zoom);

  // Beim Zoomen, Drehen oder Vollbild auf der aktuellen Seite bleiben
  useLayoutEffect(() => {
    if (currentRef.current > 1)
      scrollToPage(scrollRef.current, currentRef.current);
  }, [width]);

  function goTo(page: number) {
    const target = Math.min(Math.max(page, 1), pages);
    scrollToPage(scrollRef.current, target);
    showPage(target);
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void frameRef.current?.requestFullscreen?.();
  }

  const canFullscreen =
    typeof document !== "undefined" && Boolean(document.fullscreenEnabled);

  return (
    <div
      ref={frameRef}
      className="flex flex-col overflow-hidden border border-brand-200 bg-white"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-brand-200 bg-white px-3 py-1.5">
        {showTitle && (
          <p
            className="mr-auto min-w-0 truncate text-sm font-semibold text-azure-800"
            dir="auto"
            title={title}
          >
            {title}
          </p>
        )}
        <div
          className={`flex items-center gap-1 ${showTitle ? "" : "mr-auto"}`}
        >
          <button
            type="button"
            className={BUTTON}
            onClick={() => goTo(current - 1)}
            disabled={current <= 1}
            aria-label="Vorige Seite"
          >
            ‹
          </button>
          <span className="whitespace-nowrap text-sm tabular-nums text-brand-700">
            Seite {pages ? current : "–"} von {pages || "–"}
          </span>
          <button
            type="button"
            className={BUTTON}
            onClick={() => goTo(current + 1)}
            disabled={!pages || current >= pages}
            aria-label="Nächste Seite"
          >
            ›
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className={BUTTON}
            onClick={() => setZoom(ZOOM_STEPS[zoomIndex - 1])}
            disabled={zoomIndex <= 0}
            aria-label="Verkleinern"
          >
            −
          </button>
          <button
            type="button"
            className={`${BUTTON} w-16 whitespace-nowrap tabular-nums`}
            onClick={() => setZoom(1)}
            title="Auf Breite zurücksetzen"
          >
            {`${Math.round(zoom * 100)}\u00a0%`}
          </button>
          <button
            type="button"
            className={BUTTON}
            onClick={() => setZoom(ZOOM_STEPS[zoomIndex + 1])}
            disabled={zoomIndex >= ZOOM_STEPS.length - 1}
            aria-label="Vergrößern"
          >
            +
          </button>
          <span className="mx-1 h-5 w-px bg-brand-200" aria-hidden />
          {canFullscreen && (
            <button
              type="button"
              className={BUTTON}
              onClick={toggleFullscreen}
              aria-label={fullscreen ? "Vollbild beenden" : "Vollbild"}
              title={fullscreen ? "Vollbild beenden" : "Vollbild"}
            >
              <Icon d={fullscreen ? "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" : "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"} />
              <span className="ml-1.5 hidden sm:inline">{fullscreen ? "Vollbild beenden" : "Vollbild"}</span>
            </button>
          )}
          <a href={downloadUrl} className={BUTTON} aria-label="Herunterladen" title="Herunterladen">
            <Icon d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" />
            <span className="ml-1.5 hidden sm:inline">Herunterladen</span>
          </a>
        </div>
      </div>

      <div
        ref={scrollRef}
        data-pdf-scroll
        onScroll={onScroll}
        className="relative overflow-auto bg-brand-100/70 px-2 py-4 sm:px-4"
        style={{
          height: fullscreen ? "100%" : height,
          flex: fullscreen ? "1 1 auto" : undefined,
        }}
      >
        {failed ? (
          <div className="mx-auto max-w-md py-16 text-center text-sm text-brand-700">
            <p>Die Vorschau lässt sich in diesem Browser nicht anzeigen.</p>
            <p className="mt-3 space-x-3">
              <a
                href={src}
                target="_blank"
                rel="noopener"
                className="font-semibold text-azure-800 underline"
              >
                Im Browser öffnen
              </a>
              <a
                href={downloadUrl}
                className="font-semibold text-azure-800 underline"
              >
                Herunterladen
              </a>
            </p>
          </div>
        ) : (
          available > 0 && (
            <Document
              file={src}
              loading={
                <p className="py-16 text-center text-sm text-brand-600">
                  PDF wird geladen …
                </p>
              }
              error={
                <p className="py-16 text-center text-sm text-brand-600">
                  PDF konnte nicht geladen werden.
                </p>
              }
              onLoadSuccess={async (doc) => {
                setPages(doc.numPages);
                const first = await doc.getPage(1);
                const vp = first.getViewport({ scale: 1 });
                setRatio(vp.height / vp.width);
              }}
              onLoadError={() => setFailed(true)}
              className="flex w-max min-w-full flex-col gap-4"
            >
              {Array.from({ length: pages }, (_, i) => (
                <LazyPage
                  key={i + 1}
                  pageNumber={i + 1}
                  width={width}
                  ratio={ratio}
                />
              ))}
            </Document>
          )
        )}
      </div>
    </div>
  );
}
