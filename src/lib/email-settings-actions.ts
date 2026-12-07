"use server";

import { revalidatePath } from "next/cache";

import { findEmailSettings, setPreferences } from "@/lib/email-optout";
import { isOptOutCategory, fieldName, type OptOutCategory } from "@/lib/email-optout-types";

// Aktionen der E-Mail-Einstellungen. Berechtigt ist, wer den persoenlichen Link (Token) hat:
// aus der Mail, oder auf "Mein Konto" bzw. im Lehrer-Bereich fuer die eigene Adresse erzeugt.

export type EmailSettingsResult = { ok: boolean; message: string } | null;

const INVALID = { ok: false, message: "Der Link ist ungültig. Bitte nutze den Link aus einer aktuellen E-Mail." };

function refresh() {
  revalidatePath("/email-einstellungen", "layout");
  revalidatePath("/konto");
  revalidatePath("/teacher", "layout");
  revalidatePath("/admin", "layout");
}

// Formular mit allen Schaltern: "categories" nennt die angezeigten Kategorien, ein Haken heisst
// "Mail erwuenscht".
export async function saveEmailSettings(_prev: EmailSettingsResult, formData: FormData): Promise<EmailSettingsResult> {
  const row = await findEmailSettings(String(formData.get("token") ?? ""));
  if (!row) return INVALID;
  const categories = String(formData.get("categories") ?? "")
    .split(",")
    .filter(isOptOutCategory);
  const changes: Partial<Record<OptOutCategory, boolean>> = {};
  for (const category of categories) changes[category] = formData.get(fieldName(category)) === "on";
  await setPreferences(row, changes);
  refresh();
  return { ok: true, message: "Einstellungen gespeichert." };
}

// Ein Knopf "Abmelden" bzw. "Doch wieder erhalten" auf der Seite hinter dem Abmelde-Link.
export async function setSingleEmailPreference(formData: FormData) {
  const row = await findEmailSettings(String(formData.get("token") ?? ""));
  const category = String(formData.get("category") ?? "");
  if (!row || !isOptOutCategory(category)) return;
  await setPreferences(row, { [category]: formData.get("wanted") === "1" });
  refresh();
}
