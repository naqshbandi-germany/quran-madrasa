---
name: "projektwissen-speichern"
description: "Speichert für das Projekt relevante Inhalte aus dem Chat (Entscheidungen, Texte, Wissen, Stand) auf einem Branch im GitHub-Repo; Claude legt dafür einen Pull Request zur Freigabe an. Nutzen bei: speichern, festhalten."
---

# Projektwissen im Repo speichern

Ziel: Was in einem Chat erarbeitet oder entschieden wurde, landet im gemeinsamen Repo, sodass andere Personen und deren Claude es lesen können. Gespeichert wird auf einem eigenen Branch; Claude legt dafür einen Pull Request an und trägt die verantwortliche Person als Prüfer ein, die freigibt.

## 1. Repo, Person und Regeln klären

- Welches Repo? Aus dem Gespräch, dem Projekt oder der CLAUDE.md ablesen. Nur wenn unklar, einmal kurz fragen.
- Name der Person, für die gespeichert wird: aus dem Gespräch; wenn unklar, einmal fragen.
- Repo einbinden bzw. aktuellen Stand holen (`git fetch origin`), dann CLAUDE.md und docs/README.md lesen und deren Regeln befolgen, vor allem die Freigabe-Regel und wer verantwortlich ist. Arbeitet das Team im Fork-Modell (laut CLAUDE.md), in den eigenen Fork pushen und den Pull Request ans gemeinsame Repo richten.
- Fehlt die Struktur, auf den Skill „team-projekt-einrichten“ hinweisen.

## 2. Auswählen, was relevant ist

Geh den Chat durch und sammle nur, was für das Projekt Bestand hat:

- **Entscheidungen** (was, wer, warum, Datum) → am Ende von `docs/entscheidungen.md` anhängen
- **Wissen und Inhalte** (Texte, Recherche, Anleitungen, Kontaktwege ohne Zugangsdaten) → passende Datei in `docs/wissen/`; bestehende Datei am Ende ergänzen statt neue anlegen
- **Neue oder erledigte Aufgaben** → im Abschnitt „Stand und offene Punkte“ der CLAUDE.md; wenn das Team Issues nutzt und Zugriff besteht, als Issue
- **Was in dieser Sitzung passiert ist** → `docs/protokolle/JJJJ-MM-TT-<name>.md` (3–8 Stichpunkte: erledigt, entschieden, offen)

Nicht speichern: Smalltalk, verworfene Zwischenstände, persönliche Daten Dritter ohne Projektbezug und niemals Passwörter, Tokens, IBAN-Freitext aus unsicheren Quellen oder andere Geheimnisse. Bei Zweifel nachfragen.

## 3. Kurz bestätigen lassen

Zeige eine knappe Liste „Das würde ich zur Freigabe speichern: … in Datei …“. Hat der Nutzer schon klar gesagt, was gespeichert werden soll, oder arbeitet er unbeaufsichtigt, direkt weitermachen und es danach nennen.

## 4. Schreiben

- Klar und für jemanden verständlich, der den Chat nicht kennt. Datum und Namen angeben.
- Bestehende Inhalte anderer nicht umschreiben oder löschen; nur ergänzen, möglichst am Ende einer Datei. Widerspricht Neues etwas Altem, beides kenntlich machen („ersetzt Entscheidung vom …“).
- CLAUDE.md kurz halten; Details gehören nach docs/.

## 5. Auf einem Branch speichern und Pull Request anlegen

1. Branch vom aktuellen Stand: `git switch -c <name>/wissen-<JJJJ-MM-TT> origin/main`. Gibt es ihn schon (offener Pull Request vom selben Tag): wechseln und `git rebase origin/main` – neue Commits landen dann im selben Pull Request. Mit der `.gitattributes`-Regel aus „team-projekt-einrichten“ lösen sich Konflikte in docs-Dateien selbst. Kommt trotzdem einer: beide Fassungen behalten, Konfliktmarker entfernen, melden.
2. Commit mit sprechendem Titel – der erste Commit wird zum Titel des Pull Requests –, letzte Zeile `Von: <Vorname>`, z. B. `git commit -m "Projektwissen: Entscheidung Kalender, Protokoll 11.12." -m "Von: Anna"`.
3. Branch pushen: `git push -u origin HEAD` – nie nach `main`, nie `--force`.
4. Pull Request anlegen und die verantwortliche Person laut CLAUDE.md als Prüfer eintragen (`gh pr create --base main --reviewer <verantwortliche Person>` oder GitHub-Konnektor; ist der Branch noch nicht fertig, als Draft). Gibt es für den Branch schon einen offenen Pull Request, landen neue Commits automatisch darin. Ohne Werkzeug den Link `https://github.com/<repo>/compare/main...<branch>` nennen.
5. Nicht von sich aus nach `main` übernehmen. Ist der Nutzer laut CLAUDE.md die verantwortliche Person und möchte übernehmen, direkt übernehmen (`gh pr merge <nummer> --merge` oder GitHub-Konnektor) und kurz bestätigen. Bittet jemand anderes darum, nicht übernehmen, sondern auf die verantwortliche Person verweisen (Pull Request zur Freigabe vorlegen).

**Kein Schreibzugriff in dieser Sitzung** (normaler Chat ohne eingebundenes Repo): Nichts vortäuschen. Die fertigen Texte mit Dateipfad ausgeben und sagen, wie man sie speichert: in einer Sitzung mit Repo-Zugriff erneut „speichern“ sagen, oder auf github.com die Datei öffnen, auf den Stift tippen, Text einfügen und „Create a new branch … and start a pull request“ wählen.

## 6. Rückmeldung

In ein bis drei Sätzen: was in welche Datei kam, dass es als Pull Request auf die Freigabe durch <verantwortliche Person> wartet (mit Link, falls bekannt), dass sie als Prüfer eingetragen und damit benachrichtigt ist, und dass die anderen es nach der Freigabe mit dem Skill „neueste-aenderungen“ oder direkt auf GitHub sehen.