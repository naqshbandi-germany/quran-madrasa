import Link from "next/link";

// Einheitliche Aktionen in Tabellen und Listen der Verwaltung ("Raum öffnen", "Bearbeiten",
// "Absagen", ...): kleines Icon, unterstrichener Text auf hellem Hintergrund, alles in einer
// Zeile. Gefaehrliche Aktionen (Absagen, Löschen, Entfernen) sind rot.

const BASE =
  "inline-flex items-center gap-1.5 whitespace-nowrap px-2 py-1 text-sm font-medium underline underline-offset-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";

export const ROW_ACTION = `${BASE} bg-azure-50 text-azure-800 decoration-azure-800/40 hover:bg-azure-100 hover:decoration-azure-800 focus-visible:outline-azure-700`;
export const ROW_ACTION_DANGER = `${BASE} bg-red-50 text-red-800 decoration-red-800/40 hover:bg-red-100 hover:decoration-red-800 focus-visible:outline-red-700`;

// Zeile mit Aktionen: nebeneinander, ohne Umbruch.
export const ROW_ACTIONS = "flex items-center justify-end gap-2";

export function RowActionLink({
  href,
  icon,
  children,
  external = false,
  danger = false,
  title,
}: {
  href: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  external?: boolean;
  danger?: boolean;
  title?: string;
}) {
  const className = danger ? ROW_ACTION_DANGER : ROW_ACTION;
  if (external) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={className} title={title}>
        {icon}
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={className} title={title}>
      {icon}
      {children}
    </Link>
  );
}
