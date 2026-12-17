"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Kursnavigation wie in Moodle (docs/plan-kursaufbau.md, Abschnitt 5.1), sobald der Kursaufbau
// fuer das Team eingeschaltet ist: Kurs, Einstellungen, Teilnehmer, Bewertungen, Berichte, Mehr.
// Die Seiten hinter Einstellungen, Teilnehmer, Nachrichten und Sitzungen sind die bisherigen.

const TAB =
  "-mb-px block whitespace-nowrap border-b-[3px] px-3 py-2.5 text-sm font-semibold transition sm:px-4";
const ACTIVE = "border-gold-400 text-azure-800";
const IDLE = "border-transparent text-brand-700 hover:bg-brand-50 hover:text-azure-800";

export function CourseNav({ courseId, counts }: { courseId: string; counts: { participants: number; unheard: number; newFeedback: number } }) {
  const pathname = usePathname();
  const base = `/teacher/courses/${courseId}`;
  const rest = pathname.startsWith(base) ? pathname.slice(base.length) : "";
  const newInSessions = counts.unheard + counts.newFeedback;

  const tabs = [
    { label: "Kurs", href: base, active: rest === "" || rest.startsWith("/inhalt") || rest.startsWith("/abschnitt") },
    { label: "Einstellungen", href: `${base}/einstellungen`, active: rest.startsWith("/einstellungen") },
    { label: `Teilnehmer (${counts.participants})`, href: `${base}/teilnehmer`, active: rest.startsWith("/teilnehmer") },
    { label: "Bewertungen", href: `${base}/bewertungen`, active: rest.startsWith("/bewertungen") },
    { label: "Berichte", href: `${base}/berichte`, active: rest.startsWith("/berichte") },
  ];
  const more = [
    { label: "Nachrichten", href: `${base}/nachrichten`, active: rest.startsWith("/nachrichten") },
    {
      label: "Termine und Sitzungen",
      href: `${base}/sitzungen`,
      active: rest.startsWith("/sitzungen") || rest.startsWith("/leseproben"),
      badge: newInSessions > 0 ? `${newInSessions} neu` : undefined,
    },
    { label: "Kursdateien", href: `${base}/dateien`, active: rest.startsWith("/dateien") },
  ];
  const moreActive = more.some((m) => m.active);

  return (
    <nav aria-label="Kursnavigation" className="relative border-b border-gold-400/50">
      <ul className="flex flex-wrap gap-x-1">
        {tabs.map((tab) => (
          <li key={tab.href}>
            <Link href={tab.href} aria-current={tab.active ? "page" : undefined} className={`${TAB} ${tab.active ? ACTIVE : IDLE}`}>
              {tab.label}
            </Link>
          </li>
        ))}
        <li>
          {/* key: nach jedem Seitenwechsel neu und damit geschlossen */}
          <details key={pathname} className="group">
            <summary className={`${TAB} cursor-pointer list-none ${moreActive ? ACTIVE : IDLE}`} aria-current={moreActive ? "page" : undefined}>
              Mehr <span aria-hidden="true">▾</span>
              {newInSessions > 0 && <span className="ml-1.5 bg-azure-800 px-1.5 py-0.5 text-xs font-semibold text-white">{newInSessions} neu</span>}
            </summary>
            <ul className="absolute right-0 z-20 mt-0.5 min-w-60 border border-gold-400/60 bg-white shadow-lg sm:left-auto">
              {more.map((m) => (
                <li key={m.href}>
                  <Link
                    href={m.href}
                    aria-current={m.active ? "page" : undefined}
                    className={`block px-4 py-2.5 text-sm hover:bg-brand-50 ${m.active ? "font-semibold text-azure-800" : "text-brand-800"}`}
                  >
                    {m.label}
                    {m.badge && <span className="ml-1.5 bg-azure-800 px-1.5 py-0.5 text-xs font-semibold text-white">{m.badge}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        </li>
      </ul>
    </nav>
  );
}
