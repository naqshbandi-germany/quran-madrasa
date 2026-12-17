"use client";

import { useStoredToggle } from "@/components/use-stored-toggle";

// Dreispaltige Kursseite; der Kursindex links laesst sich ab lg einklappen (Zustand bleibt gespeichert).
export function CourseGrid({ index, blocks, children }: { index: React.ReactNode; blocks: React.ReactNode; children: React.ReactNode }) {
  const [collapsed, toggle] = useStoredToggle("kursindex-eingeklappt");
  return (
    <div className={`grid gap-4 ${collapsed ? "lg:grid-cols-[2.75rem_minmax(0,1fr)_14rem]" : "lg:grid-cols-[14rem_minmax(0,1fr)_14rem]"}`}>
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Kursindex einblenden" : "Kursindex ausblenden"}
          title={collapsed ? "Kursindex einblenden" : "Kursindex ausblenden"}
          className="mb-2 hidden h-10 w-10 place-items-center border border-gold-400/40 bg-white text-lg text-azure-800 hover:bg-brand-50 lg:grid"
        >
          {collapsed ? "»" : "«"}
        </button>
        <div className={collapsed ? "lg:hidden" : ""}>{index}</div>
      </aside>
      {children}
      {blocks}
    </div>
  );
}
