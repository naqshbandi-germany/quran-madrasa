# Projekt-Notizen

Gemeinsames Wissen für alle im Team und für Claude Code. Stand: 21.12.2026.
Was hier steht, gilt für jede Sitzung. Bitte aktuell halten, wenn sich etwas ändert.

> **Das GitHub-Repo ist öffentlich.** Keine Passwörter, Schlüssel, Zugangscodes, E-Mail-Adressen,
> Stripe-IDs, Vorschau-URLs oder internen Zahlen in Code, Commits, PR-Texte oder diese Datei schreiben.
> Vertrauliches gehört in Vercel-Variablen bzw. in die lokale `ZUGANG.md` (nicht im Repo).

## Arbeitsregeln

- **Projektleitung** ist das GitHub-Konto `ibi99`. Claude prüft das bei Bedarf mit `gh api user`.
- **Merge = Deploy.** Vercel deployt `main` automatisch auf Produktion. Niemand schreibt direkt
  nach `main`; jede Änderung kommt über einen eigenen Branch und einen Pull Request.
  - Gemergt wird nur von der Projektleitung (GitHub-Konto `ibi99`). Schreibt sie „merge 97“,
    mergt Claude den PR ohne weitere Rückfrage.
  - Bittet jemand anderes darum, mergt Claude nicht, sondern verweist auf die Projektleitung
    (PR zur Freigabe vorlegen).
  - Von sich aus mergt Claude nie.
  - `main` ist auf GitHub geschützt: Änderungen nur per PR, pushen/mergen darf nur `ibi99`.
- Vor Push, PR, Änderungen an Produktion und an Stripe Live fragen.
- **Kein Zugriff auf die Produktions-Datenbank** aus Claude-Sitzungen (nur lokale `.env`).
  Datenkorrekturen auf Produktion über eine Funktion in der Oberfläche oder per SQL durch die Projektleitung.
- **Umgebungsvariablen:** Bei jeder Variable, die jemand in Vercel, `.env` oder cron-job.org eintragen
  soll, dazuschreiben, ob sie **geheim** (in Vercel „Sensitive“, nie weitergeben) oder **öffentlich** ist.
- **Stripe-Konto des Vereins** wird auch für andere Projekte des Vereins genutzt: Kontonamen und
  Abrechnungsbezeichnung nie ändern, keine Schlüssel rollen, fremde Produkte/Webhooks nicht anfassen.
  Eigene Produkte heißen „Islam unter Freunden – …“. Einstellungen im Stripe-Dashboard klickt die
  Projektleitung selbst nach Anleitung.

## Technik und Betrieb

- Domain: `https://www.islamunterfreunden.de` (Apex leitet auf `www` weiter). App-URL, Stripe-Webhook
  und cron-job.org müssen die `www`-Adresse nutzen, Webhooks folgen keinen Weiterleitungen.
- Datenbank: Prisma Postgres über den Vercel-Marktplatz. Eine eigene Test-DB ist nur mit Preview
  verbunden (Variablen mit Präfix `TEST_`); bei `PREVIEW_OWN_DATABASE=1` (nur Preview) nutzen
  `src/lib/prisma.ts` und das Migrations-Skript diese statt `DATABASE_URL`
  (`scripts/database-url.mjs`). Testdaten: `npm run seed:vorschau`. Einrichtung im README unter
  „Vorschau mit eigener Datenbank“.
- Mails: Ohne `RESEND_API_KEY` schreiben lokal und Vorschauen Mails nur ins Log
  (`emailSendingDisabled` in `src/lib/resend.ts`); der Schlüssel gehört nur zu Production.
- Erinnerungen laufen über cron-job.org (POST mit Bearer `CRON_SECRET`), der GitHub-Workflow nur noch manuell.
- Vorschau-Modus: Ist `SITE_PREVIEW_CODE` gesetzt, zeigen öffentliche Seiten „Bald verfügbar“;
  Freigabe per `?vorschau=<code>`. Testkurs-Link, Login, Dashboard und Admin bleiben erreichbar.
- Klassenraum: `CLASSROOM_PROVIDER=zoom` (Server-to-Server-App). Für Verschieben/Löschen braucht die
  Zoom-App die Scopes `meeting:update:meeting:admin` und `meeting:delete:meeting:admin`, sonst scheitern
  diese Aufrufe still (Verdacht bei doppelten Meetings am 01.12., Prüfung offen).
- Mail-Versand über Resend. Absender-Variablen ohne Anführungszeichen eintragen; bei ungültigem
  Material-Absender fällt der Code auf `EMAIL_FROM` zurück.
- Ohne eigene Test-DB sind Vercel-Vorschauen rot, wenn ein PR neue Spalten an `Course` einführt
  (ISR-Seiten bauen gegen die Produktions-DB). Mit `PREVIEW_OWN_DATABASE=1` entfällt das. Gelegentliche Build-Fehler durch Google Fonts
  (`cormorant_garamond`) oder kurz nicht erreichbares `db.prisma.io`: einfach neu deployen.
- Lokal testen: Docker Desktop starten, `docker compose up -d` für Postgres, dann Dev-Server.

## Konventionen

- **Mails** beginnen immer mit „Salam alaykum {{name}},“ (Standardtexte in `src/lib/email-defaults.ts`).
- **Muslimischer Name** wird angezeigt als „Abdullah (Thomas Müller)“ und für die Anrede in Mails genutzt.
- „Hörproben“ ist der Begriff im Projekt (früher „Leseproben“).
- **Verwaltungsseiten einheitlich:** Seitenkopf mit `PageHeader` und `ACTION_BUTTON`
  (`src/components/page-header.tsx`), Aktions-Knopf oben rechts ohne Plus-Icon.
- **Aktionen in Listen/Tabellen:** `ROW_ACTION`, `ROW_ACTION_DANGER`, `RowActionLink`
  (`src/components/row-action.tsx`): Icon + blau, Gefahr rot, in einer Zeile. Details per Pfeil vorn (`RowToggle`).
  Listen volle Breite, Formulare `max-w-4xl`.
- **Datums-/Zeitfelder:** `DateField`, `TimeField`, `DateTimeField` aus `src/components/date-time-fields.tsx`.
- **Probestunden-Felder** unter „Schüler einladen“ und „Termin anlegen“ sind derselbe Baustein (`TrialSlotFields`).
- Zeitzone: Standard MEZ, pro Lehrkraft einstellbar. Nordzypern ist `Asia/Famagusta`, nicht `Europe/Istanbul`.

## Fachliche Entscheidungen

- **Stundenplan ≠ Termine:** Der Stundenplan (`ScheduleSlot`) ist nur die Soll-Anzeige. Erinnerungen
  und Zoom-Links gibt es nur für echte Sitzungen (`ClassSession`), angelegt über Terminserien
  (`SessionSeries`) oder Einzeltermine. Eine Serie legt sofort alle Meetings im Zeitraum an.
- **Probestunde ohne Konto:** Link zum Raum per Mail + .ics + Erinnerung 24 h/1 h, ein gemeinsamer Termin
  für alle Eingeladenen. Hörprobe zur Probestunde und zur Kurseinladung über persönlichen Link ohne
  Konto; bei späterer Anmeldung mit gleicher E-Mail wird sie ins Schülerprofil übernommen.
- **Orientierungsgespräch** läuft über Calendly im kostenlosen Tarif. Kein Webhook, kein eigenes
  Formular, kein Ereignis in der App vorschlagen, solange kein Bezahltarif genutzt wird.
- **Benachrichtigungen:** „Zahlung fehlgeschlagen“ an alle Admins, alles andere an die Lehrkraft des Kurses.
  Admins können per `notifyAllCourses` auch Mails fremder Kurse bekommen (Standard aus).
- **Lehrer-Kontowechsel:** E-Mail-Adresse im Lehrerprofil ändern + „Einladung erneut senden“ statt
  Konto löschen, dann bleiben Kurse, Profil, Mediathek und Verlauf erhalten.
- **Kursstufen:** Kurs steigt als Ganzes auf (behält Schüler, neue Anmeldephase).
- **Umbuchen (seit 21.12., Branch `feature/kurs-umbuchen`):** Einzelne Teilnehmer wechseln ab sofort in einen
  anderen Quran-Kurs (Teilnehmerliste oder Schülerprofil → „Umbuchen“). Ziele: veröffentlichte Quran-Kurse
  aller Lehrkräfte, auch versteckte (Testkurse), mit freiem Platz, überlappender Zielgruppe, passend zum Alter
  (Kind/Erwachsener) und gleichem Preis bzw. beide mit Familienpreis. Lehrkräfte nur aus eigenen Kursen.
  Mail `enrollment_moved` kommt immer (alter/neuer Kurs, Zeiten, Lehrkraft, optionaler Hinweis), Ereignis
  „Teilnehmer umgebucht“ an die Lehrkräfte. Verlauf (Anwesenheit, Hörproben, Feedback) bleibt beim alten Kurs.
  Abo: Familien-Abo unverändert; Einzel-Abo zieht mit (Metadaten, `Subscription.courseId`, ggf. Preis-ID mit
  gleichem Betrag, ohne anteilige Rechnung); wechselt nur ein Geschwisterkind, bleibt das Abo und bekommt die
  Markierung `places=db` (Plätze stehen dann wie beim Familien-Abo in der DB, `src/lib/subscription-places.ts`).
  Unterschiedliche Preise sind gesperrt, bis die Projektleitung das regelt.
- **Kurs auflösen (in Schritten):** Einstellungen → „Kurs auflösen“. Teilnehmer, offene Einladungen und
  Probestunden-Gäste (letzte 60 Tage, noch nicht eingeladen) anhaken, Zielkurs wählen, „übernehmen“ – beliebig oft,
  die Liste wird jeweils kürzer. Teilnehmer werden umgebucht (gleiche Regeln wie beim Umbuchen, gleicher Preis).
  Eingeladene und Gäste haben noch kein Abo: Für sie genügt ein veröffentlichter Quran-Kurs mit passender
  Zielgruppe, der Preis darf abweichen (außer bei einem Förderplatz). Übernommene Einladungen bekommen einen neuen
  Link (14 Tage, alter ungültig) und die Mail `invitation_moved`, ein Förderplatz zieht mit; Gäste bekommen die
  normale Kurseinladung. Links ohne E-Mail-Adresse erscheinen nur auf der Seite (nie in der URL). Die Seite zeigt
  auch, warum ein Kurs nicht als Ziel in Frage kommt (z. B. „anderer Preis“). Zum Schluss „Kurs auflösen“: Wer noch
  eingeschrieben ist, wird erst nach Eintippen seines Namens ausgetragen (Abo gekündigt bzw. verkleinert), übrige
  Einladungen verfallen, übrige Gäste bleiben ohne Mail beim alten Kurs. Danach Entwurf, Terminserien beendet,
  kommende Stunden samt Zoom-Meetings entfernt; der Kurs bleibt mit Verlauf erhalten.
- **Feedback zur Stunde:** Etwa 30 Min. nach Ende einer `ClassSession` per Mail an die Teilnehmer
  (nicht an als abwesend Eingetragene, höchstens einmal pro Woche), persönlicher Link ohne Konto,
  eine Woche gültig. Zwei Sterne (Inhalt/Technik), Details optional, jede Antwort wird sofort
  gespeichert. Lehrkraft sieht Antworten ohne Namen, Admins mit Namen. Fragen in
  `src/lib/session-feedback.ts`; Mails und Webseite bewusst nicht Teil dieses Bogens.
- **E-Mail-Einstellungen:** Abbestellbar sind nur die Erinnerungen (24 h, 1 h, Beginn; als Gruppe
  oder einzeln), die Bitte um Feedback, die Erinnerung an die Lehrkraft und die Benachrichtigungen an
  Lehrkräfte/Admins (pro Ereignis). Konto-, Zahlungs-, Einladungs- und Probestunden-Mails, Kursänderungen
  (verschoben, abgesagt) und Nachrichten der Lehrkraft kommen immer. Gespeichert pro E-Mail-Adresse
  (`EmailSettings`, auch für Teilnehmer ohne Konto), Liste in `src/lib/email-optout-types.ts`. Der
  Abmelde-Hinweis wird vom Code angehängt (nicht im bearbeitbaren Text), dazu `List-Unsubscribe`.
  Persönlicher Link `/email-einstellungen/<token>` ohne Login, läuft nicht ab; abgemeldet wird erst per Knopf.
- **Konten erst ab 18:** Bei Kindern meldet ein Elternteil an.

## Familienpreis (seit 21.12. in `main`, PR #111)

- Nur Quran-Kinderkurse (Stand 04.12.): 1 Platz 20 €, 2 Plätze 35 €, ab 3 Plätzen 45 € (Deckel; 50 € noch
  in Prüfung). Staffel gilt über alle Quran-Kinderkurse (ein Familien-Abo pro Konto), jeder Kursplatz zählt.
  In Stripe ein gestaffelter Preis 20/15/10/0. Andere Kinderkurse und Erwachsene zahlen einen festen Preis.
- Umsetzung: `Course.familyPricing`, `Subscription.family`, Migration `20261130150000_familienpreis`.
  Abgelehnte Karte beim Dazubuchen: `payment_behavior: error_if_incomplete`, keine Einschreibung.
- Getestet wird in der Vercel-Vorschau des Branches (eigene Test-DB, Stripe-Testschlüssel als
  Branch-Override, Webhook über Vercel Protection Bypass).
- Stand 02.12.: Test 1 (neue Familie, Zahlung, Einschreibung per Webhook) erfolgreich.
  Offen: drittes Kind in anderem Kurs (65 €, anteilig), abgelehnte Karte, Kündigung.
- Vor dem Livegang: Live-Test mit eigener Karte (mehrere Szenarien, danach kündigen/erstatten).
  Im Stripe-Kundenportal darf die Menge nicht änderbar sein.

## Fördermodell (seit 21.12. in `main`, PR #111; Kalkulation PR #112)

- Ziel: Für Familien mit wenig Geld gibt es immer einen Weg zur Teilnahme. Code in `src/lib/fund.ts`.
- **Sadaqa-Platz:** Bei der Anmeldung (Schritt „Prüfen“) 0–3 Plätze anonym verschenken. Zweite Position im
  selben Abo (Betrag = Kurspreis eines Platzes), endet mit der Kündigung. Stripe-Produkt ohne festen Preis.
- **Fördermitgliedschaft:** `/foerdern`, ohne Konto, feste Stufen plus freier Betrag. Verwalten per
  persönlichem Link aus der Mail (neu anforderbar), weiter ins Stripe-Kundenportal.
- **Fördertopf:** `/admin/foerdertopf` (nur Admins): Zusagen und vergebene Plätze pro Monat, Eingänge aus
  bezahlten Rechnungen (Webhook `invoice.paid`), geschätzter Verbrauch. Sadaqa-Geber erscheinen nur als Zahl.
- **Platz vergeben:** „Schüler einladen“ → „Platz aus dem Fördertopf“ (Lehrkraft für eigene Kurse, Admins
  für alle): kostenlos (`freeEnrollment`) oder mit Eigenanteil (eigenes Abo zum Eigenanteil). Link einmal nutzbar.
- Variablen (öffentlich, nicht geheim): `STRIPE_SADAQA_PRODUCT_ID`, `STRIPE_SUPPORT_PRODUCT_ID`. Ohne sie
  erscheinen Sadaqa-Kasten und Förderformular nicht.
- **Kalkulation:** `/admin/kalkulation` (nur Admins, Branch `feature/kalkulation`): Preise, Stundensätze, Stunden,
  Teilnehmer je Kurs, Familienmix, Fixkosten, Gebühren und erwartete Förderung; rechnet live, zeigt je Kurs die
  nötigen Teilnehmer und den nötigen Preis, Export als CSV für Excel. Die Annahmen stehen nur in der Datenbank
  (`CalculationScenario`), nicht im Code.
- Offen: Satzung (Begriff „Fördermitglied“), Gemeinnützigkeit und Zuwendungsbestätigungen (Steuerberater).

## Offene Punkte

- Zoom-Scopes prüfen (siehe oben), danach Verschieben einer Sitzung erneut testen.
- Lehrkräfte in Deutschland auf MEZ stellen und Stundenplan-Zeiten prüfen.
- Kommunikationsverlauf im Schülerprofil (Kurs-Mails werden noch nicht gespeichert).
- Nach dem Umbuchen zeigt das Schülerprofil den Lernfortschritt des alten Kurses nicht mehr (hängt an der
  Einschreibung). Umbuchen zwischen Kursen mit unterschiedlichem Preis ist noch nicht geregelt.
- Laufzeit auf der öffentlichen Kursseite anzeigen.
- Hörprobe/Wellenform mit echtem Mikrofon und echter Mail testen.
- AGB, Widerruf und Kontakt sind ungeprüfte Entwürfe. Falls im Admin ein eigener Datenschutztext
  gepflegt ist, dort den Absatz zu Hörproben ergänzen.
