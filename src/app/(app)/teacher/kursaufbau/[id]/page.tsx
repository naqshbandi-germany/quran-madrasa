import Link from "next/link";

import { formatCoursePeriod, requireManagedCourse } from "@/lib/course-manage";
import { prisma } from "@/lib/prisma";
import { formatZonedDateTime } from "@/lib/schedule-time";
import { resolveViewTimeZone } from "@/lib/view-time-zone";

export const dynamic = "force-dynamic";

// TESTSEITE (nur zum Anschauen, nicht fuer Produktion gedacht): So koennte die Kursseite im neuen
// Kursaufbau aussehen, angeordnet wie in Moodle (siehe docs/plan-kursaufbau.md). Sie liest nur
// vorhandene Daten (Stunden, Probestunden, Warteliste, Hoerproben, Einladungen) und schreibt nichts.
// Abschnitte entstehen hier aus den Stunden (Wochenformat), weil es noch keine eigenen Abschnitte gibt.

type Kind = "con" | "com" | "ass" | "adm";
const KIND_CLASS: Record<Kind, string> = {
  con: "bg-azure-700",
  com: "bg-brand-600",
  ass: "bg-[#b23a68]",
  adm: "bg-brass",
};

function Activity({
  kind,
  short,
  type,
  title,
  href,
  info,
  due,
  badge,
}: {
  kind: Kind;
  short: string;
  type: string;
  title: string;
  href?: string;
  info?: string | null;
  due?: string | null;
  badge?: string | null;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-brand-100 px-1 py-3">
      <span
        aria-hidden="true"
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-md text-xs font-bold text-white ${KIND_CLASS[kind]}`}
      >
        {short}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-brand-600">{type}</p>
        {href ? (
          <Link href={href} className="font-semibold text-azure-800 underline underline-offset-2">
            {title}
          </Link>
        ) : (
          <p className="font-semibold text-azure-800">{title}</p>
        )}
        {info && <p className="whitespace-pre-line text-sm text-brand-700">{info}</p>}
        {due && <p className="text-sm text-red-800">{due}</p>}
      </div>
      {badge && <span className="shrink-0 bg-gold-200 px-2 py-0.5 text-xs font-semibold text-brand-900">{badge}</span>}
    </li>
  );
}

function Section({ id, title, badge, children }: { id: string; title: string; badge?: string; children: React.ReactNode }) {
  return (
    <details open id={id} className="scroll-mt-24 border border-gold-400/40 bg-white">
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-4 py-3">
        <span className="font-semibold text-azure-800">{title}</span>
        {badge && <span className="ml-auto bg-gold-200 px-2 py-0.5 text-xs text-brand-900">{badge}</span>}
      </summary>
      <ul className="px-3 pb-2">{children}</ul>
    </details>
  );
}

export default async function KursaufbauTestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { course, session } = await requireManagedCourse(id);
  const { timeZone } = await resolveViewTimeZone(session.user.id);
  const now = new Date();
  const when = (d: Date) => formatZonedDateTime(d, timeZone);

  const [sessions, trials, waitlist, invitations, enrolled, unheard] = await Promise.all([
    prisma.classSession.findMany({
      where: { courseId: id, cancelledAt: null },
      orderBy: { startsAt: "asc" },
      take: 30,
      include: {
        _count: { select: { readingSamples: true } },
        feedbacks: { where: { answeredAt: { not: null } }, select: { id: true } },
      },
    }),
    prisma.trialLesson.findMany({
      where: { courseId: id, canceledAt: null, startsAt: { gte: now } },
      orderBy: { startsAt: "asc" },
      include: { guests: { include: { _count: { select: { samples: true } } } } },
    }),
    prisma.waitlistEntry.findMany({ where: { courseId: id }, orderBy: { createdAt: "asc" } }),
    prisma.invitation.findMany({
      where: { courseId: id, usedAt: null, expiresAt: { gte: now }, sampleRequest: { not: null } },
      include: { _count: { select: { samples: true } } },
    }),
    prisma.enrollment.count({ where: { courseId: id } }),
    prisma.readingSample.count({ where: { courseId: id, listenedAt: null } }),
  ]);

  const upcoming = sessions.filter((s) => s.startsAt >= now).slice(0, 3);
  const base = `/teacher/courses/${id}`;
  const period = formatCoursePeriod(course.startsOn, course.endsOn);

  // Kursnavigation wie in Moodle; die Ziele sind die heutigen Reiter.
  const nav = [
    { label: "Kurs", href: `/teacher/kursaufbau/${id}`, current: true },
    { label: "Einstellungen", href: `${base}/einstellungen` },
    { label: `Teilnehmer (${enrolled})`, href: base },
    { label: "Bewertungen", href: base },
    { label: "Berichte", href: `${base}/sitzungen` },
    { label: "Nachrichten", href: `${base}/nachrichten` },
    { label: "Termine und Sitzungen", href: `${base}/sitzungen` },
  ];

  const sectionsForIndex = [
    { id: "allgemein", title: "Allgemein" },
    { id: "vor-dem-kurs", title: "Vor dem Kurs" },
    ...sessions.map((s, i) => ({ id: `stunde-${s.id}`, title: `Stunde ${i + 1} · ${when(s.startsAt)}` })),
  ];

  return (
    <div className="space-y-4">
      <p className="border border-orange-300 bg-orange-50 px-4 py-2 text-sm text-orange-950">
        Testseite zum Kursaufbau (nur zum Anschauen). Sie zeigt vorhandene Daten in der neuen Anordnung und
        ändert nichts. Bearbeiten, Erledigt-Häkchen und eigene Abschnitte kommen mit Phase 1 und 3.
      </p>

      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-3xl font-bold leading-tight text-azure-800">{course.title}</h1>
          {period && <p className="text-sm text-brand-600">Laufzeit {period}</p>}
        </div>
        <span className="text-sm text-brand-600">Bearbeitungsmodus (kommt mit Phase 1)</span>
      </div>

      <nav aria-label="Kursnavigation" className="overflow-x-auto border-b border-gold-400/50">
        <ul className="flex min-w-max gap-1">
          {nav.map((n) => (
            <li key={n.label}>
              <Link
                href={n.href}
                aria-current={n.current ? "page" : undefined}
                className={`block border-b-[3px] px-3 py-2.5 text-sm font-semibold ${
                  n.current ? "border-gold-400 text-azure-800" : "border-transparent text-brand-700 hover:text-azure-800"
                }`}
              >
                {n.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)_220px]">
        <nav aria-label="Kursindex" className="border border-gold-400/40 bg-white p-3 text-sm lg:sticky lg:top-4 lg:self-start">
          <p className="mb-2 font-semibold text-azure-800">Kursindex</p>
          <ul className="space-y-1">
            {sectionsForIndex.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="text-brand-900 underline-offset-2 hover:underline">
                  {s.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 space-y-3">
          <Section id="allgemein" title="Allgemein">
            <Activity
              kind="com"
              short="An"
              type="Forum"
              title="Ankündigungen"
              href={`${base}/nachrichten`}
              info="Heute: Nachrichten per E-Mail an alle Teilnehmer"
            />
            <Activity
              kind="com"
              short="Li"
              type="Live-Unterricht"
              title="Live-Unterricht"
              href={`${base}/sitzungen`}
              info={
                upcoming.length
                  ? `Nächste Stunden: ${upcoming.map((s) => when(s.startsAt)).join(" · ")}`
                  : "Keine kommenden Stunden angelegt"
              }
            />
          </Section>

          <Section id="vor-dem-kurs" title="Vor dem Kurs" badge="auch für Gäste">
            {trials.length === 0 && (
              <Activity kind="adm" short="Pr" type="Probestunde" title="Keine Probestunde geplant" href="/teacher/termine/neu" />
            )}
            {trials.map((t) => (
              <Activity
                key={t.id}
                kind="adm"
                short="Pr"
                type="Probestunde"
                title={`Probestunde ${when(t.startsAt)}`}
                href="/teacher/termine"
                info={`${t.guests.length} ${t.guests.length === 1 ? "Gast" : "Gäste"}: ${t.guests
                  .map((g) => `${g.name}${g._count.samples ? " (Hörprobe da)" : g.sampleRequest ? " (Hörprobe erbeten)" : ""}`)
                  .join(", ")}`}
              />
            ))}
            <Activity
              kind="ass"
              short="Hö"
              type="Hörprobe"
              title="Hörproben zur Aufnahme"
              href={`${base}/leseproben`}
              info={
                invitations.length
                  ? `${invitations.length} Einladungen mit erbetener Hörprobe, ${invitations.reduce((n, i) => n + i._count.samples, 0)} Aufnahmen eingegangen`
                  : "Keine offenen Einladungen mit Hörprobe"
              }
            />
            <Activity
              kind="adm"
              short="Wa"
              type="Warteliste"
              title="Warteliste"
              href={base}
              info={
                waitlist.length
                  ? waitlist.map((w, i) => `${i + 1}. ${w.name}`).join(" · ")
                  : "Niemand wartet auf einen Platz"
              }
              badge={course.maxParticipants != null && enrolled >= course.maxParticipants ? "Kurs voll" : null}
            />
          </Section>

          {sessions.length === 0 && (
            <p className="border border-gold-400/40 bg-white p-4 text-sm text-brand-700">
              Dieser Kurs hat noch keine Stunden. Im Wochenformat würde hier je Stunde ein Abschnitt stehen.
            </p>
          )}

          {sessions.map((s, i) => (
            <Section
              key={s.id}
              id={`stunde-${s.id}`}
              title={`Stunde ${i + 1} · ${when(s.startsAt)}`}
              badge={s.startsAt >= now ? "kommt noch" : undefined}
            >
              {s.lessonContent && (
                <Activity kind="con" short="Se" type="Textseite" title="Was durchgenommen wurde" info={s.lessonContent} />
              )}
              {s.homework && (
                <Activity
                  kind="ass"
                  short="Au"
                  type="Aufgabe"
                  title="Hausaufgabe"
                  info={s.homework}
                  due={`Fällig zur nächsten Stunde`}
                />
              )}
              {s.readingRequest && (
                <Activity
                  kind="ass"
                  short="Hö"
                  type="Hörprobe"
                  title={`Hörprobe: ${s.readingRequest}`}
                  href={`${base}/sitzungen/${s.id}`}
                  due={`Fällig: ${when(s.startsAt)}`}
                  badge={s._count.readingSamples ? `${s._count.readingSamples} eingegangen` : null}
                />
              )}
              <Activity
                kind="com"
                short="Li"
                type="Live-Unterricht"
                title={s.title}
                href={`${base}/sitzungen/${s.id}`}
                info={s.feedbacks.length ? `${s.feedbacks.length} Feedback zur Stunde` : null}
              />
            </Section>
          ))}
        </div>

        <aside aria-label="Blöcke" className="space-y-3 text-sm">
          <div className="border border-gold-400/40 bg-white p-3">
            <p className="mb-1 font-semibold text-azure-800">Anstehende Termine</p>
            {upcoming.length === 0 && trials.length === 0 && <p className="text-brand-600">Keine</p>}
            {upcoming.map((s) => (
              <p key={s.id}>{when(s.startsAt)} · {s.title}</p>
            ))}
            {trials.slice(0, 2).map((t) => (
              <p key={t.id}>{when(t.startsAt)} · Probestunde</p>
            ))}
          </div>
          <div className="border border-gold-400/40 bg-white p-3">
            <p className="mb-1 font-semibold text-azure-800">Neu im Kurs</p>
            <p>{unheard} Hörproben ungehört</p>
            <p>{waitlist.length} auf der Warteliste</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
