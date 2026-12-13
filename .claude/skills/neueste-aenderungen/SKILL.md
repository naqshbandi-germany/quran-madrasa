---
name: "neueste-aenderungen"
description: "Fasst zusammen, was andere im gemeinsamen GitHub-Repo seit dem letzten Mal geändert haben und was auf Freigabe wartet; hilft der verantwortlichen Person beim Prüfen. Nutzen bei: was ist neu, was wartet auf Freigabe."
---

# Neueste Änderungen im Team

Ziel: Der Nutzer erfährt in wenigen Zeilen, was die anderen seit seinem letzten Blick im gemeinsamen Repo gemacht haben – was schon freigegeben in `main` ist und was noch als Pull Request auf Freigabe wartet. Ist der Nutzer die verantwortliche Person, hilft der Skill auch beim Prüfen.

## 1. Repo und Person

- Gemeinsames Repo aus Gespräch, Projekt oder CLAUDE.md ablesen; nur wenn unklar, einmal fragen. Lokal heißt es meist `origin` (im Fork-Modell `upstream`) – unten `<gemeinsam>` genannt.
- Aktualisieren: `git fetch <gemeinsam> --prune`. Bei einem flachen Klon genug Verlauf holen (z. B. `git fetch --depth=200 <gemeinsam> main`).
- Wer fragt? Name aus dem Gespräch oder der CLAUDE.md (Beteiligte); wenn unklar, kurz fragen. Aus der CLAUDE.md ablesen, wer verantwortlich ist.
- Wer hat was gemacht? Zuerst an der Zeile `Von: <Vorname>` am Ende der Commit-Nachricht erkennen, erst danach am Autornamen. Commits ohne `Von:` als „unbekannt“ zeigen, nicht weglassen.

## 2. Zeitraum bestimmen

1. Nennt der Nutzer einen Zeitraum („seit Montag“), diesen nehmen.
2. Sonst die Markierung lesen: `git show <gemeinsam>/team-markierungen:<name>.txt` (im Fork-Modell ggf. `git show fork/team-markierung:<name>.txt`; ältere Repos evtl. `docs/zuletzt-gelesen/<name>.txt` auf `main`). Format `JJJJ-MM-TT <commit>`.
3. Gibt es keine, die letzten 7 Tage nehmen und das sagen.

## 3. Sammeln

**Freigegeben (schon in `main`):**
- Getesteter Befehl ab der Markierung: `git log --reverse --format='%h %s | Von: %(trailers:key=Von,valueonly,separator=)' <commit>..<gemeinsam>/main` (ohne Markierung: `--since=<datum>`).
- Herausfiltern: eigene Commits (`Von: <eigener Name>`) und reine Markierungs-Commits („Zuletzt gelesen: …“).
- Geänderte Dateien je Commit (`--stat`), besonders `CLAUDE.md`, `docs/entscheidungen.md`, `docs/protokolle/`, `docs/wissen/`. Neue Protokolle und Entscheidungen vollständig lesen; bei Code nur verstehen, was sich für das Projekt ändert.

**Wartet auf Freigabe (offene Pull Requests):**
- Mit Werkzeug: `gh pr list` oder GitHub-Konnektor, dazu neue oder geänderte Issues – besonders Issues „Änderung ohne Freigabe in main“ von der Warn-Automatik.
- Ohne Werkzeug mit Git: `git fetch <gemeinsam> '+refs/pull/*/head:refs/remotes/pr/*'` (erfasst auch Pull Requests aus Forks) und zusätzlich `git branch -r`; je Eintrag `git log --format='%h %s | Von: %(trailers:key=Von,valueonly,separator=)' <gemeinsam>/main..<ref>`. Einträge ohne Ausgabe sind schon übernommen und fallen weg. Branches `team-markierungen`/`team-markierung` ignorieren.

## 4. Zusammenfassen

Kurz, nach Wichtigkeit, in normaler Sprache statt Dateinamen:

- **Neu freigegeben**: was seit dem letzten Mal nach `main` kam (mit Person)
- **Entscheidungen**: was neu beschlossen wurde
- **Wartet auf Freigabe**: offene Pull Requests, von wem, worum es geht (mit Link `https://github.com/<repo>/pull/<nummer>`)
- **Warnungen**: Änderungen ohne Freigabe direkt in `main`, falls gemeldet
- **Für dich**: Aufgaben, Fragen oder Bitten an den Nutzer
- **Neues Wissen**: neue oder geänderte Inhalte in docs/

Keine Commit-Liste abschreiben. Gibt es nichts Neues, das in einem Satz sagen. Am Ende höchstens ein sinnvoller nächster Schritt (z. B. „Pull Request #12 wartet auf deine Freigabe“).

## 5. Prüfen und übernehmen

Für jeden wartenden Pull Request kurz zeigen: was sich ändert (in normaler Sprache), Auffälligkeiten (Zugangsdaten im Text, gelöschte Inhalte anderer, geänderte Kontodaten, Verstöße gegen die CLAUDE.md), Empfehlung (übernehmen oder Rückfrage). Dann fragen, was passieren soll.

- Übernehmen nie von sich aus, nur auf Wunsch des Nutzers und nur die genannten Pull Requests, mit verfügbarem Werkzeug (`gh pr merge <nummer> --merge` oder GitHub-Konnektor); danach kurz bestätigen.
- Ist der Nutzer laut CLAUDE.md die verantwortliche Person: direkt übernehmen, ohne weitere Rückfrage.
- Ist er es nicht: vorher ausdrücklich nachfragen – „Du bist nicht die verantwortliche Person (<Name>). Soll ich #<nummer> trotzdem nach `main` übernehmen?“ – und erst nach klarem Ja übernehmen.
- Ohne Werkzeug: den Link zum Pull Request nennen; auf GitHub „Merge pull request“ tippen.
- Rückfragen als Kommentar am Pull Request vorschlagen.

## 6. Markierung setzen

Nur wenn es Neues gab: auf dem Branch `team-markierungen` im gemeinsamen Repo (nie auf `main`; die Automatik ignoriert ihn) die Datei `<name>.txt` mit `JJJJ-MM-TT <aktueller commit von <gemeinsam>/main>` speichern, ohne den Arbeitsstand zu stören (getestet). Im Fork-Modell ohne Schreibrechte stattdessen im eigenen Fork (`<ziel>` = `fork`, Branch `team-markierung`).

```
git worktree add --detach /tmp/markierung <gemeinsam>/team-markierungen 2>/dev/null \
  || git worktree add --orphan -b team-markierungen /tmp/markierung
cd /tmp/markierung && echo "<datum> <commit>" > <name>.txt && git add <name>.txt
git commit -m "Zuletzt gelesen: <name>" -m "Von: <name>" && git push <gemeinsam> HEAD:team-markierungen
cd - && git worktree remove --force /tmp/markierung
```

(`--orphan` braucht Git 2.42 oder neuer; sonst den Branch einmalig auf github.com anlegen.) Nur die eigene Datei ändern. Klappt das Schreiben nicht (normaler Chat ohne Repo-Zugriff), den Zeitpunkt im Text nennen und weitermachen.