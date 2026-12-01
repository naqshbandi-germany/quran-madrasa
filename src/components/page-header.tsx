import { StickyOnScroll } from "@/components/sticky-on-scroll";

// Einheitlicher Seitenkopf im Lehrer- und Admin-Bereich: Titel und kurze Beschreibung links,
// Aktions-Knoepfe (z. B. "Termin anlegen") oben rechts. Beim Scrollen erscheinen Titel (kleiner),
// Knoepfe und ggf. stickyExtra (z. B. der Zeitzonen-Umschalter) in der festen Kopfleiste.

export const ACTION_BUTTON = "btn-primary whitespace-nowrap px-4 py-2 text-sm";

export function PageHeader({
  title,
  description,
  actions,
  stickyExtra,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  stickyExtra?: React.ReactNode;
}) {
  const header = (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 sm:max-w-2xl">
        <h1 className="text-2xl font-bold text-azure-800">{title}</h1>
        {description && <p className="mt-1 text-sm text-brand-600">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-3">{actions}</div>}
    </div>
  );
  if (!actions && !stickyExtra) return header;
  return (
    <StickyOnScroll title={title} actions={actions} extra={stickyExtra}>
      {header}
    </StickyOnScroll>
  );
}
