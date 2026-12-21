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
siehe Arbeitsregeln). Ist die Arbeit fertig, legt Claude einen Pull Request an und trägt `ibi99` als
Prüfer ein (bei Zwischenständen als Draft).

Übernehmen nach `main`:
- Gemergt wird nur von der Projektleitung (GitHub-Konto `ibi99`). Schreibt sie „merge 97“,
  mergt Claude den PR ohne weitere Rückfrage.
- Bittet jemand anderes darum, mergt Claude nicht, sondern verweist auf die Projektleitung
  (PR zur Freigabe vorlegen).
- Von sich aus mergt Claude nie.
- `main` ist auf GitHub geschützt: Änderungen nur per PR, pushen/mergen darf nur `ibi99`.

## Commits, Aufgaben, Sicherheit

- Jede Commit-Nachricht endet mit einer Zeile `Von: <Vorname>`.
- Aufgaben als GitHub Issues mit zuständiger Person.
- Das Repo ist öffentlich: keine Passwörter, Tokens oder Zugangsdaten ins Repo oder in Chats –
  nur als GitHub-Secrets bzw. Vercel-Variablen.

## Stand und offene Punkte (21.12.2026)

- Datenbanken (Produktion und Test) liegen seit 21.12. im eigenen Prisma-Konto (Starter), nicht mehr
  im Vercel-Marktplatz. Aufräumen der alten Datenbanken offen, siehe `docs/projekt-notizen.md`.
- Team-Einrichtung angelegt (Branch `einrichtung/team`). Fachlicher Stand und offene Punkte:
  siehe `docs/projekt-notizen.md`.
