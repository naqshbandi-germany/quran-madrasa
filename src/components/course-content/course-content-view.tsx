import Link from "next/link";

import { CourseGrid } from "@/components/course-content/course-grid";
import { ConfirmButton } from "@/components/confirm-button";
import { RichText } from "@/components/rich-text";
import {
  addSection,
  deleteItem,
  deleteSection,
  moveItem,
  moveSection,
  toggleItemHidden,
  toggleSectionHidden,
} from "@/lib/course-content-actions";
import { ITEM_TYPE_LABELS, type SectionNode } from "@/lib/course-content";
import { parseVideoUrl } from "@/lib/course-media";
import { formatZonedDateTime } from "@/lib/schedule-time";

// Kursseite im neuen Kursaufbau, angeordnet wie in Moodle: links der Kursindex, in der Mitte die
// Abschnitte mit ihren Inhalten, rechts Bloecke. Im Bearbeitungsmodus (nur Team) erscheinen die
// Menues ⋮, "+ Aktivität oder Material hinzufügen" und "+ Abschnitt hinzufügen".
// Dieselbe Ansicht nutzen Lehrkraft/Admin und Teilnehmer; was jemand sieht, ist schon vorher
// ueber src/lib/course-content-access.ts gefiltert.

type CourseItemRow = SectionNode["items"][number];
type AnySection = Omit<SectionNode, "children" | "upcoming"> & { children?: SectionNode["children"]; upcoming?: boolean };

export type CourseContentViewProps = {
  courseId: string;
  sections: SectionNode[];
  staff: boolean;
  edit: boolean;
  // Wohin ein Inhalt verlinkt, z. B. /teacher/courses/<id>/inhalt
  itemBase: string;
  timeZone: string;
  upcomingSessions: { id: string; title: string; startsAt: Date }[];
  // Zeitpunkt der Anfrage (fuer "Verfügbar ab"), vom Server mitgegeben
  now: Date;
};

const ICON: Record<CourseItemRow["type"], { short: string; className: string }> = {
  PAGE: { short: "Se", className: "bg-azure-700" },
  TEXT: { short: "Tx", className: "bg-azure-700" },
  LINK: { short: "Ln", className: "bg-azure-700" },
  FILE: { short: "Da", className: "bg-azure-700" },
  FOLDER: { short: "Vz", className: "bg-azure-700" },
  VIDEO: { short: "▶", className: "bg-red-700" },
};

const MENU_BTN = "border border-gold-400/70 bg-white px-2.5 py-1.5 text-sm text-azure-800 hover:bg-brand-50";
const MENU_DANGER = "border border-red-700/60 bg-white px-2.5 py-1.5 text-sm text-red-800 hover:bg-red-50";

function Hidden({ courseId, name, value }: { courseId: string; name: string; value: string }) {
  return (
    <>
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name={name} value={value} />
    </>
  );
}

function hostOf(url: string | null) {
  try {
    return url ? new URL(url).host : "";
  } catch {
    return "";
  }
}

function Badges({ entry, staff, timeZone, now }: { entry: { isHidden: boolean; availableFrom: Date | null }; staff: boolean; timeZone: string; now: number }) {
  if (!staff) return null;
  return (
    <>
      {entry.isHidden && <span className="shrink-0 bg-red-50 px-2 py-0.5 text-xs text-red-800">Für Teilnehmer verborgen</span>}
      {entry.availableFrom && entry.availableFrom.getTime() > now && (
        <span className="shrink-0 bg-azure-50 px-2 py-0.5 text-xs text-azure-800">Verfügbar ab {formatZonedDateTime(entry.availableFrom, timeZone)}</span>
      )}
    </>
  );
}

function ItemMenu({ courseId, item, first, last, editHref }: { courseId: string; item: CourseItemRow; first: boolean; last: boolean; editHref: string }) {
  return (
    <details className="relative">
      <summary className="grid h-9 w-9 cursor-pointer list-none place-items-center border border-brand-200 bg-white font-bold text-azure-800" aria-label={`Bearbeiten: ${item.title}`}>
        ⋮
      </summary>
      <div className="absolute right-0 z-10 mt-1 flex w-max max-w-72 flex-wrap gap-1 border border-gold-400/60 bg-white p-2 shadow-lg">
        <Link href={editHref} className={MENU_BTN}>
          Bearbeiten
        </Link>
        {!first && (
          <form action={moveItem}>
            <Hidden courseId={courseId} name="itemId" value={item.id} />
            <button name="direction" value="up" className={MENU_BTN}>
              Nach oben
            </button>
          </form>
        )}
        {!last && (
          <form action={moveItem}>
            <Hidden courseId={courseId} name="itemId" value={item.id} />
            <button name="direction" value="down" className={MENU_BTN}>
              Nach unten
            </button>
          </form>
        )}
        <form action={toggleItemHidden}>
          <Hidden courseId={courseId} name="itemId" value={item.id} />
          <button className={MENU_BTN}>{item.isHidden ? "Anzeigen" : "Verbergen"}</button>
        </form>
        <form action={deleteItem}>
          <Hidden courseId={courseId} name="itemId" value={item.id} />
          <ConfirmButton message={`„${item.title}“ wirklich löschen?`} className={MENU_DANGER}>
            Löschen
          </ConfirmButton>
        </form>
      </div>
    </details>
  );
}

function ItemRow({ props, item, index, count }: { props: CourseContentViewProps; item: CourseItemRow; index: number; count: number }) {
  const { courseId, staff, edit, itemBase, timeZone } = props;
  const menu = edit ? <ItemMenu courseId={courseId} item={item} first={index === 0} last={index === count - 1} editHref={`${itemBase}/${item.id}/bearbeiten`} /> : null;

  if (item.type === "TEXT") {
    return (
      <li id={`inhalt-${item.id}`} className={`scroll-mt-24 border-t border-brand-100 px-1 py-3 ${item.isHidden ? "opacity-60" : ""}`}>
        <div className="flex items-start gap-2">
          <RichText value={item.body} className="min-w-0 flex-1" />
          <Badges entry={item} staff={staff} timeZone={timeZone} now={props.now.getTime()} />
          {menu}
        </div>
      </li>
    );
  }

  const icon = ICON[item.type];
  return (
    <li id={`inhalt-${item.id}`} className={`flex scroll-mt-24 flex-wrap items-center gap-x-3 gap-y-1 border-t border-brand-100 px-1 py-3 ${item.isHidden ? "opacity-60" : ""}`}>
      <span aria-hidden="true" className={`grid h-9 w-9 shrink-0 place-items-center rounded-md text-xs font-bold text-white ${icon.className}`}>
        {icon.short}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-brand-600">{item.type === "VIDEO" ? "Video" : ITEM_TYPE_LABELS[item.type]}</p>
        <Link href={`${itemBase}/${item.id}`} className="font-semibold text-azure-800 underline underline-offset-2" dir="auto">
          {item.title}
        </Link>
        {item.type === "LINK" && <p className="text-sm text-brand-600">{hostOf(item.url)}</p>}
        {item.type === "VIDEO" && <p className="text-sm text-brand-600">{parseVideoUrl(item.url ?? "")?.label}</p>}
      </div>
      <Badges entry={item} staff={staff} timeZone={timeZone} now={props.now.getTime()} />
      {menu}
    </li>
  );
}

function SectionMenu({ courseId, section, first, last, editHref, canHaveChildren }: { courseId: string; section: AnySection; first: boolean; last: boolean; editHref: string; canHaveChildren: boolean }) {
  return (
    <details className="relative">
      <summary className="grid h-9 w-9 cursor-pointer list-none place-items-center border border-brand-200 bg-white font-bold text-azure-800" aria-label={`Abschnitt bearbeiten: ${section.title}`}>
        ⋮
      </summary>
      <div className="absolute right-0 z-10 mt-1 flex w-max max-w-80 flex-wrap gap-1 border border-gold-400/60 bg-white p-2 shadow-lg">
        <Link href={editHref} className={MENU_BTN}>
          Bearbeiten
        </Link>
        {!first && (
          <form action={moveSection}>
            <Hidden courseId={courseId} name="sectionId" value={section.id} />
            <button name="direction" value="up" className={MENU_BTN}>
              Nach oben
            </button>
          </form>
        )}
        {!last && (
          <form action={moveSection}>
            <Hidden courseId={courseId} name="sectionId" value={section.id} />
            <button name="direction" value="down" className={MENU_BTN}>
              Nach unten
            </button>
          </form>
        )}
        <form action={toggleSectionHidden}>
          <Hidden courseId={courseId} name="sectionId" value={section.id} />
          <button className={MENU_BTN}>{section.isHidden ? "Anzeigen" : "Verbergen"}</button>
        </form>
        {canHaveChildren && (
          <form action={addSection}>
            <Hidden courseId={courseId} name="parentId" value={section.id} />
            <button className={MENU_BTN}>Unterabschnitt hinzufügen</button>
          </form>
        )}
        <form action={deleteSection}>
          <Hidden courseId={courseId} name="sectionId" value={section.id} />
          <ConfirmButton
            message={`Abschnitt „${section.title}“ mit allen Inhalten${canHaveChildren ? " und Unterabschnitten" : ""} wirklich löschen?`}
            className={MENU_DANGER}
          >
            Löschen
          </ConfirmButton>
        </form>
      </div>
    </details>
  );
}

function SectionBlock({
  props,
  section,
  general,
  index,
  count,
  nested,
}: {
  props: CourseContentViewProps;
  section: AnySection;
  general: boolean;
  index: number;
  count: number;
  nested?: boolean;
}) {
  const { courseId, staff, edit, timeZone } = props;
  const sectionBase = props.itemBase.replace(/\/inhalt$/, "/abschnitt");

  if (section.upcoming) {
    return (
      <section id={`abschnitt-${section.id}`} className="scroll-mt-24 border border-gold-400/40 bg-brand-50 px-4 py-3">
        <h2 className="font-semibold text-azure-800" dir="auto">
          {section.title}
        </h2>
        <p className="mt-1 text-sm text-brand-700">Nicht verfügbar, bis {section.availableFrom ? formatZonedDateTime(section.availableFrom, timeZone) : ""}.</p>
      </section>
    );
  }

  // Erste/letzte Position fuer "Nach oben/unten"; "Allgemein" (index 0) zaehlt nicht mit.
  const first = nested ? index === 0 : index <= 1;
  const last = index === count - 1;
  const Heading = nested ? "h3" : "h2";

  return (
    <section
      id={`abschnitt-${section.id}`}
      className={`scroll-mt-24 ${nested ? "ms-3 mt-3 border-s-4 border-gold-400/40 ps-3" : "border border-gold-400/40 bg-white"} ${section.isHidden ? "opacity-70" : ""}`}
    >
      <details open className="group">
        <summary className={`flex cursor-pointer flex-wrap items-center gap-2 ${nested ? "py-2" : "px-4 py-3"}`}>
          <span aria-hidden="true" className="text-azure-800 transition group-open:rotate-90">
            ▸
          </span>
          <Heading className={`flex-1 font-semibold text-azure-800 ${nested ? "text-base" : "text-lg"}`} dir="auto">
            {section.title}
          </Heading>
          <Badges entry={section} staff={staff} timeZone={timeZone} now={props.now.getTime()} />
        </summary>
        <div className={nested ? "pb-2" : "px-3 pb-3"}>
          {edit && !general && (
            <div className="mb-2 flex justify-end">
              <SectionMenu
                courseId={courseId}
                section={section}
                first={first}
                last={last}
                editHref={`${sectionBase}/${section.id}`}
                canHaveChildren={!nested}
              />
            </div>
          )}
          {edit && general && (
            <div className="mb-2 flex justify-end">
              <Link href={`${sectionBase}/${section.id}`} className={MENU_BTN}>
                Einleitung bearbeiten
              </Link>
            </div>
          )}
          {section.summary && <RichText value={section.summary} className="px-1 pb-2 text-sm" />}
          {section.items.length > 0 && (
            <ul>
              {section.items.map((item, i) => (
                <ItemRow key={item.id} props={props} item={item} index={i} count={section.items.length} />
              ))}
            </ul>
          )}
          {section.items.length === 0 && !edit && !(section.children?.length) && (
            <p className="px-1 py-2 text-sm text-brand-600">Noch keine Inhalte.</p>
          )}
          {section.children?.map((child, i) => (
            <SectionBlock key={child.id} props={props} section={child} general={false} index={i} count={section.children!.length} nested />
          ))}
          {edit && (
            <Link
              href={`${props.itemBase}/neu?abschnitt=${section.id}`}
              className="mt-2 block border border-dashed border-brand-400 bg-brand-50 px-3 py-2 text-center text-sm font-semibold text-azure-800 hover:bg-white"
            >
              + Aktivität oder Material hinzufügen
            </Link>
          )}
        </div>
      </details>
    </section>
  );
}

function CourseIndex({ sections, itemBase }: { sections: SectionNode[]; itemBase: string }) {
  const entry = (item: CourseItemRow) =>
    item.type === "TEXT" ? null : (
      <li key={item.id}>
        <Link href={`${itemBase}/${item.id}`} className="block py-1 ps-4 text-brand-800 hover:text-azure-800 hover:underline" dir="auto">
          {item.title}
        </Link>
      </li>
    );
  return (
    <nav aria-label="Kursindex" className="border border-gold-400/40 bg-white p-3 text-sm">
      <details open>
        <summary className="cursor-pointer font-semibold text-azure-800">Kursindex</summary>
        <ul className="mt-2 space-y-0.5">
          {sections.map((s) => (
            <li key={s.id}>
              <a href={`#abschnitt-${s.id}`} className={`block py-1 font-semibold hover:underline ${s.upcoming ? "text-brand-500" : "text-azure-800"}`} dir="auto">
                {s.title}
              </a>
              <ul>
                {s.items.map(entry)}
                {s.children.map((c) => (
                  <li key={c.id}>
                    <a href={`#abschnitt-${c.id}`} className="block py-1 ps-4 font-medium text-azure-800 hover:underline" dir="auto">
                      {c.title}
                    </a>
                    <ul className="ps-3">{c.items.map(entry)}</ul>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </details>
    </nav>
  );
}

export function CourseContentView(props: CourseContentViewProps) {
  const { sections, edit, courseId, upcomingSessions, timeZone } = props;
  return (
    <CourseGrid
      index={<CourseIndex sections={sections} itemBase={props.itemBase} />}
      blocks={
        <aside className="space-y-3 lg:self-start">
          <div className="border border-gold-400/40 bg-white p-3 text-sm">
            <h2 className="font-semibold text-azure-800">Anstehende Termine</h2>
            {upcomingSessions.length === 0 ? (
              <p className="mt-1 text-brand-600">Keine Termine geplant.</p>
            ) : (
              <ul className="mt-1 space-y-1 text-brand-800">
                {upcomingSessions.map((s) => (
                  <li key={s.id}>
                    {formatZonedDateTime(s.startsAt, timeZone)} · {s.title}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
        }
    >
      <div className="min-w-0 space-y-3">
        {sections.map((section, i) => (
          <SectionBlock key={section.id} props={props} section={section} general={i === 0} index={i} count={sections.length} />
        ))}
        {edit && (
          <form action={addSection}>
            <input type="hidden" name="courseId" value={courseId} />
            <button className="block w-full border border-dashed border-azure-800 bg-white px-3 py-2.5 font-semibold text-azure-800 hover:bg-brand-50">
              + Abschnitt hinzufügen
            </button>
          </form>
        )}
      </div>
    </CourseGrid>
  );
}
