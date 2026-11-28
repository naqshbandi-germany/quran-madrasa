import Link from "next/link";

// Umschalter ueber Listen (z. B. Termine: Kommende / Vergangene, Kurse: nach Status). Jede
// Option ist ein Link, die aktive ist dunkel hinterlegt. Optional mit Anzahl in Klammern.
export function SegmentedNav({
  label,
  options,
}: {
  label: string;
  options: { href: string; label: string; active: boolean; count?: number }[];
}) {
  return (
    <nav aria-label={label} className="inline-flex max-w-full flex-wrap border border-brand-300 bg-white text-sm">
      {options.map((o) => (
        <Link
          key={o.href}
          href={o.href}
          aria-current={o.active ? "page" : undefined}
          className={`px-4 py-2 font-medium ${o.active ? "bg-azure-800 text-white" : "text-brand-700 hover:bg-brand-50"}`}
        >
          {o.label}
          {o.count !== undefined && <span className={o.active ? "text-white/80" : "text-brand-600"}> ({o.count})</span>}
        </Link>
      ))}
    </nav>
  );
}
