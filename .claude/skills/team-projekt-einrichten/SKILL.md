---
name: "team-projekt-einrichten"
description: "Richtet ein GitHub-Repo kostenlos für die Zusammenarbeit mit Claude ein: automatische Pull Requests mit Benachrichtigung der verantwortlichen Person, CLAUDE.md, docs/, Skills im Repo. Nutzen bei: Team einrichten."
---

# Team-Projekt einrichten (kostenlos, mit Freigabe)

Ziel: Ein GitHub-Repo wird die gemeinsame Zentrale für alle, die mit Claude am Projekt arbeiten – egal mit welchem Claude-Konto und ob in Claude Code oder in der Claude-App. Alles, was alle wissen sollen, liegt im Repo, nicht in Chats oder im Gedächtnis eines einzelnen Kontos.

**Ablauf:** Niemand ändert `main` direkt. Jede Änderung kommt auf einen eigenen Branch; eine GitHub-Automatik legt dafür **automatisch einen Pull Request** an und **benachrichtigt die verantwortliche Person** (GitHub-App und E-Mail). Sie übernimmt Pull Requests nach `main` – selbst auf GitHub oder einfach per Auftrag an Claude. Andere dürfen das auch, aber erst nach ausdrücklicher Nachfrage von Claude. Schreibt doch jemand direkt nach `main`, meldet eine zweite Automatik das sofort.

Kosten: keine. Die Automatiken laufen wenige Sekunden und liegen weit im kostenlosen Kontingent von GitHub Actions. Bei privaten Repos im kostenlosen Plan kann GitHub direkte Änderungen an `main` nicht technisch sperren – die Regel gilt als Absprache, Claude hält sich daran, und Verstöße werden gemeldet. Wer eine harte Sperre braucht: Repo öffentlich machen und `main` schützen, bezahlter Plan, oder Fork-Modell (Repo in kostenloser Organisation, alle außer der verantwortlichen Person nur mit Leserechten, Arbeit in eigenen Forks).

## 1. Zuerst fragen

Frage in einer Nachricht (mit Auswahlkarte, wenn verfügbar) nach:

1. **Repo** im Format `besitzer/repo`. Gibt es noch keins: auf github.com/new anlegen lassen (leer, ohne README) und warten.
2. **Projektname**, wie er in Dokumenten und Überschriften erscheinen soll.
3. **Beteiligte**: Vornamen und GitHub-Benutzernamen (für Zuständigkeiten und Protokolle).
4. **Wer ist verantwortlich und gibt frei?** Vorname + GitHub-Benutzername.
5. **Worum geht es?** Ein, zwei Sätze zum Projekt, falls nicht schon bekannt.

Frage nichts, was sich aus dem Repo selbst ablesen lässt.

## 2. Zugriff prüfen

- Repo einbinden bzw. klonen (in der Claude-App: Repo zur Sitzung hinzufügen; in Claude Code: im Repo-Ordner arbeiten).
- Klappt der Zugriff nicht: genau sagen, was fehlt (Claude-GitHub-App unter github.com/settings/installations für das Repo freigeben; bei Organisations-Repos muss ein Owner zustimmen; ggf. GitHub in Claude neu verbinden). Dann stoppen.
- Vorhandene Dateien zuerst lesen. Bestehendes nie überschreiben, nur ergänzen. Liegt schon eine CLAUDE.md oder AGENTS.md vor, erweitere sie.

## 3. Struktur anlegen

```
CLAUDE.md                  Anweisungen, Freigabe-Regel, Projektstand (unter ~200 Zeilen)
docs/
  README.md                Was wo liegt
  entscheidungen.md        Beschlüsse mit Datum, Wer, Warum (neue Einträge unten anhängen)
  wissen/README.md         Hintergrundwissen, Texte, Zugangswege (ohne Passwörter)
  protokolle/README.md     Eine Datei pro Arbeitssitzung: JJJJ-MM-TT-name.md
.github/
  CODEOWNERS               Verantwortliche Person für alle Dateien
  workflows/automatischer-pull-request.yml
  workflows/warnung-direkt-auf-main.yml
.claude/
  settings.json            Gemeinsame Regeln für Claude Code
  skills/                  Die Team-Skills – so hat sie jeder automatisch
.gitattributes             Konfliktfreies Zusammenführen der docs-Dateien
.gitignore                 enthält .claude/settings.local.json und CLAUDE.local.md
```

Git speichert keine leeren Ordner: jeder Ordner braucht mindestens eine Datei (README.md oder .gitkeep).

**.gitattributes** genau so anlegen (getestet: zwei Personen können gleichzeitig an dieselbe docs-Datei anhängen, ohne Konflikt). Muss vor allen anderen docs-Änderungen im Repo sein:

```
docs/*.md merge=union
docs/**/*.md merge=union
```

**.github/CODEOWNERS**: eine Zeile `* @<github-name-der-verantwortlichen-person>`.

**Die zwei Automatiken** (mit actionlint geprüft). In beiden Dateien `FREIGEBER_GITHUB_NAME` durch den GitHub-Benutzernamen der verantwortlichen Person ersetzen (ohne @).

`.github/workflows/automatischer-pull-request.yml`:

```yaml
# Jede neue Änderung auf einem Branch landet automatisch in einem Pull Request,
# und die freigebende Person wird benachrichtigt (GitHub-Benachrichtigung + E-Mail).
name: Automatischer Pull Request

on:
  push:
    branches-ignore:
      - main
      - team-markierungen

permissions:
  contents: read
  pull-requests: write

env:
  FREIGEBER: FREIGEBER_GITHUB_NAME   # GitHub-Benutzername der freigebenden Person

jobs:
  pull-request:
    runs-on: ubuntu-latest
    steps:
      - name: Pull Request anlegen oder aktualisieren
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          REPO: ${{ github.repository }}
          BRANCH: ${{ github.ref_name }}
          TITEL: ${{ github.event.head_commit.message }}
          ANZAHL: ${{ toJSON(github.event.commits) }}
        run: |
          set -euo pipefail
          ERSTE_ZEILE="$(printf '%s\n' "$TITEL" | head -n 1)"
          LISTE="$(printf '%s' "$ANZAHL" | jq -r '.[] | "- " + (.message | split("\n")[0]) + "  (" + ((.message | capture("Von: *(?<v>.+)$"; "m").v) // "unbekannt") + ")"')"
          NR="$(gh pr list --repo "$REPO" --head "$BRANCH" --state open --json number --jq '.[0].number // empty')"
          if [ -z "$NR" ]; then
            gh pr create --repo "$REPO" --base main --head "$BRANCH" \
              --title "$ERSTE_ZEILE" \
              --body "$(printf 'Neue Änderungen zur Freigabe:\n\n%s\n\n@%s bitte prüfen und übernehmen.' "$LISTE" "$FREIGEBER")" \
              --reviewer "$FREIGEBER" --assignee "$FREIGEBER" \
            || gh pr create --repo "$REPO" --base main --head "$BRANCH" \
              --title "$ERSTE_ZEILE" \
              --body "$(printf 'Neue Änderungen zur Freigabe:\n\n%s\n\n@%s bitte prüfen und übernehmen.' "$LISTE" "$FREIGEBER")"
          else
            gh pr comment "$NR" --repo "$REPO" \
              --body "$(printf 'Weitere Änderungen:\n\n%s\n\n@%s bitte prüfen.' "$LISTE" "$FREIGEBER")"
          fi
```

`.github/workflows/warnung-direkt-auf-main.yml`:

```yaml
# Meldet der freigebenden Person, wenn jemand ohne Pull Request direkt nach main schreibt.
name: Warnung bei Änderung ohne Freigabe

on:
  push:
    branches: [main]

permissions:
  contents: read
  issues: write

env:
  FREIGEBER: FREIGEBER_GITHUB_NAME

jobs:
  pruefen:
    runs-on: ubuntu-latest
    steps:
      - name: Kam die Änderung über einen Pull Request?
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          REPO: ${{ github.repository }}
          SHA: ${{ github.sha }}
          WER: ${{ github.actor }}
        run: |
          set -euo pipefail
          PRS="$(gh api "repos/$REPO/commits/$SHA/pulls" --jq 'length')"
          if [ "$PRS" = "0" ] && [ "$WER" != "$FREIGEBER" ]; then
            gh issue create --repo "$REPO" \
              --title "Änderung ohne Freigabe in main" \
              --body "$(printf '@%s: %s hat direkt nach main geschrieben, ohne Pull Request (Commit %s). Bitte prüfen.' "$FREIGEBER" "$WER" "$SHA")" \
              --assignee "$FREIGEBER" || true
          fi
```

Nach dem Einsetzen des Namens die YAML-Dateien auf gültige Syntax prüfen (z. B. `actionlint`, wenn installierbar, sonst ein YAML-Parser).

**CLAUDE.md** enthält mindestens:
- Projektname, Zweck, Beteiligte, **verantwortliche Person**
- Grundregel: „Was bleiben soll, kommt ins Repo. Vor der Arbeit CLAUDE.md und docs/ lesen. Am Ende jeder Sitzung Projektstand hier und ein Protokoll in docs/protokolle/ aktualisieren.“
- **Freigabe-Regel**: „Niemand und kein Claude schreibt direkt nach `main`. Jede Änderung – Code und docs – kommt auf einen eigenen Branch `<name>/<thema>` und wird gepusht. Daraus entsteht automatisch ein Pull Request, und <verantwortliche Person> wird benachrichtigt. Übernehmen nach `main`: Bittet <verantwortliche Person> Claude darum, übernimmt Claude den genannten Pull Request ohne weitere Rückfrage. Bittet jemand anderes darum, fragt Claude vorher ausdrücklich nach (z. B. „Du bist nicht die verantwortliche Person (<Name>). Soll ich Pull Request #12 trotzdem nach `main` übernehmen?“) und übernimmt erst nach klarem Ja. Von sich aus übernimmt Claude nie.“
- Commit-Regel: „Jede Commit-Nachricht endet mit einer Zeile `Von: <Vorname>`.“ Nur so lässt sich erkennen, wer etwas geändert hat (die Automatik schreibt das auch in den Pull Request).
- Aufgaben als GitHub Issues mit zuständiger Person
- Sicherheitsregel: Keine Passwörter, Tokens oder Zugangsdaten ins Repo oder in Chats – nur als GitHub-Secrets.
- Abschnitt „Stand und offene Punkte“ (kurz, mit Datum)

**.claude/settings.json** (gültiges JSON, danach mit einem JSON-Parser prüfen):

```json
{
  "permissions": {
    "allow": ["Read", "Edit", "Bash(git status:*)", "Bash(git diff:*)", "Bash(git log:*)", "Bash(git pull:*)", "Bash(git fetch:*)"],
    "deny": ["Bash(git push --force:*)", "Bash(git push origin main:*)", "Bash(git merge:*)", "Read(./.env)"]
  }
}
```

**.claude/skills/**: Die Skills „projektwissen-speichern“, „neueste-aenderungen“ und diesen Skill („team-projekt-einrichten“), sofern in dieser Sitzung verfügbar, unverändert nach `.claude/skills/<name>/SKILL.md` kopieren. Claude Code und Claude-App-Sitzungen mit eingebundenem Repo laden sie dann automatisch – niemand muss sie einzeln installieren. Nur in normalen Chats ohne Repo braucht jede Person sie im eigenen Konto (oder ein Owner des Claude-Teams stellt sie für die Organisation bereit).

**Markierungen** (wer was zuletzt gelesen hat) legt „neueste-aenderungen“ auf dem Branch `team-markierungen` an – nie auf `main`; die Automatik ignoriert diesen Branch.

## 4. Speichern

Die Einrichtung ist die einzige Ausnahme von der Freigabe-Regel: Ist `main` leer, direkt nach `main` speichern; sonst Branch `einrichtung/team` (daraus entsteht dann automatisch ein Pull Request). Commit-Nachricht z. B. „Team-Einrichtung: CLAUDE.md, docs/, Automatiken, Skills“, letzte Zeile `Von: <Vorname>`.

Wird der Push wegen der Dateien in `.github/workflows/` abgelehnt (der Claude-Zugang hat oft kein Recht, Automatiken anzulegen): alles andere speichern und der verantwortlichen Person die zwei Dateien zum Anlegen auf github.com geben (Repo → Add file → Create new file → Pfad und Inhalt einfügen → Commit).

## 5. Abschluss: Schritte, die nur Menschen erledigen können

Kurz zusammenfassen, was angelegt wurde, dann diese Liste geben (alles kostenlos):

1. **Eigene GitHub-Konten** für alle und als Mitarbeiter ins Repo einladen (Repo → Settings → Collaborators) oder Repo in eine kostenlose Organisation verschieben. Bei einem gemeinsamen Konto sieht man nicht, wer was gemacht hat, und die Benachrichtigung geht an alle.
2. **Automatiken erlauben** (verantwortliche Person): Repo → Settings → Actions → General → ganz unten „Allow GitHub Actions to create and approve pull requests“ einschalten → Save. Ohne diesen Haken kann die Automatik keine Pull Requests anlegen.
3. **Benachrichtigungen prüfen** (verantwortliche Person): auf der Repo-Seite „Watch“ → „All Activity“ oder mindestens „Participating and @mentions“; unter github.com/settings/notifications E-Mail und/oder die GitHub-App am Handy aktivieren.
4. **Testen**: Eine Person pusht einen kleinen Test-Branch. Nach etwa einer Minute muss ein Pull Request da sein und die verantwortliche Person eine Benachrichtigung haben.
5. Jede Person verbindet ihr GitHub mit ihrem Claude-Konto und gibt das Repo frei.
6. In der Claude-App ein Projekt mit dem Projektnamen anlegen, Anweisung: „Arbeite nach CLAUDE.md und docs/ im Repo <repo>. Änderungen nur auf eigenem Branch, Commits enden mit ‚Von: <Vorname>‘.“ und es mit den anderen teilen (Rolle „Kann bearbeiten“).
7. Schreiben ins Repo geht nur in Sitzungen mit Repo-Zugriff (Claude Code oder eine Claude-App-Sitzung mit eingebundenem Repo). Ein normaler Chat kann Repo-Inhalte höchstens lesen.
8. Optional: Claude-GitHub-App für „@claude“ in Issues und Pull Requests.

Weise darauf hin, dass Chats und Claude-Gedächtnis pro Konto getrennt bleiben und deshalb die Skills „projektwissen-speichern“ und „neueste-aenderungen“ den Austausch übernehmen.