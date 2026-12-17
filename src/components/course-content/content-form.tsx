"use client";

import { useRouter } from "next/navigation";

import { ActionForm } from "@/components/action-form";
import type { ActionResult } from "@/lib/account-actions";

// Formular des Kursaufbaus: wie ActionForm (Fehler an den Feldern), nach Erfolg optional
// weiter zu einer Seite (z. B. zurueck zur Kursseite nach dem Anlegen eines Inhalts).
export function ContentForm({
  action,
  successHref,
  className,
  children,
}: {
  action: (prev: ActionResult, formData: FormData) => Promise<ActionResult>;
  successHref?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  return (
    <ActionForm
      className={className}
      action={async (formData) => {
        const result = await action({ ok: false }, formData);
        if (result.ok && successHref) router.push(successHref);
        return result;
      }}
    >
      {children}
    </ActionForm>
  );
}
