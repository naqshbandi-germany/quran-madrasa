// Wo stehen die Teilnehmer eines Abos? Normalerweise in den Stripe-Metadaten (courseId +
// participantIds); der Webhook schreibt sie bei jedem Ereignis dort ein. Beim Familien-Abo und
// bei einem Abo, dessen Teilnehmer inzwischen in verschiedenen Kursen sind (nach dem Umbuchen
// einzelner Geschwister), gilt dagegen die Datenbank: Die Metadaten nennen dann nur die erste
// Anmeldung und duerfen niemanden mehr einschreiben.

type Metadata = Record<string, string> | null | undefined;

// Markierung in den Metadaten fuer "Plaetze stehen in der Datenbank" (ohne Familien-Abo).
export const PLACES_IN_DB = { places: "db" } as const;

export function placesManagedInDb(metadata: Metadata) {
  return metadata?.family === "1" || metadata?.places === "db";
}
