# 21.12.2026 – Umbuchen zwischen Kursen, Kurs auflösen (Ibrahim mit Claude)

## Gemacht
- PR #111 (Familienpreis/Fördermodell) und #112 (Kalkulation) auf Anweisung von Ibrahim gemergt.
- Branch `feature/kurs-umbuchen`: Einzelne Teilnehmer umbuchen (Teilnehmerliste, Schülerprofil), Kurs auflösen
  (Einstellungen), Mailvorlage „In anderen Kurs umgebucht“, Ereignis „Teilnehmer umgebucht“
  (Migration `20261221160000_kurs_umbuchen`), Stripe-Abgleich ohne anteilige Rechnung.
- Lokal getestet: Umbuchen mit Mail und Ereignissen, Rücknahme bei Stripe-Fehler, Kinder sehen keine
  Erwachsenenkurse, Kurs auflösen mit Austragen per Namensbestätigung. Stripe-Zweige (Einzel-Abo mit
  Preiswechsel, ein Geschwisterkind, zweites Geschwisterkind, Webhook danach) mit nachgebildetem Stripe.

- Nachtrag (Branch `feature/aufloesen-einladungen`): Beim Auflösen werden offene Einladungen mit in den
  Zielkurs übernommen (neuer Link per Mail) oder verfallen gelassen. Lokal getestet.
- Nachtrag 2 (Branch `feature/aufloesen-probestunden`, auf Wunsch von Ibrahim): Auflösen in Schritten (anhaken,
  Zielkurs, übernehmen, wiederholen; am Ende auflösen mit Namensabfrage). Probestunden-Gäste werden mit
  angeboten. Für Eingeladene und Gäste darf der Zielkurs einen anderen Preis haben. Anlass: Testgruppe 2 hatte
  nur Probestunden-Gäste, und Testgruppe 1 erschien wegen anderen Preises nicht als Ziel.

## Entschieden
- Siehe `docs/entscheidungen.md` (21.12.).

## Offen
- Echter Test mit Stripe-Testmodus in der Vercel-Vorschau (lokal gibt es keinen gültigen Testschlüssel).
- Lernfortschritt des alten Kurses im Schülerprofil nach dem Umbuchen.
- Umbuchen bei unterschiedlichem Preis.
