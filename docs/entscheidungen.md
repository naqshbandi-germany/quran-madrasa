# Entscheidungen

Neue Einträge unten anhängen. Format: `## JJJJ-MM-TT – Thema`, dann Wer, Was, Warum.
Ältere fachliche Entscheidungen stehen in `projekt-notizen.md`.

## 2026-12-13 – Team-Einrichtung

- **Wer:** Elias
- **Was:** Änderungen laufen über eigene Branches; daraus legt Claude einen Pull Request an, Ibrahim gibt frei. Team-Skills liegen in `.claude/skills/`.
- **Warum:** Mehrere Personen arbeiten mit Claude am Projekt; Wissen soll im Repo liegen, nicht in einzelnen Chats.

## 2026-12-21 – Datenbank im eigenen Prisma-Konto

- **Wer:** Ibrahim
- **Was:** Produktions- und Test-Datenbank der Madrasa (und die Datenbank des Sohbat-Archivs) laufen im eigenen Prisma-Konto mit Starter-Tarif statt über den Vercel-Marktplatz im Free-Tarif. Die Datenbank-Variablen in Vercel werden von Hand gepflegt.
- **Warum:** Das Zugriffslimit des Free-Tarifs war erreicht, die Datenbanken waren gesperrt und die Seiten ohne Daten. Ein bezahlter Tarif direkt bei Prisma lässt sich unabhängig von Vercel verwalten.
