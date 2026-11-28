// Stufe (Einstufung, Level 1-3) und Zielgruppe eines Kurses, daraus ein Titelvorschlag. Wird im
// Browser (Formulare) und auf dem Server (Aufsteigen lassen) verwendet.

export const STAGES = ["ASSESSMENT", "LEVEL_1", "LEVEL_2", "LEVEL_3"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  ASSESSMENT: "Einstufung",
  LEVEL_1: "Level 1",
  LEVEL_2: "Level 2",
  LEVEL_3: "Level 3",
};

export const AGE_GROUPS = ["KIDS", "TEENS", "ADULTS"] as const;
const AUDIENCE_TITLE: Record<string, string> = { KIDS: "Kinder", TEENS: "Jugendliche", ADULTS: "Erwachsene" };

export function isStage(value: string): value is Stage {
  return (STAGES as readonly string[]).includes(value);
}

// Auswahl "Zielgruppe" als Liste von Altersgruppen, z. B. "ADULTS" oder "KIDS,TEENS,ADULTS".
export const ALL_AGES = AGE_GROUPS.join(",");
export function audienceKey(ageGroups: readonly string[]) {
  return AGE_GROUPS.filter((g) => ageGroups.includes(g)).join(",");
}
export function parseAudience(value: string) {
  return value.split(",").filter((g): g is (typeof AGE_GROUPS)[number] => (AGE_GROUPS as readonly string[]).includes(g));
}
export function audienceLabel(key: string) {
  const groups = parseAudience(key);
  if (groups.length === 0 || key === ALL_AGES) return "Alle Altersgruppen";
  return groups.map((g) => AUDIENCE_TITLE[g]).join(", ");
}

// Titelvorschlag, z. B. "Quran Level 2 – Erwachsene" oder "Quran-Einstufung – Kinder". Ohne Stufe
// gibt es keinen Vorschlag; die Zielgruppe erscheint nur, wenn es genau eine ist.
export function suggestedTitle(stage: string | null | undefined, audience: string) {
  if (!stage || !isStage(stage)) return "";
  const base = stage === "ASSESSMENT" ? "Quran-Einstufung" : `Quran ${STAGE_LABELS[stage]}`;
  const groups = parseAudience(audience);
  return groups.length === 1 ? `${base} – ${AUDIENCE_TITLE[groups[0]]}` : base;
}

// Titel nach einer Aenderung von Stufe oder Zielgruppe: Beginnt der Titel mit dem alten Vorschlag,
// wird nur dieser Teil ersetzt (ein Zusatz wie " (Testgruppe 2)" bleibt). Sonst wird ein
// vorkommendes "Level 2" bzw. "Einstufung" ausgetauscht; frei formulierte Titel bleiben.
export function retitle(title: string, before: { stage: string | null; audience: string }, after: { stage: string | null; audience: string }) {
  const oldSuggestion = suggestedTitle(before.stage, before.audience);
  const newSuggestion = suggestedTitle(after.stage, after.audience);
  if (!newSuggestion) return title;
  if (!title.trim()) return newSuggestion;
  if (oldSuggestion && title.startsWith(oldSuggestion)) return newSuggestion + title.slice(oldSuggestion.length);
  if (before.stage && isStage(before.stage) && after.stage && isStage(after.stage)) {
    const oldLabel = before.stage === "ASSESSMENT" ? /Einstufung/ : new RegExp(STAGE_LABELS[before.stage].replace(" ", "\\s*"), "i");
    if (oldLabel.test(title)) return title.replace(oldLabel, STAGE_LABELS[after.stage]);
  }
  return title;
}
