// Lehrkraefte, die ohne echte Adresse angelegt wurden (z. B. per Daten-Migration), haben eine
// Platzhalter-Adresse unter der reservierten Endung .invalid. Darf auch im Browser verwendet werden.
export function isPlaceholderEmail(email: string) {
  return email.toLowerCase().endsWith(".invalid");
}
