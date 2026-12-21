# Entscheidungen

Neue Einträge unten anhängen. Format: `## JJJJ-MM-TT – Thema`, dann Wer, Was, Warum.
Ältere fachliche Entscheidungen stehen in `projekt-notizen.md`.

## 2026-12-13 – Team-Einrichtung

- **Wer:** Elias
- **Was:** Änderungen laufen über eigene Branches; daraus legt Claude einen Pull Request an, Ibrahim gibt frei. Team-Skills liegen in `.claude/skills/`.
- **Warum:** Mehrere Personen arbeiten mit Claude am Projekt; Wissen soll im Repo liegen, nicht in einzelnen Chats.

## 2026-12-21 – Schüler zwischen Kursen umbuchen, Kurs auflösen

- **Wer:** Ibrahim
- **Was:** Lehrkräfte (aus eigenen Kursen) und Admins buchen Teilnehmer zwischen Quran-Kursen um, auch in Kurse
  anderer Lehrkräfte und in versteckte Testkurse, nur innerhalb der Zielgruppe und bei gleichem Preis
  (Kinderkurse mit Familienpreis unter sich). Die Mail an Teilnehmer bzw. Eltern kommt automatisch und immer.
  Beim Auflösen eines Kurses muss das Austragen nicht übernommener Schüler einzeln durch Eintippen des Namens
  bestätigt werden. Die App darf dafür Metadaten und Preis-Position bestehender Abos in Stripe anpassen.
- **Warum:** Falsch gewählte Kurse und Einstufungen (Level 1 statt 2) korrigieren und Testkurse zusammenlegen,
  ohne dass jemand neu buchen oder zahlen muss.
