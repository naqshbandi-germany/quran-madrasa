// Wer sieht was im Kursaufbau (docs/plan-kursaufbau.md, Abschnitt 5.5). Alle Seiten und Aktionen
// pruefen ueber diese Datei. Bewusst ohne Imports und ohne TypeScript-Sonderformen (enum,
// namespace), damit die automatischen Tests sie direkt mit Node laden koennen
// (tests/course-content-access.test.mjs).

export type ContentMode = "OFF" | "TEAM" | "ON";
export type Audience = "PARTICIPANTS" | "GUESTS" | "PUBLIC";

// staff = Lehrkraft des Kurses oder Admin; participant = Konto-Inhaber eines eingeschriebenen
// Teilnehmers; guest = Probestunden-Gast, Eingeladener, Wartender (ab Phase 6); public = alle.
export type Viewer = "staff" | "participant" | "guest" | "public";

type Visible = { isHidden: boolean; availableFrom: Date | null };
type SectionLike = Visible & { audience: Audience };

// Kein Eintrag in CourseContentSettings bedeutet OFF.
export function modeOf(settings: { mode: ContentMode } | null | undefined): ContentMode {
  return settings?.mode ?? "OFF";
}

// Zeigt die Kursverwaltung bzw. die Schuelerseite den neuen Kursaufbau?
export function showsContent(mode: ContentMode, viewer: Viewer) {
  if (viewer === "staff") return mode === "TEAM" || mode === "ON";
  // Gaeste und Oeffentlichkeit erst mit Phase 6; bis dahin nur Teilnehmer.
  return mode === "ON" && viewer === "participant";
}

export function isReleased(entry: Visible, now: Date) {
  return !entry.isHidden && (!entry.availableFrom || entry.availableFrom.getTime() <= now.getTime());
}

const AUDIENCES_FOR: Record<Viewer, Audience[]> = {
  staff: ["PARTICIPANTS", "GUESTS", "PUBLIC"],
  participant: ["PARTICIPANTS", "GUESTS", "PUBLIC"],
  guest: ["GUESTS", "PUBLIC"],
  public: ["PUBLIC"],
};

// Abschnitt sichtbar? Das Team sieht alles, auch Verborgenes. Ein Unterabschnitt ist nur
// sichtbar, wenn auch sein Oberabschnitt sichtbar ist.
export function canSeeSection(viewer: Viewer, section: SectionLike, now: Date, parent?: SectionLike | null): boolean {
  if (viewer === "staff") return true;
  if (parent && !canSeeSection(viewer, parent, now)) return false;
  return AUDIENCES_FOR[viewer].includes(section.audience) && isReleased(section, now);
}

// Abschnitt fuer Teilnehmer sichtbar, aber noch nicht freigegeben: Moodle zeigt dann den Titel
// mit "Nicht verfügbar, bis …". Verborgene Abschnitte erscheinen gar nicht.
export function isUpcomingSection(viewer: Viewer, section: SectionLike, now: Date) {
  if (viewer === "staff" || section.isHidden || !section.availableFrom) return false;
  return AUDIENCES_FOR[viewer].includes(section.audience) && section.availableFrom.getTime() > now.getTime();
}

export function canSeeItem(viewer: Viewer, item: Visible, section: SectionLike, now: Date, parent?: SectionLike | null) {
  if (viewer === "staff") return true;
  return canSeeSection(viewer, section, now, parent) && isReleased(item, now);
}

// Nur https- und http-Links werden gespeichert und angezeigt (kein javascript:, data: usw.).
export function safeUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}
