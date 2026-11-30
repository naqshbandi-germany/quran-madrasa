-- Nordzypern hat Sommer- und Winterzeit wie Zypern (OEZ/OESZ), nicht ganzjaehrig UTC+3 wie die
-- Tuerkei. Die Option hiess bisher "Tuerkei und Nordzypern (UTC+3)" und wurde fuer die
-- Lehrkraefte in Nordzypern gesetzt; sie bekommen jetzt die richtige Zeitzone.
UPDATE "User" SET "timeZone" = 'Asia/Famagusta' WHERE "timeZone" = 'Europe/Istanbul';
