// Reine Hilfsfunktionen fuer Dateien und Videos im Kursaufbau (Phase 2). Ohne Imports, damit
// die Tests (tests/course-media.test.mjs) sie direkt laden koennen.

export type FileKind = "pdf" | "image" | "audio" | "video" | "doc";

export function fileKindOf(mimeType: string): FileKind {
  if (mimeType === "application/pdf") return "pdf";
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("audio/")) return "audio";
  if (mimeType.startsWith("video/")) return "video";
  return "doc";
}

export const FILE_KIND_LABELS: Record<FileKind, string> = {
  pdf: "PDF",
  image: "Bild",
  audio: "Audio",
  video: "Video",
  doc: "Dokument",
};

// Im Browser anzeigen statt herunterladen (Vorschau bzw. Player)
export function showsInline(mimeType: string) {
  return fileKindOf(mimeType) !== "doc";
}

export type VideoRef = { provider: "youtube" | "vimeo"; id: string; embedUrl: string; label: string };

// Erkennt YouTube- und Vimeo-Links und liefert die Einbett-Adresse. YouTube ueber
// youtube-nocookie.com, Vimeo mit dnt=1 (kein Tracking). Andere Adressen: null.
export function parseVideoUrl(raw: string): VideoRef | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase().replace(/^www\.|^m\./, "");
  const parts = url.pathname.split("/").filter(Boolean);

  let youtubeId: string | null = null;
  if (host === "youtu.be") youtubeId = parts[0] ?? null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "music.youtube.com") {
    if (parts[0] === "watch") youtubeId = url.searchParams.get("v");
    else if (["embed", "shorts", "live", "v"].includes(parts[0] ?? "")) youtubeId = parts[1] ?? null;
  }
  if (youtubeId !== null) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(youtubeId)) return null;
    const start = Number.parseInt(url.searchParams.get("t") ?? url.searchParams.get("start") ?? "", 10);
    const query = Number.isFinite(start) && start > 0 ? `?start=${start}` : "";
    return { provider: "youtube", id: youtubeId, embedUrl: `https://www.youtube-nocookie.com/embed/${youtubeId}${query}`, label: "YouTube" };
  }

  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = parts.find((p) => /^\d{5,12}$/.test(p));
    if (!id) return null;
    return { provider: "vimeo", id, embedUrl: `https://player.vimeo.com/video/${id}?dnt=1`, label: "Vimeo" };
  }
  return null;
}
