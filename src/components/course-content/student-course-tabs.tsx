import Link from "next/link";

// Reiter der Kursseite im Teilnehmerbereich (Schalter "An"): Kurs und Bewertungen.
export function StudentCourseTabs({ courseId, title, active }: { courseId: string; title: string; active: "kurs" | "bewertungen" }) {
  const base = `/dashboard/kurse/${courseId}`;
  const tab = (key: "kurs" | "bewertungen", href: string, label: string) => (
    <Link
      href={href}
      aria-current={active === key ? "page" : undefined}
      className={`-mb-px border-b-[3px] px-4 py-2.5 text-sm font-semibold ${active === key ? "border-gold-400 text-azure-800" : "border-transparent text-brand-700 hover:text-azure-800"}`}
    >
      {label}
    </Link>
  );
  return (
    <div className="space-y-3">
      <Link href="/dashboard" className="text-sm text-brand-700 underline">
        ← Meine Kurse
      </Link>
      <h1 className="text-2xl font-bold text-azure-800">{title}</h1>
      <nav aria-label="Kursnavigation" className="flex gap-1 border-b border-gold-400/50">
        {tab("kurs", base, "Kurs")}
        {tab("bewertungen", `${base}/bewertungen`, "Bewertungen")}
      </nav>
    </div>
  );
}
