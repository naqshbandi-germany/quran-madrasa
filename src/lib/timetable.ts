import { WEEKDAY_ORDER } from "@/lib/course-labels";
import {
  hoursAheadOfGermany,
  timeToMinutes,
  toGermanTime,
  toGermanTimeRange,
} from "@/lib/schedule-time";
import { fullName } from "@/lib/names";
import type { IconName } from "@/lib/timetable-art";
import { DEFAULT_TIME_ZONE, teacherTimeZone } from "@/lib/time-zones";

export type BlockPalette = { bg: string; border: string; text: string };

export type TimetableBlock = {
  slug: string;
  title: string;
  shortTitle: string;
  category: string;
  weekday: string;
  startMinutes: number;
  endMinutes: number;
  startTime: string;
  endTime: string;
  note: string | null;
  palette: BlockPalette;
  icon: IconName;
  marked: boolean;
  // Schluessel der Legende (Farbgruppe), damit gefilterte Ansichten nur passende Eintraege zeigen.
  legendKey: string;
  teacherId: string | null;
  teacherName: string | null;
};

export type TimetableTeacher = { id: string; name: string };

export type LegendEntry = { key: string; label: string; palette: BlockPalette; icon: IconName };

type TimetableCourse = {
  slug: string;
  title: string;
  category: string;
  scheduleSlots: { weekday: string; startTime: string; endTime: string; note: string | null }[];
  // Lehrkraft des Kurses: die Stundenplan-Zeiten gelten in ihrer Zeitzone.
  teacher?: { id?: string; name?: string; muslimName?: string | null; timeZone: string | null } | null;
};

// 5-Minuten-Raster, damit auch Termine wie 15:50 oder 17:40 exakt im Raster liegen.
export const ROW_MINUTES = 5;
export const ROW_HEIGHT_PX = 12;

const PALETTES: BlockPalette[] = [
  { bg: "#cfe6fa", border: "#8dc0ec", text: "#12385e" }, // blau
  { bg: "#e0d4f5", border: "#b3a0e0", text: "#3a2468" }, // lila
  { bg: "#f8cfcb", border: "#e49b95", text: "#6b1f1a" }, // rosa
  { bg: "#fbe2ad", border: "#e6bb5e", text: "#5f4208" }, // amber
  { bg: "#f6d3a0", border: "#d9a24a", text: "#58370a" }, // gold
  { bg: "#cfeadb", border: "#92cfb0", text: "#14513a" }, // gruen
];

// Feste Zuordnung wie in der Vorlagen-Grafik: alle Quran-Level teilen sich eine
// Farbe, die uebrigen Kurse haben je eine eigene. Neue Kurse bekommen der Reihe
// nach die uebrigen Farben.
const FIXED_PALETTE_INDEX: Record<string, number> = {
  "Quran-Rezitation": 0,
  "imam-al-ghazali-kurs": 1,
  "shamail-und-seerah": 2,
  "einstieg-fiqh-aqidah": 3,
  "islamische-seelenlehre-charakterbildung": 4,
};

// Icon pro Farbgruppe; unbekannte (neue) Kurse bekommen das neutrale Buch.
const ICON_BY_KEY: Record<string, IconName> = {
  "Quran-Rezitation": "quran",
  "imam-al-ghazali-kurs": "book",
  "shamail-und-seerah": "mosque",
  "einstieg-fiqh-aqidah": "mosque",
  "islamische-seelenlehre-charakterbildung": "mosque",
};

// Kurse mit alternativer Uhrzeit (Ortszeit), im Stundenplan mit * markiert.
const ALTERNATIVE_TIMES = [
  { slug: "imam-al-ghazali-kurs", startTime: "18:00", endTime: "19:00" },
  { slug: "einstieg-fiqh-aqidah", startTime: "18:00", endTime: "19:00" },
];

function colorKey(course: TimetableCourse) {
  return course.category === "Quran-Rezitation" ? course.category : course.slug;
}

function pluralHours(hours: number) {
  return hours === 1 ? "1 Stunde" : `${hours} Stunden`;
}

// Baut die Daten fuer die grafische Wochenansicht und das PDF: Termine in deutscher
// Zeit, Zeitraster begrenzt auf die tatsaechlich belegte Zeitspanne, Farben,
// Legende und Fussnoten.
export function buildTimetable(courses: TimetableCourse[], now: Date = new Date()) {
  const blocks: TimetableBlock[] = [];
  const paletteIndexByKey = new Map<string, number>();
  let nextFreeIndex = Object.keys(FIXED_PALETTE_INDEX).length;
  const alternativeSlugs = new Set(ALTERNATIVE_TIMES.map((a) => a.slug));

  for (const course of courses) {
    const key = colorKey(course);
    if (!paletteIndexByKey.has(key)) {
      const fixed = FIXED_PALETTE_INDEX[key];
      paletteIndexByKey.set(key, fixed ?? nextFreeIndex++ % PALETTES.length);
    }
    const palette = PALETTES[paletteIndexByKey.get(key)!];
    const icon = ICON_BY_KEY[key] ?? "book";

    for (const rawSlot of course.scheduleSlots) {
      const slot = toGermanTime(rawSlot, now, teacherTimeZone(course.teacher));
      const startMinutes = timeToMinutes(slot.startTime);
      const endMinutes = timeToMinutes(slot.endTime);
      blocks.push({
        slug: course.slug,
        title: course.title,
        shortTitle: course.title.split(" – ")[0],
        category: course.category,
        weekday: slot.weekday,
        startMinutes,
        endMinutes,
        startTime: slot.startTime,
        endTime: slot.endTime,
        note: slot.note,
        palette,
        icon,
        marked: alternativeSlugs.has(course.slug),
        legendKey: key,
        teacherId: course.teacher?.id ?? null,
        teacherName: course.teacher?.name ? fullName({ name: course.teacher.name, muslimName: course.teacher.muslimName }) : null,
      });
    }
  }

  // Lehrkraefte mit mindestens einem Termin, fuer den Filter im Stundenplan.
  const teacherMap = new Map<string, string>();
  for (const block of blocks) {
    if (block.teacherId && block.teacherName) teacherMap.set(block.teacherId, block.teacherName);
  }
  const teachers: TimetableTeacher[] = [...teacherMap]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "de"));

  const legend: LegendEntry[] = [];
  const seenKeys = new Set<string>();
  for (const course of courses) {
    const key = colorKey(course);
    if (seenKeys.has(key) || !blocks.some((b) => b.slug === course.slug)) continue;
    seenKeys.add(key);
    legend.push({
      key,
      label: key === course.category ? course.category : course.title,
      palette: PALETTES[paletteIndexByKey.get(key)!],
      icon: ICON_BY_KEY[key] ?? "book",
    });
  }
  legend.sort((a, b) => PALETTES.indexOf(a.palette) - PALETTES.indexOf(b.palette));

  // Hinweis auf Lehrkraefte in anderen Zeitzonen (z. B. Nordzypern), damit die Zeiten klar sind.
  const otherZones = [...new Set(courses.map((c) => teacherTimeZone(c.teacher)))].filter((tz) => tz !== DEFAULT_TIME_ZONE);
  const footnotes = [
    otherZones.includes("Asia/Famagusta")
      ? `Alle Zeiten in deutscher Zeit (MEZ/MESZ). Ein Teil des Unterrichts findet zu festen Zeiten in Nordzypern statt; dort ist es ${pluralHours(hoursAheadOfGermany("Asia/Famagusta", now))} später als in Deutschland.`
      : "Alle Zeiten in deutscher Zeit (MEZ/MESZ).",
  ];
  const alternatives = ALTERNATIVE_TIMES.flatMap((alt) => {
    const course = courses.find((c) => c.slug === alt.slug);
    if (!course || !blocks.some((b) => b.slug === alt.slug)) return [];
    const range = toGermanTimeRange(alt.startTime, alt.endTime, now, teacherTimeZone(course.teacher));
    return [`${course.title}: ${range.startTime}–${range.endTime} Uhr`];
  });
  if (alternatives.length > 0) {
    footnotes.push(`* Alternative Zeiten (nur für markierte Kurse): ${alternatives.join(" | ")}`);
  }

  return { ...layoutTimetable(blocks), blocks, legend, footnotes, teachers };
}

// Raster fuer eine Auswahl von Terminen: belegte Wochentage und Zeitspanne auf volle Stunden
// gerundet. Darf auch im Browser verwendet werden (Filter im Stundenplan).
export function layoutTimetable(blocks: TimetableBlock[]) {
  if (blocks.length === 0) {
    return { days: [] as string[], timeMarks: [] as number[], gridStart: 0, gridEnd: 0, totalRows: 0 };
  }

  const minStart = Math.min(...blocks.map((b) => b.startMinutes));
  const maxEnd = Math.max(...blocks.map((b) => b.endMinutes));
  const gridStart = Math.floor(minStart / 60) * 60;
  const gridEnd = Math.ceil(maxEnd / 60) * 60;
  const totalRows = (gridEnd - gridStart) / ROW_MINUTES;

  const timeMarks: number[] = [];
  for (let m = gridStart; m <= gridEnd; m += 30) timeMarks.push(m);

  const days = WEEKDAY_ORDER.filter((day) => blocks.some((b) => b.weekday === day));

  return { days, timeMarks, gridStart, gridEnd, totalRows };
}

export type Timetable = ReturnType<typeof buildTimetable>;

export function minutesToRow(minutes: number, gridStart: number) {
  return Math.floor((minutes - gridStart) / ROW_MINUTES) + 1;
}

export function formatClock(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`;
}
