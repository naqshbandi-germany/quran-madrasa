// Standardtexte fuer Impressum und Datenschutzerklaerung. Sie werden angezeigt, solange
// im Admin-Bereich kein eigener Text hinterlegt ist. Format: Absaetze durch Leerzeilen
// getrennt, Absaetze mit "## " am Anfang sind Zwischenueberschriften.
//
// Die Texte sind ein Entwurf auf Basis der tatsaechlich eingesetzten Dienste und
// ersetzen keine Rechtsberatung. Angaben in [eckigen Klammern] muessen ergaenzt werden.

export const DEFAULT_IMPRESSUM = [
  "## Angaben gemäß § 5 DDG",
  "Sufipfad der Liebe e. V.\nRasenmühle 1\n34466 Wolfhagen",
  "## Kontakt",
  "E-Mail: admin@islamunterfreunden.de\nTelefon: 0178 1667861",
  "## Vertretungsberechtigt",
  "Ahmadullah Khalid (Vorstand)",
  "## Registereintrag",
  "Eingetragen im Vereinsregister.\nRegistergericht: Amtsgericht Kassel\nRegisternummer: VR 5255",
  "## Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV",
  "Ahmadullah Khalid\nRasenmühle 1\n34466 Wolfhagen",
].join("\n\n");

const VIDEO_JITSI = [
  "## 8. Online-Unterricht (Jitsi Meet)",
  "Für den Unterricht nutzen wir Jitsi Meet über meet.jit.si (8x8, Inc., USA). Beim Beitritt zu einer Sitzung werden unter anderem IP-Adresse, Geräteinformationen, dein angezeigter Name sowie Audio und Video verarbeitet, soweit du Kamera und Mikrofon freigibst. Die Verbindung zu Jitsi entsteht erst, wenn du einer Sitzung beitrittst. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO. Eine Aufzeichnung des Unterrichts findet derzeit nicht statt; sollte sich das ändern, informieren wir vorab.",
];

const VIDEO_ZOOM = [
  "## 8. Online-Unterricht (Zoom)",
  "Für den Unterricht nutzen wir Zoom (Zoom Video Communications, Inc., 55 Almaden Boulevard, San Jose, CA 95113, USA). Beim Beitritt zu einer Sitzung werden unter anderem IP-Adresse, Geräteinformationen, dein angezeigter Name sowie Audio und Video verarbeitet, soweit du Kamera und Mikrofon freigibst. Zoom kann Daten auch in den USA verarbeiten; die Übermittlung erfolgt auf Grundlage des EU-US Data Privacy Framework bzw. von Standardvertragsklauseln. Mit Zoom besteht ein Vertrag zur Auftragsverarbeitung. Die Verbindung zu Zoom entsteht erst, wenn du einer Sitzung beitrittst. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO. Eine Aufzeichnung des Unterrichts findet derzeit nicht statt; sollte sich das ändern, informieren wir vorab.",
];

// Der Abschnitt zum Online-Unterricht nennt je nach CLASSROOM_PROVIDER Zoom oder Jitsi.
export function defaultPrivacyPolicy(zoom: boolean, google = false) {
  return [
  "## 1. Verantwortlicher",
  "Verantwortlich für die Datenverarbeitung auf dieser Website ist der Sufipfad der Liebe e. V., Rasenmühle 1, 34466 Wolfhagen, vertreten durch Ahmadullah Khalid (siehe Impressum). Kontakt für Datenschutzfragen: admin@islamunterfreunden.de.",

  "## 2. Überblick",
  "Wir verarbeiten personenbezogene Daten nur, soweit das für den Betrieb der Website und unser Unterrichtsangebot erforderlich ist. Wir setzen keine Analyse- und Werbe-Tracker ein.",

  "## 3. Hosting und Server-Logfiles",
  "Die Website wird bei Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, USA, betrieben. Beim Aufruf der Seiten werden technisch notwendige Daten (IP-Adresse, Datum und Uhrzeit, aufgerufene Seite, Browsertyp) in Server-Logfiles verarbeitet. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (sicherer und stabiler Betrieb). Eine Übermittlung in die USA erfolgt auf Grundlage des EU-US Data Privacy Framework bzw. von Standardvertragsklauseln.",

  "## 4. Datenbank",
  "Konten, Kurse, Anmeldungen und Termine speichern wir in einer Datenbank (Prisma Postgres, Rechenzentrum in Frankfurt am Main).",

  "## 5. Benutzerkonto und Anmeldung",
  "Bei der Registrierung verarbeiten wir deinen Namen, deine E-Mail-Adresse und dein Passwort (nur in verschlüsselter Form als Hash). Zweck ist die Bereitstellung des geschützten Bereichs und des Zugangs zu deinen Kursen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO. Die Daten werden bis zur Löschung des Kontos gespeichert.\n\nFür die Anmeldung setzen wir ein technisch notwendiges Cookie (Sitzungs-Cookie) ein. Es dient ausschließlich dazu, dich eingeloggt zu halten; dafür ist nach § 25 Abs. 2 Nr. 2 TDDDG keine Einwilligung erforderlich. Weitere Cookies, insbesondere zu Analyse- oder Werbezwecken, setzen wir nicht.",

  "Wenn du dein Passwort vergisst, senden wir dir auf Anfrage einen zeitlich begrenzten Link zum Zurücksetzen an deine E-Mail-Adresse (Versand über Resend, siehe Abschnitt 7). Bei der Registrierung speichern wir außerdem, dass du die Datenschutzerklärung zur Kenntnis genommen und bestätigt hast, dass du volljährig bist, jeweils mit Zeitpunkt (Nachweis nach Art. 7 Abs. 1 DSGVO).",

  ...(google
    ? [
        "Anmeldung mit Google: Du kannst dich alternativ mit deinem Google-Konto anmelden (Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irland). Dabei wirst du zu Google weitergeleitet; wir erhalten nur deinen Namen und deine E-Mail-Adresse. Google verarbeitet beim Anmelden eigene Daten nach seiner Datenschutzerklärung, unter anderem deine IP-Adresse. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO; die Nutzung ist freiwillig, du kannst stattdessen ein Konto mit E-Mail und Passwort anlegen.",
      ]
    : []),

  "## 6. Kursanmeldung und Zahlung",
  "Kurse werden als Abonnement über Stripe abgewickelt (Stripe Payments Europe, Ltd., 1 Grand Canal Street Lower, Grand Canal Dock, Dublin, Irland, ggf. Stripe, Inc., USA). Deine Zahlungsdaten gibst du direkt bei Stripe ein; wir erhalten keine Kartendaten, sondern nur Angaben wie den Abo-Status. Rechtsgrundlage sind Art. 6 Abs. 1 lit. b DSGVO (Vertrag) und lit. c DSGVO (steuer- und handelsrechtliche Aufbewahrungspflichten).",

  "## 6a. Teilnehmer, Kinder und WhatsApp",
  "Mit einem Konto kannst du dich selbst, deine Kinder oder andere erwachsene Personen zu Kursen anmelden. Dafür speichern wir pro Teilnehmer den Namen, bei Kindern das Geburtsjahr (zur Alterskontrolle), optional eine E-Mail-Adresse für Zugangslinks sowie den Zeitpunkt deiner Bestätigung, dass du für das Kind sorgeberechtigt bzw. die andere Person mit der Anmeldung einverstanden ist. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Vertrag mit dem Konto-Inhaber) und bei Angaben zu anderen Personen deren bzw. die Einwilligung der Sorgeberechtigten (Art. 6 Abs. 1 lit. a, Art. 8 DSGVO).\n\nOptional kannst du eine WhatsApp-Nummer angeben (bei Kindern die der Eltern). Mit deiner ausdrücklichen Einwilligung geben wir sie an die Lehrkraft des Kurses weiter, die dich in die WhatsApp-Gruppe des Kurses aufnimmt. WhatsApp wird von WhatsApp Ireland Limited (Meta) betrieben und verarbeitet dabei eigene Daten nach seinen Datenschutzhinweisen. Die Einwilligung kannst du jederzeit widerrufen, dann entfernen wir die Nummer und dich aus der Gruppe. Die Teilnahme am Kurs ist auch ohne WhatsApp möglich.",

  "## 6b. Leseproben (Audioaufnahmen)",
  "Freiwillig kannst du für einen Kurs kurze Audioaufnahmen hochladen, in denen du oder dein Kind einen Abschnitt vorliest (Leseproben, höchstens 5 Minuten). Die Lehrkraft hört sie sich zur Vorbereitung des Unterrichts an und kann dir eine Rückmeldung geben. Gespeichert werden die Aufnahme, der Zeitpunkt, der Teilnehmer, ein optionaler Hinweis und die Rückmeldung der Lehrkraft. Abrufen können die Aufnahme nur du, die Lehrkraft des Kurses und die Administratoren; andere Kursteilnehmer haben keinen Zugriff. Die Dateien liegen bei unserem Hosting-Anbieter (siehe Abschnitt 3 und 4). Rechtsgrundlage ist deine Einwilligung bzw. die der Sorgeberechtigten (Art. 6 Abs. 1 lit. a, Art. 8 DSGVO), die du durch das Hochladen erteilst. Du kannst jede Aufnahme jederzeit selbst löschen; spätestens nach 6 Monaten löschen wir sie automatisch.",

  "## 6c. Probestunden und Hörproben ohne Konto",
  "Zu einer kostenlosen Probestunde laden dich Lehrkräfte oder Administratoren mit Name und E-Mail-Adresse ein; ein Konto ist nicht nötig. Wir speichern Name, E-Mail-Adresse und Termin, um dir die Einladung, Erinnerungen und gegebenenfalls eine Absage zu schicken. Dasselbe gilt für Einladungen zu einem Kurs, bei denen die Lehrkraft vorab um eine Hörprobe bittet. Bittet die Lehrkraft um eine Hörprobe, kannst du über deinen persönlichen Link freiwillig eine kurze Aufnahme hochladen (höchstens 5 Minuten). Gespeichert werden die Aufnahme, der Zeitpunkt, ein optionaler Hinweis und deine Bestätigung. Abrufen können sie nur du (über deinen Link), die Lehrkraft des Kurses und die Administratoren. Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO), die du beim Hochladen erteilst. Du kannst die Aufnahme über deinen Link jederzeit löschen; spätestens nach 6 Monaten löschen wir sie automatisch. Meldest du dich später mit derselben E-Mail-Adresse zum Kurs an, ordnen wir die Hörprobe deinem Teilnehmer zu; dann gilt Abschnitt 6b.",

  "## 6d. Feedback zu Unterrichtsstunden",
  "Nach einer Unterrichtsstunde bitten wir die Teilnehmer höchstens einmal pro Woche per E-Mail um Feedback (bei Kindern den Konto-Inhaber). Die Mail enthält einen persönlichen Link, über den du ohne Konto eine Woche lang antworten kannst. Teilnehmer, die bei der Stunde als abwesend eingetragen sind, bekommen keine Bitte. Rechtsgrundlage für die Bitte ist unser berechtigtes Interesse, die Qualität des Unterrichts zu verbessern (Art. 6 Abs. 1 lit. f DSGVO). Wenn du keine solchen Bitten mehr bekommen möchtest, genügt eine kurze Nachricht an uns.\n\nDas Feedback ist freiwillig. Gespeichert werden deine Antworten (Sterne-Bewertungen, ausgewählte Antworten, freie Texte), die Stunde, der Teilnehmer und die Zeitpunkte. Jede Antwort wird sofort gespeichert, auch wenn du das Formular nicht zu Ende ausfüllst. Die Lehrkraft des Kurses sieht die Antworten ohne Namen; die Administratoren sehen sie mit Namen, etwa um bei technischen Problemen helfen zu können. Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO), die du durch das Absenden der Antworten erteilst. Die Antworten speichern wir, solange der Teilnehmer bei uns angelegt ist; auf Wunsch löschen wir sie früher.\n\nFreiwillig kannst du zu einzelnen Fragen auch eine kurze Sprachnachricht aufnehmen (höchstens 5 Minuten, höchstens drei pro Stunde). Abrufen können sie nur du (über deinen Link), die Lehrkraft des Kurses und die Administratoren. An der Stimme kann die Lehrkraft dich erkennen. Vor dem Hochladen bestätigst du ausdrücklich deine Einwilligung bzw. die der Sorgeberechtigten (Art. 6 Abs. 1 lit. a, Art. 8 DSGVO). Solange dein Link gilt, kannst du die Sprachnachricht selbst löschen, danach auf Anfrage; spätestens nach 6 Monaten löschen wir sie automatisch. Die Dateien liegen bei unserem Hosting-Anbieter (siehe Abschnitt 3 und 4).",

  "## 6e. Fördermitgliedschaft, Sadaqa-Plätze und Fördertopf",
  "Für eine Fördermitgliedschaft brauchst du kein Konto. Wir speichern deinen Namen (für die Anrede), deine E-Mail-Adresse, den monatlichen Betrag und den Status; die Zahlung läuft wie bei den Kursen über Stripe. Nach dem Abschluss bekommst du per E-Mail einen persönlichen Link, über den du die Förderung verwalten und beenden kannst. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO; die Angaben speichern wir, solange es steuer- und handelsrechtliche Aufbewahrungspflichten verlangen (lit. c).\n\nWer bei der Kursanmeldung einen Sadaqa-Platz verschenkt, bleibt anonym: Wir zeigen niemandem, von wem ein Platz kommt; in der Verwaltung erscheint nur die Anzahl. Vergeben Lehrkräfte oder Administratoren einen kostenlosen oder vergünstigten Platz aus dem Fördertopf, speichern wir den Kurs, den Teilnehmer, den Eigenanteil, wer den Platz vergeben hat, und eine kurze interne Notiz zur Absprache. Diese Angaben sehen nur die Lehrkraft des Kurses und die Administratoren, nicht die anderen Teilnehmer (Art. 6 Abs. 1 lit. b DSGVO).",

  "## 7. E-Mail-Versand",
  "Für den Versand von E-Mails nutzen wir Resend (Resend, Inc., USA). Wir senden dir Erinnerungen vor Kursterminen sowie Mitteilungen und Kursmaterial deiner Lehrer zu Kursen, in die du eingeschrieben bist. Verarbeitet werden dein Name, deine E-Mail-Adresse und der Kurs. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO. Werbliche E-Mails versenden wir nur mit deiner Einwilligung.",

  ...(zoom ? VIDEO_ZOOM : VIDEO_JITSI),

  "## 9. Terminbuchung (Calendly)",
  "Kostenlose Beratungsgespräche kannst du über Calendly buchen (Calendly LLC, USA). Der Link führt auf eine Seite von Calendly; erst dort werden Daten (z. B. Name, E-Mail-Adresse, gewählter Termin) an Calendly übermittelt. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (vorvertragliche Maßnahmen). Weitere Informationen findest du in den Datenschutzhinweisen von Calendly.",

  "## 10. Schriftarten und Bilder",
  "Schriftarten und Bilder, auch die abgebildeten Miniaturen, werden von unserem eigenen Server ausgeliefert. Es werden dabei keine Verbindungen zu Google Fonts oder anderen Drittanbietern aufgebaut.",

  "## 11. Speicherdauer",
  "Wir löschen personenbezogene Daten, sobald der Zweck entfällt, spätestens mit der Löschung deines Kontos, soweit keine gesetzlichen Aufbewahrungspflichten entgegenstehen.",

  "## 12. Kinder und Jugendliche",
  "Unsere Kurse richten sich teilweise an Kinder und Jugendliche. Konten können nur Erwachsene (ab 18 Jahren) anlegen. Kinder und Jugendliche unter 18 Jahren werden von ihren Sorgeberechtigten als Teilnehmer angemeldet; dabei bestätigen die Sorgeberechtigten ihre Berechtigung.",

  "## 13. Deine Rechte",
  "Du hast das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18), Datenübertragbarkeit (Art. 20) und Widerspruch (Art. 21). Erteilte Einwilligungen kannst du jederzeit widerrufen. Wende dich dazu an admin@islamunterfreunden.de. Außerdem hast du das Recht, dich bei einer Datenschutz-Aufsichtsbehörde zu beschweren. Zuständig ist der Hessische Beauftragte für Datenschutz und Informationsfreiheit, Gustav-Stresemann-Ring 1, 65189 Wiesbaden (datenschutz.hessen.de).",

  "## 14. Stand",
  "Dezember 2026. Wir passen diese Erklärung an, wenn sich unser Angebot oder die Rechtslage ändert.",
  ].join("\n\n");
}
