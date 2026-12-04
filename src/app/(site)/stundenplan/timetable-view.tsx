"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import { WEEKDAY_LABELS, WEEKDAY_SHORT } from "@/lib/course-labels";
import {
  formatClock,
  layoutTimetable,
  minutesToRow,
  ROW_HEIGHT_PX,
  ROW_MINUTES,
  type Timetable,
  type TimetableBlock,
} from "@/lib/timetable";
import { TimetableIcon } from "./timetable-icon";

const HOUR_LINE = "#ddd3bb";
const HALF_HOUR_LINE = "#eee8d8";
const ALL_TEACHERS = "";

type ViewMode = "week" | "day";

// Heutiger Wochentag in deutscher Zeit, z. B. "MONDAY".
function todayInGermany() {
  return new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "Europe/Berlin" })
    .format(new Date())
    .toUpperCase();
}

// Wochen- oder Tagesansicht des Stundenplans, wahlweise nur fuer eine Lehrkraft. Gefiltert wird im
// Browser, damit die Seite statisch (ISR) bleiben kann.
export function TimetableView({ timetable }: { timetable: Timetable }) {
  const { blocks: allBlocks, legend: allLegend, footnotes: allFootnotes, teachers } = timetable;
  const [teacherId, setTeacherId] = useState(ALL_TEACHERS);
  const [mode, setMode] = useState<ViewMode>("week");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const teacherBlocks =
    teacherId === ALL_TEACHERS ? allBlocks : allBlocks.filter((block) => block.teacherId === teacherId);
  const availableDays = layoutTimetable(teacherBlocks).days;
  const activeDay = selectedDay && availableDays.includes(selectedDay) ? selectedDay : availableDays[0];
  const blocks = mode === "day" ? teacherBlocks.filter((block) => block.weekday === activeDay) : teacherBlocks;
  const { days, timeMarks, gridStart, totalRows } = layoutTimetable(blocks);
  const legendKeys = new Set(blocks.map((block) => block.legendKey));
  const legend = allLegend.filter((entry) => legendKeys.has(entry.key));
  // Fussnote zu alternativen Zeiten (beginnt mit "*") nur, wenn ein markierter Kurs zu sehen ist.
  const footnotes = blocks.some((block) => block.marked)
    ? allFootnotes
    : allFootnotes.filter((note) => !note.startsWith("*"));
  const rowsPerHalfHour = 30 / ROW_MINUTES;
  const showTeacher = mode === "day" || teacherId === ALL_TEACHERS;

  function showDayView() {
    if (!selectedDay) setSelectedDay(todayInGermany());
    setMode("day");
  }

  return (
    <div className="overflow-hidden border border-gold-400/40 bg-white shadow-sm">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3 border-b border-brand-200 p-4">
        {teachers.length > 1 && (
          <label className="flex flex-col text-xs font-medium text-brand-900/70">
            Lehrkraft
            <select
              value={teacherId}
              onChange={(event) => setTeacherId(event.target.value)}
              className="mt-1 min-w-56 border border-brand-300 bg-white px-3 py-2 text-sm text-brand-900"
            >
              <option value={ALL_TEACHERS}>Alle Lehrkräfte</option>
              {teachers.map((teacher) => (
                <option key={teacher.id} value={teacher.id}>
                  {teacher.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="flex flex-col text-xs font-medium text-brand-900/70">
          Ansicht
          <div role="group" aria-label="Ansicht" className="mt-1 flex">
            <ToggleButton pressed={mode === "week"} onClick={() => setMode("week")}>
              Woche
            </ToggleButton>
            <ToggleButton pressed={mode === "day"} onClick={showDayView}>
              Tag
            </ToggleButton>
          </div>
        </div>

        {mode === "day" && availableDays.length > 0 && (
          <div className="flex flex-col text-xs font-medium text-brand-900/70">
            Tag
            <div role="group" aria-label="Tag auswählen" className="mt-1 flex flex-wrap">
              {availableDays.map((day) => (
                <ToggleButton
                  key={day}
                  pressed={day === activeDay}
                  onClick={() => setSelectedDay(day)}
                  title={WEEKDAY_LABELS[day]}
                >
                  {WEEKDAY_SHORT[day]}
                </ToggleButton>
              ))}
            </div>
          </div>
        )}
      </div>

      {blocks.length === 0 ? (
        <p className="p-6 text-brand-900/75">Für diese Auswahl sind keine Unterrichtszeiten hinterlegt.</p>
      ) : (
        <>
          {/* Raster ab Desktop-Breite */}
          <div className="hidden lg:block">
            <div
              className="grid"
              style={{
                gridTemplateColumns: `64px repeat(${days.length}, minmax(0, 1fr))`,
                gridTemplateRows: `auto repeat(${totalRows}, ${ROW_HEIGHT_PX}px)`,
              }}
            >
              <div className="bg-azure-800 px-1 py-3 text-center text-[11px] leading-tight text-white/80">
                Uhrzeit
              </div>
              {days.map((day) => (
                <div
                  key={day}
                  className="bg-azure-800 px-2 py-3 text-center font-display text-lg font-semibold tracking-wide text-white"
                >
                  {WEEKDAY_LABELS[day]}
                </div>
              ))}

              {timeMarks.slice(0, -1).map((mark) => (
                <div
                  key={`label-${mark}`}
                  className="pr-2 pt-0.5 text-right text-xs text-brand-900/60"
                  style={{
                    gridColumn: 1,
                    gridRow: `${minutesToRow(mark, gridStart) + 1} / span ${rowsPerHalfHour}`,
                  }}
                >
                  {formatClock(mark)}
                </div>
              ))}

              {timeMarks.map((mark) => (
                <div
                  key={`line-${mark}`}
                  className="border-t"
                  style={{
                    borderColor: mark % 60 === 0 ? HOUR_LINE : HALF_HOUR_LINE,
                    gridColumn: `1 / span ${days.length + 1}`,
                    gridRow: minutesToRow(mark, gridStart) + 1,
                  }}
                />
              ))}

              {blocks.map((block, i) => {
                const dayIndex = days.indexOf(block.weekday);
                if (dayIndex === -1) return null;
                const rowStart = minutesToRow(block.startMinutes, gridStart) + 1;
                const rowEnd = minutesToRow(block.endMinutes, gridStart) + 1;

                return (
                  <Link
                    key={`${block.slug}-${block.weekday}-${i}`}
                    href={`/courses/${block.slug}`}
                    title={block.teacherName ? `${block.title} · ${block.teacherName}` : block.title}
                    className="m-0.5 flex flex-col items-center justify-center gap-1 overflow-hidden border p-2 text-center leading-tight transition hover:brightness-95"
                    style={{
                      gridColumn: dayIndex + 2,
                      gridRow: `${rowStart} / ${rowEnd}`,
                      backgroundColor: block.palette.bg,
                      borderColor: block.palette.border,
                      color: block.palette.text,
                    }}
                  >
                    <TimetableIcon
                      name={block.icon}
                      color={block.palette.text}
                      background={block.palette.bg}
                      className="h-8 w-8 shrink-0"
                    />
                    <span className="font-display text-[15px] font-semibold [hyphens:auto] [overflow-wrap:anywhere]">
                      {mode === "day" ? block.title : block.shortTitle}
                      {block.marked ? "*" : ""}
                    </span>
                    <span className="text-xs">
                      {block.startTime} – {block.endTime}
                      {mode === "day" && showTeacher && block.teacherName ? ` · ${block.teacherName}` : ""}
                    </span>
                    {block.note && <span className="text-xs opacity-80">{block.note}</span>}
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Tageskarten untereinander auf Handy und schmalen Fenstern */}
          <div className="space-y-4 p-3 lg:hidden">
            {days.map((day) => (
              <section key={day} className="overflow-hidden border border-brand-200">
                <h2 className="bg-azure-800 px-4 py-2 font-display text-lg font-semibold tracking-wide text-white">
                  {WEEKDAY_LABELS[day]}
                </h2>
                <ul className="space-y-2 p-2">
                  {blocks
                    .filter((block) => block.weekday === day)
                    .sort((a, b) => a.startMinutes - b.startMinutes)
                    .map((block, i) => (
                      <li key={`${block.slug}-${i}`}>
                        <BlockCard block={block} showTeacher={showTeacher} />
                      </li>
                    ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}

      <div className="space-y-3 border-t border-brand-200 p-4">
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-brand-900/80">
          {legend.map((entry) => (
            <span key={entry.key} className="flex items-center gap-1.5">
              <span
                className="flex h-6 w-6 items-center justify-center border"
                style={{ backgroundColor: entry.palette.bg, borderColor: entry.palette.border }}
              >
                <TimetableIcon
                  name={entry.icon}
                  color={entry.palette.text}
                  background={entry.palette.bg}
                  className="h-4 w-4"
                />
              </span>
              {entry.label}
            </span>
          ))}
        </div>
        {footnotes.map((note) => (
          <p key={note} className="text-xs text-brand-900/70">
            {note}
          </p>
        ))}
      </div>
    </div>
  );
}

function ToggleButton({
  pressed,
  onClick,
  title,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  title?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      title={title}
      onClick={onClick}
      className={`-ml-px min-w-11 border px-3 py-2 text-sm font-medium transition first:ml-0 ${
        pressed
          ? "relative z-10 border-azure-800 bg-azure-800 text-white"
          : "border-brand-300 bg-white text-azure-800 hover:bg-brand-50"
      }`}
    >
      {children}
    </button>
  );
}

function BlockCard({ block, showTeacher }: { block: TimetableBlock; showTeacher: boolean }) {
  return (
    <Link
      href={`/courses/${block.slug}`}
      className="flex items-center gap-3 border p-3"
      style={{
        backgroundColor: block.palette.bg,
        borderColor: block.palette.border,
        color: block.palette.text,
      }}
    >
      <TimetableIcon
        name={block.icon}
        color={block.palette.text}
        background={block.palette.bg}
        className="h-9 w-9 shrink-0"
      />
      <span className="min-w-0 [hyphens:auto] [overflow-wrap:anywhere]">
        <span className="block font-display text-lg font-semibold leading-tight">
          {block.shortTitle}
          {block.marked ? "*" : ""}
        </span>
        <span className="block text-sm">
          {block.startTime} – {block.endTime} Uhr
          {block.note ? ` · ${block.note}` : ""}
        </span>
        {showTeacher && block.teacherName && <span className="block text-sm opacity-80">{block.teacherName}</span>}
      </span>
    </Link>
  );
}
