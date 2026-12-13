@AGENTS.md
@docs/projekt-notizen.md

# Islam unter Freunden – Team-Regeln

Lernplattform für Quran-Unterricht (Kurse, Probestunden, Hörproben, Zahlungen) unter
`www.islamunterfreunden.de`. Code: dieses Repo.

**Beteiligte:** Ibrahim (`ibi99`) – **verantwortlich, gibt frei**; Elias (`Testkanal786`).

## Grundregel

Was bleiben soll, kommt ins Repo. Vor der Arbeit diese Datei und `docs/` lesen. Am Ende jeder
Sitzung den Abschnitt „Stand und offene Punkte“ (hier bzw. in `docs/projekt-notizen.md`) aktualisieren
und ein Protokoll in `docs/protokolle/` anlegen. Beschlüsse unten an `docs/entscheidungen.md` anhängen.

## Freigabe-Regel

Niemand und kein Claude schreibt direkt nach `main` (Merge = Deploy auf Produktion). Jede Änderung –
Code und docs – kommt auf einen eigenen Branch `<name>/<thema>` und wird gepusht (vorher kurz fragen,
siehe Arbeitsregeln). Daraus entsteht automatisch ein Pull Request, und Ibrahim wird benachrichtigt.

Übernehmen nach `main`: Bittet Ibrahim Claude darum (z. B. „merge 97“), übernimmt Claude den genannten
Pull Request ohne weitere Rückfrage. Bittet jemand anderes darum, fragt Claude vorher ausdrücklich nach
(z. B. „Du bist nicht die verantwortliche Person (Ibrahim). Soll ich Pull Request #12 trotzdem nach
`main` übernehmen?“) und übernimmt erst nach klarem Ja. Von sich aus übernimmt Claude nie.

## Commits, Aufgaben, Sicherheit

- Jede Commit-Nachricht endet mit einer Zeile `Von: <Vorname>`.
- Aufgaben als GitHub Issues mit zuständiger Person.
- Das Repo ist öffentlich: keine Passwörter, Tokens oder Zugangsdaten ins Repo oder in Chats –
  nur als GitHub-Secrets bzw. Vercel-Variablen.

## Stand und offene Punkte (13.12.2026)

- Team-Einrichtung angelegt (Branch `einrichtung/team`). Fachlicher Stand und offene Punkte:
  siehe `docs/projekt-notizen.md`.
