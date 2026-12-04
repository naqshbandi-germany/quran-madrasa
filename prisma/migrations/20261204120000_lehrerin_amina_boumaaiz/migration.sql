-- Reine Daten-Migration (keine Schema-Aenderung): neue Lehrerin Hajja Amina Boumaaiz mit
-- ihren zwei Kursen und den Wochenzeiten (deutsche Zeit). Mehrfaches Ausfuehren schadet nicht.

-- Lehrerkonto ohne echte E-Mail-Adresse und ohne nutzbares Passwort (Anmeldung unmoeglich).
-- Zum Aktivieren im Admin unter "Lehrer" die echte E-Mail-Adresse eintragen und
-- "Einladung erneut senden" klicken; Kurse und Profil bleiben dabei erhalten.
INSERT INTO "User" ("id", "name", "email", "passwordHash", "role", "createdAt")
VALUES (
    'c' || substr(md5(random()::text || clock_timestamp()::text || 'amina'), 1, 24),
    'Hajja Amina Boumaaiz',
    'amina.boumaaiz@lehrkraft.invalid',
    '!kein-passwort',
    'TEACHER',
    now()
)
ON CONFLICT ("email") DO NOTHING;

-- Kurse ohne Stripe-Preis: die Kursseite zeigt dann "Anmeldung auf Anfrage". Beschreibungen
-- sind Platzhalter und koennen in der Kursverwaltung angepasst werden.
INSERT INTO "Course" (
    "id", "slug", "title", "description", "category", "level", "ageGroups",
    "priceCents", "currency", "stripePriceId", "isPublished", "teacherId"
)
SELECT
    'c' || substr(md5(random()::text || clock_timestamp()::text || v.slug), 1, 24),
    v.slug,
    v.title,
    v.description,
    v.category,
    NULL,
    ARRAY['TEENS', 'ADULTS']::"AgeGroup"[],
    0,
    'eur',
    NULL,
    true,
    u."id"
FROM (VALUES
    (
        'seerah-jugendliche-erwachsene',
        'Seerah für Jugendliche & Erwachsene',
        'Das Leben des Propheten ﷺ von der Geburt bis zu seinem Ableben – lebendig erzählt, mit Lehren für unseren Alltag. Für Jugendliche und Erwachsene.',
        'Sirah & Shamail'
    ),
    (
        'quran-kurs-frauen',
        'Qurankurs für Frauen – Jugendliche & Erwachsene',
        'Quranlesen und Rezitation mit Tajwid in einer Gruppe nur für Frauen und Mädchen – Schritt für Schritt, in eurem Tempo. Für Jugendliche und Erwachsene.',
        'Quran-Rezitation'
    )
) AS v(slug, title, description, category)
JOIN "User" u ON u."email" = 'amina.boumaaiz@lehrkraft.invalid'
ON CONFLICT ("slug") DO NOTHING;

-- Wochenzeiten (Stundenplan). Ersetzt nur die Zeiten dieser beiden Kurse, und nur solange
-- dafuer noch keine Terminserie angelegt wurde.
DELETE FROM "ScheduleSlot"
WHERE "seriesId" IS NULL
  AND "courseId" IN (
    SELECT "id" FROM "Course" WHERE "slug" IN ('seerah-jugendliche-erwachsene', 'quran-kurs-frauen')
  );

INSERT INTO "ScheduleSlot" ("id", "courseId", "weekday", "startTime", "endTime", "note")
SELECT
    'c' || substr(md5(random()::text || clock_timestamp()::text || v.slug || v.weekday), 1, 24),
    c."id",
    v.weekday::"Weekday",
    v.start_time,
    v.end_time,
    NULL
FROM (VALUES
    ('seerah-jugendliche-erwachsene', 'MONDAY', '18:00', '19:00'),
    ('quran-kurs-frauen', 'THURSDAY', '17:00', '18:00'),
    ('quran-kurs-frauen', 'FRIDAY', '11:00', '12:00')
) AS v(slug, weekday, start_time, end_time)
JOIN "Course" c ON c."slug" = v.slug
WHERE NOT EXISTS (SELECT 1 FROM "SessionSeries" s WHERE s."courseId" = c."id");
