# Plan: Kursaufbau mit Abschnitten und Inhalten

Stand: 16.12.2026. Entscheidungen E1–E10 getroffen (Abschnitt 10), noch nichts davon umgesetzt.

Ziel: Die Grundfunktionen einer Lernplattform (Vorlage: Moodle, siehe Tabelle „Moodle-Funktionen
zum Abhaken“) in die Madrasa-Plattform einbauen, damit alles in einem System läuft. Begonnen wird
mit dem **Kursaufbau** (Abschnitte und Inhalte pro Kurs), weil Aufgaben, Tests, Abschluss,
Zertifikate und Forum darauf aufbauen.

## 1. Leitlinien

1. **Nichts geht verloren, nichts zieht vorzeitig um.** Alle bestehenden Funktionen bleiben an
   ihren alten Stellen, bis sie im Kursaufbau vollständig eingebaut und getestet sind. Erst dann
   zieht eine Funktion um (Ablauf in Abschnitt 7).
2. **Hinter einem Schalter pro Kurs.** Zwischenstände dürfen gemergt werden (Merge = Deploy),
   weil der neue Kursaufbau ohne Schalter für niemanden sichtbar ist.
3. **Nur hinzufügende Migrationen**, solange der Umzug läuft. Keine Spalte und keine Tabelle wird
   gelöscht oder umbenannt, bevor die letzte Phase (Aufräumen) freigegeben ist.
   `scripts/migrate-on-production.mjs` spielt Migrationen beim Deploy automatisch ein.
4. **Neue Tabellen statt neuer Spalten an `Course`.** Neue Spalten an `Course` machen die
   Vercel-Vorschau rot (ISR-Seiten bauen gegen die Produktions-DB, siehe Projekt-Notizen). Nach
   dem Merge von #119 entfällt dieses Problem, die Regel schadet aber nicht.
5. **Teilnehmer statt Konto.** Fortschritt, Abgaben und Abschluss hängen am `Participant`
   (ein Konto kann mehrere Kinder anmelden), so wie heute schon `SessionEvaluation` und
   `ReadingSample`.
6. **Bestehende Bausteine wiederverwenden:** Mediathek (`MediaFile`, Blob-Speicher), Hörproben-
   Rekorder, `PageHeader`/`ROW_ACTION`, `DateTimeField`, E-Mail-Vorlagen, Benachrichtigungs-Feed,
   „Ansehen als“.
7. **Repo ist öffentlich:** keine Schlüssel, URLs oder internen Zahlen in Code, Commits oder PRs.
   Für den Kursaufbau sind **keine neuen Umgebungsvariablen** geplant. Falls doch eine nötig wird,
   steht dabei, ob sie geheim oder öffentlich ist.

## 2. Ausgangslage im Code

| Bereich | Heute | Dateien |
| --- | --- | --- |
| Kurs | `Course` mit Titel, Beschreibung, Preis, Laufzeit, Stufe, Sichtbarkeit, Geheimlink | `prisma/schema.prisma` |
| Live-Unterricht | `SessionSeries` → `ClassSession` (Jitsi/Zoom), `ScheduleSlot` für den Stundenplan | `src/lib/series*.ts`, Reiter „Sitzungen“ |
| Notizen zur Stunde | `ClassSession.lessonContent`, `homework`, `readingRequest` (je ein Text) | `teacher/courses/[id]/sitzungen/[sessionId]` |
| Auswertung | `SessionEvaluation`: Anwesenheit, Sure/Vers, Tadschwid 1–5, Kommentar | `src/lib/progress.ts` |
| Hörproben | `ReadingSample` (Teilnehmer, Kurs, optional Stunde), `TrialSample` (ohne Konto) | `src/lib/reading-samples.ts`, `src/lib/trial-samples.ts` |
| Probestunden | `TrialLesson` + `TrialGuest`, Gast ohne Konto mit persönlichem Link | `src/lib/trial-*.ts`, `teacher/termine` |
| Warteliste | `WaitlistEntry` ohne Konto, Anzeige im Reiter „Teilnehmer“ | `src/lib/waitlist-*.ts` |
| Einladungen | `Invitation` (Link/Mail, optional kostenlos, optional Hörprobe) | `src/lib/invite*.ts` |
| Material | `MediaFile` pro Lehrkraft; nur per E-Mail an Schüler, im Kurs nicht abrufbar | `src/lib/media*.ts`, `api/media` |
| Feedback | `SessionFeedback` nach der Stunde | `src/lib/session-feedback.ts` |
| Lehrer-Kursseite | Reiter Teilnehmer, Sitzungen, Nachrichten, Einstellungen | `teacher/courses/[id]/course-tabs.tsx` |
| Schüler-Kursseite | Dashboard-Karte + „Lernverlauf“ (`/dashboard/kurse/[courseId]`) + Hörprobe aufnehmen | `src/app/(site)/dashboard` |

Wichtig für den Plan:

- `/api/media/[id]` liefert Dateien **nur an Lehrkräfte und Admins**. Für Schüler braucht es
  einen neuen, geprüften Abruf.
- Wird eine Mediathek-Datei gelöscht, verschwindet sie samt Blob sofort (`deleteMediaFile`). Wird
  das Konto einer Lehrkraft gelöscht, löschen sich ihre Dateien mit (`onDelete: Cascade`).
- Es gibt **keinen Texteditor** mit Formatierung und **keine Unterstützung für Arabisch von
  rechts nach links**.
- Teilnehmer vom Typ `OTHER` (Erwachsene ohne eigenes Konto) und Kinder mit eigener Adresse
  können sich **nicht anmelden**. Sie bekommen heute nur persönliche Links (Feedback, Hörprobe).
- Es gibt **keine automatischen Tests**, nur Lint, Typprüfung und Build in der CI.

## 3. Begriffe

- **Kursaufbau:** die neue Kursseite aus Abschnitten und Inhalten.
- **Abschnitt:** Gliederung eines Kurses, z. B. „Woche 1“, „Sure Al-Fatiha“, „Tadschwid: Nun
  Sakina“. Optional mit Unterabschnitten.
- **Inhalt:** ein Element in einem Abschnitt. Entweder **Material** (Textseite, Datei, Ordner,
  Link, Text- und Medienfeld, Video/Audio, später Buch) oder **Aktivität** (später Aufgabe,
  Hörprobe, Test, Abstimmung …).
- **Baustein:** ein Inhalt, der eine bestehende Funktion in den Kursaufbau holt (Live-Unterricht,
  Probestunde, Hörprobe, Warteliste).

## 4. Datenmodell (Entwurf)

Alle Tabellen sind neu. An bestehenden Tabellen kommen nur optionale Verweise dazu, und erst in
der Phase, die sie braucht.

```prisma
// Schalter und Einstellungen des Kursaufbaus pro Kurs (eigene Tabelle, siehe Leitlinie 4).
model CourseContentSettings {
  courseId  String   @id
  course    Course   @relation(fields: [courseId], references: [id], onDelete: Cascade)
  mode      CourseContentMode @default(OFF)
  // Darstellung: Themen (frei benannte Abschnitte) oder Wochen (Abschnitte mit Datum).
  // Wählt die Lehrkraft beim Einrichten des Kurses selbst (Entscheidung E6).
  format    CourseFormat @default(TOPICS)
  updatedAt DateTime @updatedAt
}

enum CourseContentMode {
  OFF      // nur alte Ansicht (Standard, auch wenn kein Eintrag existiert)
  TEAM     // Lehrkraft des Kurses und Admins sehen und bearbeiten den Kursaufbau
  ON       // auch Teilnehmer sehen den Kursaufbau
}

enum CourseFormat {
  TOPICS
  WEEKS
}

model CourseSection {
  id             String    @id @default(cuid())
  courseId       String
  course         Course    @relation(fields: [courseId], references: [id], onDelete: Cascade)
  // Unterabschnitt: höchstens eine Ebene tief (Moodle 5 erlaubt auch nur eine)
  parentId       String?
  parent         CourseSection?  @relation("Subsections", fields: [parentId], references: [id], onDelete: Cascade)
  children       CourseSection[] @relation("Subsections")
  title          String
  summary        String?   // kurzer Einleitungstext (Editor-Format, siehe Abschnitt 6.3)
  position       Int
  // Sichtbarkeit: verborgen oder erst ab einem Zeitpunkt (gespeichert in UTC, eingegeben in
  // der Zeitzone der Lehrkraft wie bei den Terminserien)
  isHidden       Boolean   @default(false)
  availableFrom  DateTime?
  // Für wen der Abschnitt gedacht ist (siehe Abschnitt 5.4): Teilnehmer, zusätzlich
  // Probestunden-Gäste und Eingeladene, oder öffentlich als Kursvorschau
  audience       SectionAudience @default(PARTICIPANTS)
  createdAt      DateTime  @default(now())
  updatedAt      DateTime  @updatedAt

  items CourseItem[]

  @@index([courseId, position])
}

enum SectionAudience {
  PARTICIPANTS
  GUESTS        // auch Probestunden-Gäste, Eingeladene und Wartende (über ihren Link)
  PUBLIC        // auch auf der öffentlichen Kursseite (Kursvorschau)
}

model CourseItem {
  id             String      @id @default(cuid())
  courseId       String      // doppelt zum Abschnitt, damit Zugriffsprüfungen eine Abfrage sparen
  course         Course      @relation(fields: [courseId], references: [id], onDelete: Cascade)
  sectionId      String
  section        CourseSection @relation(fields: [sectionId], references: [id], onDelete: Cascade)
  type           CourseItemType
  title          String
  body           String?     // Text der Seite bzw. Beschreibung (Editor-Format)
  url            String?     // Link, Video-Adresse
  position       Int
  isHidden       Boolean     @default(false)
  availableFrom  DateTime?
  // Optional einer Live-Stunde zugeordnet (z. B. Material oder Hausaufgabe zur Stunde)
  sessionId      String?
  session        ClassSession? @relation(fields: [sessionId], references: [id], onDelete: SetNull)
  // Abschluss: keiner, Häkchen durch Teilnehmer, automatisch beim Ansehen, später bei Abgabe
  completion     CompletionRule @default(NONE)
  // Typabhängige Einstellungen, die keine eigene Spalte brauchen (z. B. Anzeige als Liste/Kacheln)
  settings       Json        @default("{}")
  createdById    String
  createdAt      DateTime    @default(now())
  updatedAt      DateTime    @updatedAt

  files       CourseItemFile[]
  completions CourseItemCompletion[]
  views       CourseItemView[]

  @@index([sectionId, position])
  @@index([courseId])
  @@index([sessionId])
}

enum CourseItemType {
  PAGE          // Textseite
  TEXT          // Text- und Medienfeld direkt auf der Kursseite
  FILE          // eine Datei
  FOLDER        // mehrere Dateien
  LINK          // externe Webseite
  VIDEO         // YouTube/Vimeo oder Audio/Video aus der Mediathek
  LIVE          // Baustein Live-Unterricht (Phase 4)
  // spätere Phasen: ASSIGNMENT, SAMPLE (Hörprobe), TRIAL, WAITLIST, BOOK, QUIZ, CHOICE, FORUM …
}

enum CompletionRule {
  NONE
  MANUAL
  VIEW
}

// Gespeicherter Dateiinhalt, einmal pro Inhalt (Prüfsumme). Mediathek und Kurse verweisen
// darauf; gleiche Dateien liegen nur einmal im Speicher. Siehe Entscheidung E4 und 5.4.
model StoredFile {
  id           String   @id @default(cuid())
  sha256       String   @unique
  mimeType     String
  sizeBytes    Int
  data         Bytes?   // kleine Dateien wie bisher in der Datenbank
  blobPathname String?
  blobUrl      String?
  createdAt    DateTime @default(now())
  mediaFiles   MediaFile[]
  courseFiles  CourseFile[]
}

// Datei, die dem Kurs gehört (nicht der Lehrkraft). Bleibt bei Lehrkraftwechsel, beim Löschen
// der Mediathek-Datei und beim Löschen eines Lehrkraft-Kontos erhalten. Entscheidung E4.
model CourseFile {
  id                String     @id @default(cuid())
  courseId          String
  course            Course     @relation(fields: [courseId], references: [id], onDelete: Cascade)
  storedFileId      String
  storedFile        StoredFile @relation(fields: [storedFileId], references: [id], onDelete: Restrict)
  title             String
  fileName          String
  addedById         String?    // wer sie hinzugefügt hat (SetNull bei Konto-Löschung)
  sourceMediaFileId String?    // nur Herkunft, keine Abhängigkeit
  createdAt         DateTime   @default(now())
  items             CourseItemFile[]

  @@index([courseId])
}

// Datei eines Inhalts (Datei- oder Ordner-Aktivität).
model CourseItemFile {
  id           String     @id @default(cuid())
  itemId       String
  item         CourseItem @relation(fields: [itemId], references: [id], onDelete: Cascade)
  courseFileId String
  courseFile   CourseFile @relation(fields: [courseFileId], references: [id], onDelete: Restrict)
  position     Int

  @@unique([itemId, courseFileId])
}

// MediaFile bekommt ein Feld storedFileId (Phase 2, mit Übernahme der vorhandenen Dateien:
// Prüfsumme berechnen, gleiche Inhalte zusammenlegen). data/blob* in MediaFile entfallen danach.

// Erledigt-Häkchen pro Teilnehmer (Phase 3)
model CourseItemCompletion {
  itemId        String
  item          CourseItem  @relation(fields: [itemId], references: [id], onDelete: Cascade)
  participantId String
  participant   Participant @relation(fields: [participantId], references: [id], onDelete: Cascade)
  completedAt   DateTime    @default(now())
  // MANUAL (Häkchen), AUTO (angesehen/abgegeben) oder TEACHER (von der Lehrkraft gesetzt)
  source        String

  @@id([itemId, participantId])
}

// Erster und letzter Abruf pro Teilnehmer (für „angesehen“ und den Bericht der Lehrkraft;
// bewusst kein vollständiges Protokoll, siehe Datenschutz in Abschnitt 9)
model CourseItemView {
  itemId        String
  item          CourseItem  @relation(fields: [itemId], references: [id], onDelete: Cascade)
  participantId String
  participant   Participant @relation(fields: [participantId], references: [id], onDelete: Cascade)
  firstViewedAt DateTime    @default(now())
  lastViewedAt  DateTime    @default(now())

  @@id([itemId, participantId])
}
```

Dazu kommen die Gegenrelationen an `Course`, `Participant`, `MediaFile` und `ClassSession`
(nur Prisma-Felder, keine neuen Spalten in diesen Tabellen).

Später (eigene Phasen, hier nur zur Einordnung, damit das Modell jetzt schon passt):

- `Submission` (Abgabe zu einem Inhalt pro Teilnehmer: Text, Dateien, Audio, Frist, Note,
  Rückmeldung). `ReadingSample` und `TrialSample` bekommen dann ein optionales `itemId`.
- `Question`, `QuestionCategory`, `QuizAttempt` für Tests.
- `TrialLesson` und `Invitation` bekommen ein optionales `itemId`, wenn Probestunde und Einladung
  als Baustein im Kursaufbau stehen.

## 5. Funktionen und Oberfläche

### 5.1 Anordnung wie in Moodle

Ist der Schalter auf `TEAM` (für das Team) bzw. `ON` (für alle), sieht die Kursseite aus wie in
Moodle. Die heutigen Reiter werden dabei nur neu einsortiert, ihre Seiten bleiben zunächst dieselben.

| Stelle wie in Moodle | Was dort liegt | Heute in der Madrasa |
| --- | --- | --- |
| Kopf: Kursname, rechts Schalter „Bearbeitungsmodus“ | Bearbeiten nur für Lehrkraft und Admins | Formulare direkt in den Reitern |
| Kursnavigation: **Kurs** | Kursseite mit Abschnitten, Arbeitsmaterialien und Aktivitäten | neu |
| Kursnavigation: **Einstellungen** | Kursdaten, Kursformat, Schalter Kursaufbau | Reiter „Einstellungen“ |
| Kursnavigation: **Teilnehmer** | Eingeschriebene, Eingeladene, Warteliste, Einschreibemethoden | Reiter „Teilnehmer“ |
| Kursnavigation: **Bewertungen** | Lernstand, Tadschwid, später Noten; für Teilnehmer der eigene Verlauf | Lernstand im Reiter „Teilnehmer“, „Lernverlauf“ im Schülerbereich |
| Kursnavigation: **Berichte** | Aktivitätsabschluss, Anwesenheit, Feedback, Abrufe | Anwesenheit und Feedback im Reiter „Sitzungen“ |
| Kursnavigation: **Mehr** | Nachrichten, Termine und Sitzungen, Kurs wiederverwenden (Phase 8), Fragensammlung (Phase 9+) | Reiter „Nachrichten“ und „Sitzungen“ |
| **Kursindex** (linke Leiste, ein- und ausklappbar) | alle Abschnitte und Inhalte, mit Erledigt-Zeichen | neu |
| **Blöcke** (rechte Leiste) | Anstehende Termine und Fristen; Neues im Kurs (Lehrkraft) bzw. Fortschritt (Teilnehmer) | Dashboard-Karte, Zähler am Reiter „Sitzungen“ |
| Abschnitt **„Allgemein“** (immer oben) | Ankündigungen und Live-Unterricht (wie BigBlueButton in Moodle) | Stundenplan, „Klasse beitreten“, Nachrichten an alle |
| Abschnitt für Gäste (Gastzugang) | Probestunde, Hörprobe zur Aufnahme, Warteliste | Probestunden unter „Termine“, Warteliste im Reiter „Teilnehmer“ |
| Aktivität als Zeile | Symbol (Farbe je Zweck), Name, Datum/Frist, rechts der Erledigt-Knopf („Als erledigt kennzeichnen“ bzw. „Zu erledigen: Ansehen/Abgeben“) | neu |
| „+ Aktivität oder Material hinzufügen“ je Abschnitt | Aktivitätsauswahl mit „Alle“, „Aktivitäten“, „Arbeitsmaterial“ | neu |
| Menü ⋮ an Abschnitt und Aktivität | bearbeiten, nach oben/unten, verbergen, ab Datum freigeben, löschen | neu |
| Aktivität öffnen | eigene Seite mit Brotkrumen „Kurs › Abschnitt › Aktivität“ und Erledigt-Bedingungen unter dem Titel | neu |

Die Teilnehmer-Navigation hat nur **Kurs** und **Bewertungen** (dort der heutige „Lernverlauf“).
Gäste sehen nur **Kurs** mit den Abschnitten für Gäste.

Routen (Vorschlag): `/teacher/courses/[id]` bleibt der Einstieg; bei `TEAM`/`ON` zeigt er die
Kursseite, die übrigen Stellen bekommen Unterpfade (`/einstellungen`, `/teilnehmer`,
`/bewertungen`, `/berichte`, dazu die bestehenden `/sitzungen` und `/nachrichten` unter „Mehr“).
Bei `OFF` bleibt alles wie heute. Für Teilnehmer: `/dashboard/kurse/[courseId]` (Kurs) und
`/dashboard/kurse/[courseId]/bewertungen` (heutiger Lernverlauf).

### 5.2 Bearbeiten (Lehrkraft und Admin)

- **Kursformat** (Entscheidung E6): Beim Einrichten wählt die Lehrkraft „Themen“ (Abschnitte frei
  benannt, z. B. nach Suren oder Tadschwid-Regeln) oder „Wochen“ (ein Abschnitt pro Kalenderwoche ab
  Kursbeginn, Titel automatisch mit Datum, umbenennbar). Später unter Einstellungen umstellbar, die
  Inhalte bleiben erhalten. Andere Moodle-Formate (sozial, Einzelaktivität) gibt es nicht; zur
  Kommunikation mit den Schülern dienen die Ankündigungen.
- Bearbeitungsmodus oben rechts einschalten. Erst dann erscheinen die Menüs ⋮, „+ Aktivität oder
  Material hinzufügen“ und „+ Abschnitt hinzufügen“.
- Abschnitte anlegen, umbenennen, verbergen, ab Datum freigeben, verschieben (Menüpunkte „Nach
  oben“ / „Nach unten“ statt Ziehen: einfacher, geht auf dem Handy und ist barrierefrei), löschen
  mit Rückfrage. „Allgemein“ lässt sich nicht löschen.
- Aktivitäten und Material über die Aktivitätsauswahl → Formular (`max-w-4xl`, wie alle Formulare).
  Bearbeiten, verbergen, verschieben (auch in einen anderen Abschnitt), löschen.
- Dateien aus der Mediathek wählen oder direkt hochladen. Beides legt eine **Kursdatei** an, die dem
  Kurs gehört (Entscheidung E4). Direkt Hochgeladenes kann zusätzlich in die eigene Mediathek.
- **Vorschau als Teilnehmer** über den vorhandenen Modus „Ansehen als“ (Admins) und einen Knopf
  „So sehen es die Teilnehmer“ für Lehrkräfte.
- Der Schalter steht unter **Einstellungen** des Kurses. Anfangs dürfen ihn nur Admins umlegen
  (Entscheidung E1).

### 5.3 Teilnehmer bzw. Konto-Inhaber

- Ein Konto mit mehreren Teilnehmern im selben Kurs wählt oben „Für“ (z. B. zwei Kinder).
  Häkchen, Abgaben und Fortschritt gelten für den gewählten Teilnehmer.
- Abschnitte aufklappbar, Kursindex links, Fortschrittsbalken ab Phase 3.
- Teilnehmer ohne eigenes Konto (`OTHER`, Kinder mit eigener Adresse): siehe Entscheidung E2.
- Dashboard-Karte „Meine Kurse“: Hinweis „3 neue Inhalte“ und Link zum Kurs.

### 5.4 Dateien und Medien

- Neuer Abruf `/api/kurs/datei/[itemId]/[fileId]` mit Prüfung: Lehrkraft des Kurses, Admin oder
  Konto-Inhaber eines eingeschriebenen Teilnehmers; Inhalt nicht verborgen und schon freigegeben.
  Ausgabe über das vorhandene `streamMediaFile` (privater Blob-Speicher bleibt privat).
- Erlaubte Dateitypen erweitern: Audio `m4a`, `ogg`, `wav`, Video `mp4`, `webm` (heute nur `mp3`
  und Dokumente/Bilder). Video nur mit Blob-Speicher (Datenbank-Grenze 4 MB).
- PDFs und Bilder im Browser anzeigen, Audio/Video im eingebetteten Player.
- YouTube/Vimeo: Einbettung erst nach Klick („Video laden, dabei werden Daten an YouTube
  übertragen“), über `youtube-nocookie.com`. Datenschutzerklärung ergänzen.
- **Dateien gehören dem Kurs** (Entscheidung E4, 16.12.2026). Grund: Ein Kurs kann von einer
  anderen Lehrkraft übernommen werden. Löschen in der Mediathek oder eines Lehrkraft-Kontos lässt
  die Kursdateien unberührt. Der Kurs hat unter „Mehr“ eine Übersicht „Kursdateien“.
- **Doppelte Dateien erkennen** (zentral, für Mediathek und Kurse): Beim Hochladen wird eine
  Prüfsumme (SHA-256) berechnet. Gibt es den Inhalt schon, wird nichts neu gespeichert, sondern auf
  die vorhandene Datei verwiesen (`StoredFile`). Eine Kursdatei aus der Mediathek ist daher nur ein
  neuer Eintrag, keine zweite Kopie im Speicher.
- Liegt dieselbe Datei schon in der **eigenen** Mediathek, zeigt der Upload einen Hinweis („Diese
  Datei hast du schon als „…“, trotzdem hinzufügen?“). Gleiche Dateien anderer Lehrkräfte werden
  still zusammengelegt, ohne Hinweis (niemand erfährt, was andere hochgeladen haben).
- Der gespeicherte Inhalt wird erst gelöscht, wenn kein Mediathek- und kein Kurseintrag mehr darauf
  verweist. **Eine Datei, die noch irgendwo gebraucht wird, darf nie gelöscht werden.** Absicherung
  in drei Stufen:
  1. Datenbank: `onDelete: Restrict` von Mediathek- und Kurseinträgen auf `StoredFile`. Die
     Datenbank verweigert das Löschen, solange ein Verweis besteht, auch bei Fehlern im Code.
  2. Löschen nur in einer Transaktion: Eintrag entfernen, Verweise neu zählen, `StoredFile` nur bei
     null Verweisen löschen. Gleichzeitiges Hochladen derselben Datei wird dabei berücksichtigt.
  3. Der Inhalt im Blob-Speicher wird erst danach und mit Verzögerung entfernt (Papierkorb, z. B.
     30 Tage); ein Aufräumlauf prüft vor dem endgültigen Löschen noch einmal, dass kein Verweis
     existiert.
  Dazu automatische Tests für genau diese Fälle (Entscheidung E5).
- Die Mail „Nachricht an Teilnehmer“ bekommt die Option „Dateien auch im Kurs ablegen“.

### 5.5 Wer sieht was

| Person | sieht Abschnitte mit `audience` | Zugang |
| --- | --- | --- |
| Lehrkraft des Kurses, Admin | alle, auch verborgene | Anmeldung |
| eingeschriebener Teilnehmer | PARTICIPANTS, GUESTS, PUBLIC (nur sichtbar und freigegeben) | Konto bzw. Entscheidung E2 |
| Probestunden-Gast, Eingeladener, Wartender | GUESTS, PUBLIC | persönlicher Link ohne Konto |
| alle | PUBLIC | öffentliche Kursseite (Kursvorschau) |

Die Prüfung liegt an einer Stelle (`src/lib/course-content-access.ts`) und wird von Seiten,
Datei-Abruf und Aktionen gleichermaßen genutzt. Ein abgelaufenes Abo (Enrollment entfernt)
beendet den Zugang.

## 6. Querschnittsthemen

### 6.1 Schalter

- Kein Eintrag in `CourseContentSettings` = `OFF`. Alle bestehenden Kurse bleiben also unverändert.
- `TEAM`: Lehrkraft und Admins bauen den Kurs auf, Teilnehmer merken nichts.
- `ON`: Teilnehmer sehen den Kursaufbau zusätzlich zu allem, was es heute gibt.
- Der Schalter steuert nur die Anzeige. Daten bleiben beim Zurückschalten erhalten.
- Später (Phase 7): Standard für neue Kurse auf `ON`, danach Schalter entfernen.

### 6.2 Arabisch und Rechts-nach-links

- Alle Textfelder des Kursaufbaus mit `dir="auto"`, damit arabische Absätze von rechts nach links
  laufen, deutsche von links nach rechts.
- Eine Schrift für Arabisch über `next/font` (z. B. Amiri oder Noto Naskh Arabic, wie die
  vorhandenen Schriften in `src/lib/fonts.ts`). Für Quran-Text später ggf. eine Uthmani-Schrift.
- Im Editor ein Knopf „Arabisch“ für einen Absatz mit rechts-nach-links und größerer Schrift.
- Die Oberfläche selbst bleibt deutsch. Mehrsprachigkeit ist ein eigenes Projekt (Tabelle Zeile 74).

### 6.3 Texteditor

- **Entschieden (E3, 16.12.2026): WYSIWYG-Editor, z. B. Tiptap.** Grund: so einfach wie möglich
  für die Lehrkräfte. Man sieht beim Schreiben, wie der Text aussieht (wie in Word).
- Werkzeugleiste bewusst klein halten: fett, kursiv, Überschrift, Liste, Link, Bild aus der
  Mediathek, Arabisch-Absatz. Keine Schriftarten, Farben oder Schriftgrößen frei wählbar.
- Beim Einfügen aus Word oder Webseiten nur die erlaubten Formate übernehmen, den Rest verwerfen.
- Gespeichert wird das Dokument des Editors (JSON) oder bereinigtes HTML; angezeigt wird es nur über
  eine Positivliste erlaubter Elemente (kein eingeschleustes HTML/Skript).
- Arabisch von rechts nach links im Editor früh mit echten Texten testen (gemischt mit Deutsch).
- Derselbe Editor ersetzt später die einfachen Textfelder „Was durchgenommen wurde“ und
  „Hausaufgabe“.

### 6.4 Benachrichtigungen und Mails

- **Die Schüler stellen selbst ein, welche Benachrichtigungen sie bekommen** (Entscheidung E9),
  in den vorhandenen E-Mail-Einstellungen (`EmailSettings`, pro E-Mail-Adresse, auch ohne Konto über
  den persönlichen Link `/email-einstellungen/<token>`). Neue Arten in
  `src/lib/email-optout-types.ts`, je mit der Wahl **sofort / einmal am Tag gesammelt / keine**:
  - Neue Inhalte und Materialien im Kurs
  - Neue Aufgabe und nahende Abgabefrist (ab Phase 5)
  - Rückmeldung oder Bewertung der Lehrkraft (ab Phase 5)
  Standard für neue Teilnehmer: einmal am Tag gesammelt. Gesammelte Mails über den vorhandenen
  Erinnerungs-Cron. Jede Mail beginnt mit „Salam alaykum {{name}},“.
- Die Lehrkraft entscheidet beim Speichern, ob ein Inhalt überhaupt meldet („Teilnehmer
  informieren“, an), z. B. nicht bei kleinen Korrekturen.
- Ankündigungen der Lehrkraft kommen wie heute die „Nachrichten der Lehrkraft“ immer
  (Projekt-Notizen, E-Mail-Einstellungen). Später ggf. auch als Hinweis im Dashboard.
- Neuer Standardtext in `src/lib/email-defaults.ts`, damit Admins und Lehrkräfte ihn anpassen
  können.
- Ab Aufgaben (Phase 5): Ereignis „Abgabe eingegangen“ im Feed (`NotificationType`), Frist im
  Kalender-Abo (iCal) und in den Erinnerungen.

### 6.5 Rechte, Sicherheit, Datenschutz

- Lehrkräfte bearbeiten nur ihre Kurse, Admins alle (`requireManagedCourse`).
- Alle Aktionen sind Server-Aktionen mit Prüfung auf dem Server, nie nur in der Oberfläche.
- „Ansehen als“ blockiert schon heute alle Änderungen (`src/proxy.ts`); gilt auch für Häkchen.
- Neue Pfade in `src/proxy.ts` und `src/auth.config.ts` eintragen (geschützt bzw. Gast-Links).
- Im Vorschau-Modus (`SITE_PREVIEW_CODE`) gilt die Kursvorschau als öffentliche Seite und ist
  ebenfalls gesperrt.
- Datensparsam: nur erster/letzter Abruf und Häkchen speichern, kein Klick-Protokoll. Kinder sind
  betroffen, deshalb vor Phase 3 kurz mit der Projektleitung abstimmen und die
  Datenschutzerklärung ergänzen (Abrufe, Häkchen, YouTube-Einbettung, später Abgaben).
- Texte aus dem Editor werden bereinigt angezeigt (kein eingeschleustes HTML/Skript).
- Links und Einbettungen nur über `https`.

### 6.6 Weiteres, das mitbedacht werden muss

- **Kurs „Aufsteigen lassen“**: Inhalte bleiben im Kurs. Für den Inhalt des neuen Levels braucht es
  „Inhalte aus anderem Kurs übernehmen“ (Tabelle Zeile 13), siehe Phase 8.
- **Kurs löschen**: Abschnitte, Inhalte und Kursdateien löschen sich mit (Rückfrage mit Anzahl der
  Dateien); die Mediathek-Dateien bleiben.
- **Wechsel der Lehrkraft eines Kurses**: Kursdateien bleiben im Kurs und stehen der neuen Lehrkraft
  zur Verfügung (Entscheidung E4).
- **Kurs kopieren** (Phase 8): Kursdateien werden als neue Einträge übernommen, der Inhalt im
  Speicher wird nicht verdoppelt.
- **Zeitzone**: Freigabe-Zeitpunkte in der Zeitzone der Lehrkraft eingeben, wie bei den Serien;
  Schüler sehen deutsche Zeit (Tabelle Zeile 109).
- **Handy**: Kursseite zuerst fürs Handy gestalten (Tabelle: „Für das Handy optimiert“).
- **Cache**: nach jeder Änderung `revalidatePath` für Lehrer- und Schülerseite.
- **Testdaten**: `prisma/seed.ts` bzw. `seed:vorschau` (#119) und Codespaces (#120) um einen
  Beispielkurs mit Abschnitten und Inhalten erweitern.
- **Andere offene Branches** (`feature/familienpreis`, `feature/foerdermodell`,
  `feature/kalkulation`) ändern ebenfalls `schema.prisma`. Migrationen bekommen eigene
  Zeitstempel; vor jedem Merge mit `main` abgleichen.
- **Begriffe**: In der Oberfläche durchgehend „Hörprobe“ (heute steht im Schülerbereich noch
  „Leseprobe aufnehmen“).
- **Dokumentation**: `docs/projekt-notizen.md` (fachliche Entscheidungen), README und die
  Spalte I der Funktionstabelle nach jeder Phase nachziehen.

## 7. Umzug der bestehenden Funktionen

Jede Funktion durchläuft dieselben fünf Stufen. Erst wenn Stufe 4 für alle Kurse erreicht ist und
die Projektleitung zustimmt, kommt Stufe 5.

1. **Neu bauen**: Baustein im Kursaufbau, alte Stelle unverändert.
2. **Parallel testen**: in einem Testkurs mit Schalter `TEAM`, dann `ON`.
3. **Daten verbinden**: bestehende Daten erscheinen im Baustein (Lesen aus denselben Tabellen
   oder einmaliges Übernahme-Skript, das man wiederholen kann, ohne Doppelte zu erzeugen).
4. **Umleiten**: Kurse mit `ON` zeigen an der alten Stelle einen Hinweis bzw. Link zum Kursinhalt.
5. **Alte Stelle entfernen**: eigener PR, eigenes Okay.

| Bestehende Funktion | Ziel im Kursaufbau | Daten | Phase |
| --- | --- | --- | --- |
| Live-Stunden, Terminserien, Stundenplan, „Klasse beitreten“ | Baustein „Live-Unterricht“ ganz oben im Kurs: nächste Stunde mit Beitreten-Knopf, Liste der Termine. Optional: Stunden einem Abschnitt zuordnen (Wochenformat) | bleibt in `ClassSession`/`SessionSeries`; Anlegen weiter im Reiter „Sitzungen“ | 4 |
| „Was durchgenommen wurde“ (`lessonContent`) | erscheint im Abschnitt der Stunde bzw. im Baustein „Live-Unterricht“ | liest weiter `ClassSession` | 4 |
| Hausaufgabe (`homework`) | wird zur Aufgabe (mit oder ohne Abgabe), der Stunde zugeordnet | Übernahme-Skript in `CourseItem` Typ Aufgabe; alte Spalte bleibt bis Stufe 5 | 5 |
| Material per E-Mail | Datei/Ordner im Kurs; Mail kann weiter verschickt werden und verlinkt auf den Kurs | neue Tabellen, Mediathek unverändert | 2 |
| Hörprobe vor der Stunde (`readingRequest` + `ReadingSample`) | Aktivität „Hörprobe“ (Aufgabe mit Audio-Abgabe): Bitte, Frist, Aufnahme, Kommentar der Lehrkraft | `ReadingSample.itemId` (optional, neu); alte ohne `itemId` bleiben gültig | 5 |
| Hörprobe zur Einladung / Probestunde (`TrialSample`) | Hörprobe im Aufnahme-Bereich (Abschnitt mit `audience = GUESTS`) | `TrialSample.itemId` (optional, neu); Übernahme ins Schülerprofil wie heute | 6 |
| Probestunden (`TrialLesson`, `TrialGuest`) | Baustein „Probestunde“ im Aufnahme-Bereich; Gast sieht über seinen Link Termin, Raum-Link, Hörprobe und die Abschnitte für Gäste | `TrialLesson.itemId` (optional, neu); Anlegen auch weiter unter „Termine“ | 6 |
| Warteliste (`WaitlistEntry`) | Baustein „Warteliste“ im Aufnahme-Bereich und auf der Kursvorschau; Wartende sehen Abschnitte für Gäste; Verwaltung weiter im Reiter „Teilnehmer“ | bleibt in `WaitlistEntry`, dazu ein persönlicher Link wie bei Probestunden | 6 |
| Einladungen (`Invitation`) | Einladung führt auf die Kursvorschau mit Abschnitten für Gäste | bleibt, optional `itemId` | 6 |
| Lernstand, Tadschwid, Anwesenheit | bleibt „Lernverlauf“; später Teil der Bewertungsübersicht | unverändert | 9+ |
| Feedback nach der Stunde | bleibt, wird im Baustein „Live-Unterricht“ verlinkt | unverändert | 4 |
| WhatsApp-Gruppe | bleibt, bis ein Forum/Chat entschieden ist | unverändert | – |

**Aufnahme-Bereich:** Jeder Kurs bekommt (ab Phase 6) einen festen ersten Abschnitt „Vor dem Kurs“
mit `audience = GUESTS`, ähnlich dem Abschnitt „Allgemein“ in Moodle. Dort stehen Probestunde,
Hörprobe zur Aufnahme, Warteliste und Material für Interessenten. So sind die vier geforderten
Funktionen Teil des Kursaufbaus, ohne dass sich der Ablauf für Gäste ohne Konto ändert.

## 8. Phasen

Jede Phase wird erst lokal (Docker) gebaut und getestet, bis das Ergebnis passt. Erst dann wird
gepusht und **ein** PR pro Phase geöffnet (möglichst wenige PRs, um den Admin nicht zu stören),
jeweils hinter dem Schalter und mit Okay der Projektleitung vor dem Merge.

| Phase | Inhalt | Tabelle (Zeilen) |
| --- | --- | --- |
| 0 | Vorbereitung: lokale Docker-Umgebung, Prioritäten in der Tabelle setzen; Entscheidungen E1–E10 erledigt (16.12.2026) | – |
| 1 | Grundgerüst: Schalter, Kursnavigation und Kursseite wie in Moodle (Kursindex, Bearbeitungsmodus, Aktivitätsauswahl), Kursformat Themen oder Wochen (Auswahl durch die Lehrkraft), Abschnitte (auch Unterabschnitte), Textseite, Text- und Medienfeld, Link; verbergen, ab Datum freigeben; **WYSIWYG-Editor (Tiptap, E3) schon hier, weil die Textseite ihn braucht** | 8, 9, 15, 16, 19, 20 |
| 2 | Dateien und Medien: Datei, Ordner, Audio/Video-Player, YouTube mit Zwei-Klick, geschützter Abruf, Kursdateien mit Erkennung doppelter Dateien (E4), Arabisch/RTL im Editor | 17, 18, 23, 72, 73, 75, 77 |
| 3 | Aktivitätsabschluss: Häkchen manuell und „angesehen“, Fortschrittsbalken, Übersicht für Lehrkraft und Eltern | 11, 68 |
| 4 | Baustein Live-Unterricht: Termine, Beitreten, Notizen der Stunden, Feedback-Link, optional Stunden pro Abschnitt (Wochenformat) | 7 |
| 5 | Aufgaben mit Abgabe (Text, Datei, Audio), Fristen, Rückmeldung, einfache Bewertung; Hörprobe und Hausaufgabe ziehen hierher um | 24, 44, 64 |
| 6 | Aufnahme-Bereich: Probestunde, Hörprobe zur Aufnahme, Warteliste, Einladungen, Kursvorschau für Gäste | 52 |
| 7 | Umstellung: Schalter für alle Kurse auf `ON`, alte Stellen entfernen (Stufe 5), Schalter ausbauen | – |
| 8 | Kurs kopieren und Inhalte aus anderem Kurs übernehmen (wichtig für „Aufsteigen lassen“) | 13 |
| 9+ | Tests/Quiz mit Fragensammlung, Kursabschluss und Zertifikate, Forum/Mitteilungen, Buch, Abstimmung, Mehrsprachigkeit … nach den Prioritäten der Tabelle | 21, 25–29, 41, 42, 61, 74 |

Phase 1 im Detail (der erste PR):

1. Migration mit `CourseContentSettings`, `CourseSection`, `CourseItem` (nur Typen PAGE, TEXT, LINK).
2. `src/lib/course-content.ts` (Laden, Sortieren) und `src/lib/course-content-access.ts` (wer sieht was).
3. `src/lib/course-content-actions.ts` (Server-Aktionen: anlegen, bearbeiten, verschieben,
   verbergen, löschen).
4. Kursnavigation wie in Moodle (Abschnitt 5.1) bei `TEAM`/`ON`: Kurs, Einstellungen,
   Teilnehmer, Bewertungen, Berichte, Mehr; Kursseite mit Kursindex und Bearbeitungsmodus;
   Schalter unter „Einstellungen“ (nur Admins). Bewertungen und Berichte zeigen anfangs die
   vorhandenen Daten (Lernstand, Anwesenheit, Feedback).
5. Schülerseite bei `ON`: Kurs und Bewertungen (heutiger Lernverlauf) unter `/dashboard/kurse/[courseId]`.
6. Testdaten im Seed, Abschnitt in `docs/projekt-notizen.md`, Spalte I der Tabelle aktualisieren.

## 9. Testen

- Rollen, die jede Phase durchspielt: Admin, Lehrkraft (eigener und fremder Kurs), Konto-Inhaber mit
  zwei Kindern im selben Kurs, erwachsener Teilnehmer ohne Konto, Probestunden-Gast, Person auf der
  Warteliste, nicht angemeldeter Besucher, Admin in „Ansehen als“.
- Fälle: verborgen, Freigabe in der Zukunft, Abo beendet, Kurs versteckt (Geheimlink), Datei
  gelöscht, Handy-Ansicht, arabischer Text.
- Entschieden (E5): für die Zugriffsregeln (`course-content-access.ts`) und das Löschen von
  Dateien (E4) die ersten automatischen Tests einführen (z. B. mit dem in Node eingebauten Test-Runner, ohne neue Abhängigkeit) und in die CI
  aufnehmen (Entscheidung E5).

## 10. Entscheidungen (alle getroffen am 16.12.2026)

| Nr. | Frage | Entscheidung |
| --- | --- | --- |
| E1 | Wer darf den Schalter umlegen? | **Entschieden:** anfangs nur Admins; ab Phase 3 auch die Lehrkraft für eigene Kurse |
| E2 | Wie kommen Teilnehmer ohne eigenes Konto (Erwachsene `OTHER`, Kinder mit eigener Adresse) an den Kursinhalt? | **Entschieden:** persönlicher Kurs-Link ohne Konto (wie Feedback-Link, signiert, nur lesen, Häkchen/Abgaben für genau diesen Teilnehmer); Kinder ohne eigene Adresse über das Elternkonto |
| E3 | Texteditor: Markdown mit Werkzeugleiste oder WYSIWYG? | **Entschieden: WYSIWYG (z. B. Tiptap)**, so einfach wie möglich für Lehrkräfte |
| E4 | Dateien im Kurs: Verweis auf die Mediathek der Lehrkraft oder eigene Kopie pro Kurs? | **Entschieden: Dateien gehören dem Kurs** (Lehrkraft kann wechseln). Doppelte Dateien werden zentral erkannt und nur einmal gespeichert |
| E5 | Automatische Tests einführen? | **Entschieden:** ja, klein anfangen mit den Zugriffsregeln und dem Löschschutz für Dateien |
| E6 | Format: nur Themen oder auch Wochen? | **Entschieden: Themen- und Wochenformat von Anfang an; die Lehrkraft wählt beim Einrichten selbst.** Kein soziales Format und kein Einzelaktivitätsformat; zur Kommunikation reichen die Ankündigungen. Stunden pro Abschnitt zuordnen weiter mit Phase 4 |
| E7 | Sind „Hörproben“ und „Leseproben“ dasselbe? | **Entschieden:** ja, überall „Hörprobe“ |
| E8 | Kursabschluss (Tabelle Zeile 12) ist nicht angehakt, Zertifikate (Zeile 41) schon. Braucht es den Kursabschluss? | **Entschieden:** ja, Zertifikate setzen ihn voraus; in der Tabelle anhaken |
| E9 | Benachrichtigung bei neuen Inhalten? | **Entschieden: Die Schüler stellen in ihren E-Mail-Einstellungen selbst ein, welche Benachrichtigungen sie bekommen** (je sofort, täglich gesammelt oder keine; Standard täglich) |
| E10 | Wie viele Unterabschnitt-Ebenen? | **Entschieden:** eine (wie Moodle), z. B. „Sure Al-Fatiha“ → „Aussprache“, „Bedeutung“ |

## 11. Arbeitsweise und Weiterarbeit

- Gebaut wird zuerst **lokal im Docker** (README „Lokales Setup“: `docker compose up -d`, `.env`
  aus `.env.example`, `npx prisma migrate dev`, Seed, `npm run dev`). Live-Vorschau unter
  `http://localhost:3000`. Ohne echte Schlüssel: `RESEND_API_KEY` leer lassen (Mails erscheinen
  dann im Terminal), Stripe-Funktionen lokal nicht nutzen.
- Gepusht wird erst, wenn das Ergebnis passt; PRs nur auf ausdrückliches Wort, möglichst wenige.
- Klickbarer Entwurf mit den Entscheidungen: Claude-Artefakt „Plan Kursaufbau“ (Link bei der
  Projektleitung). Die Entscheidungen dort werden gemeinsam gespeichert.
- Erste lesende Testseite: Branch `vorschau/kursaufbau-testseite`, Seite
  `/teacher/kursaufbau/<kurs-id>` (nur Anzeige der vorhandenen Daten im Moodle-Aufbau, ändert nichts).
- **Stand GitHub (16.12.2026):** Beide Branches sind gepusht, ohne Pull Request:
  `docs/plan-kursaufbau` (dieser Plan mit allen Entscheidungen) und `vorschau/kursaufbau-testseite`
  (Testseite). Lokal holen mit `git fetch origin` und `git switch <branch>`. Ein Pull Request wird
  erst auf ausdrückliches Wort der Projektleitung geöffnet.
- Nächster Schritt: Phase 1 (Abschnitt 8) lokal bauen.
