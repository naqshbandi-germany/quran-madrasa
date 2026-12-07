"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";

import { SubmitButton } from "@/components/submit-button";
import { fieldName, type OptOutGroup } from "@/lib/email-optout-types";
import { saveEmailSettings, type EmailSettingsResult } from "@/lib/email-settings-actions";

const BOX = "mt-0.5 h-5 w-5 shrink-0 accent-brand-600";

// Haken fuer die ganze Gruppe: an, wenn alle Mails der Gruppe an sind; halb, wenn nur einige.
function GroupCheckbox({ id, checked, mixed, onChange }: { id: string; checked: boolean; mixed: boolean; onChange: (on: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = mixed;
  }, [mixed]);
  return (
    <input
      ref={ref}
      id={id}
      type="checkbox"
      checked={checked}
      aria-checked={mixed ? "mixed" : checked}
      onChange={(e) => onChange(e.target.checked)}
      className={BOX}
    />
  );
}

// Schalter pro abbestellbarer Mail, nach Gruppen. Eine Gruppe mit mehreren Mails (z. B. die drei
// Erinnerungen) laesst sich mit einem Haken ganz an- oder abwaehlen und aufgeklappt einzeln
// einstellen. token: persoenlicher Link der Adresse (berechtigt zum Speichern).
export function EmailSettingsForm({
  token,
  groups,
  wanted: initial,
}: {
  token: string;
  groups: OptOutGroup[];
  wanted: Record<string, boolean>;
}) {
  const [state, formAction, pending] = useActionState<EmailSettingsResult, FormData>(saveEmailSettings, null);
  const [wanted, setWanted] = useState(initial);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const categories = groups.flatMap((g) => g.items.map((i) => i.category));

  const set = (changes: Record<string, boolean>) => setWanted((w) => ({ ...w, ...changes }));

  return (
    // Absenden per onSubmit statt action: React setzt ein Formular nach einer action zurueck, und
    // die gesteuerten Haken zeigten danach den alten Stand.
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
      className="space-y-4"
    >
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="categories" value={categories.join(",")} />
      <ul className="divide-y divide-brand-200 border border-brand-200 bg-white">
        {groups.map((group) => {
          const on = group.items.filter((i) => wanted[i.category]).length;
          const single = group.items.length === 1;
          const groupId = `gruppe_${group.id}`;
          if (single) {
            const item = group.items[0];
            const id = fieldName(item.category);
            return (
              <li key={group.id} className="flex items-start gap-3 p-4">
                <input
                  id={id}
                  name={id}
                  type="checkbox"
                  checked={Boolean(wanted[item.category])}
                  onChange={(e) => set({ [item.category]: e.target.checked })}
                  className={BOX}
                />
                <label htmlFor={id} className="min-w-0">
                  <span className="block font-medium text-brand-900">{group.label}</span>
                  <span className="block text-sm text-brand-600">{group.description}</span>
                </label>
              </li>
            );
          }
          return (
            <li key={group.id} className="p-4">
              <div className="flex items-start gap-3">
                <GroupCheckbox
                  id={groupId}
                  checked={on === group.items.length}
                  mixed={on > 0 && on < group.items.length}
                  onChange={(checked) => set(Object.fromEntries(group.items.map((i) => [i.category, checked])))}
                />
                <div className="min-w-0 flex-1">
                  <label htmlFor={groupId} className="block font-medium text-brand-900">
                    {group.label}
                    <span className="font-normal text-brand-600">
                      {" "}
                      · {on === group.items.length ? "alle an" : on === 0 ? "alle aus" : `${on} von ${group.items.length} an`}
                    </span>
                  </label>
                  <span className="block text-sm text-brand-600">{group.description}</span>
                  <button
                    type="button"
                    onClick={() => setOpen((o) => ({ ...o, [group.id]: !o[group.id] }))}
                    aria-expanded={Boolean(open[group.id])}
                    className="mt-1 text-sm font-medium text-azure-800 underline"
                  >
                    {open[group.id] ? "Einzeln einstellen ausblenden" : "Einzeln einstellen"}
                  </button>
                </div>
              </div>
              <ul className={`mt-3 space-y-3 border-l-2 border-brand-100 pl-4 sm:ml-8 ${open[group.id] ? "" : "hidden"}`}>
                {group.items.map((item) => {
                  const id = fieldName(item.category);
                  return (
                    <li key={item.category} className="flex items-start gap-3">
                      <input
                        id={id}
                        name={id}
                        type="checkbox"
                        checked={Boolean(wanted[item.category])}
                        onChange={(e) => set({ [item.category]: e.target.checked })}
                        className={BOX}
                      />
                      <label htmlFor={id} className="min-w-0">
                        <span className="block text-brand-900">{item.label}</span>
                        {item.description && <span className="block text-sm text-brand-600">{item.description}</span>}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ul>
      <SubmitButton state={state} pending={pending} className="btn-primary px-4 py-2">
        Speichern
      </SubmitButton>
    </form>
  );
}
