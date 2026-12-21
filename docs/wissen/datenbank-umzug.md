# Datenbank umziehen (Prisma Postgres → Prisma Postgres)

So wurden am 21.12.2026 die Madrasa und das Sohbat-Archiv vom Vercel-Marktplatz ins eigene
Prisma-Konto umgezogen. Eine Datenbank lässt sich nicht zwischen Konten verschieben; die Daten
gehen per Dump und Restore um. Die Schritte macht die Projektleitung (Claude greift nicht auf
Produktions-Datenbanken zu).

Voraussetzung: Docker Desktop läuft (die Postgres-Programme kommen aus dem Image `postgres:17`).
Die Adressen sind **geheim**: nur bei `Read-Host` in PowerShell einfügen, nie in Dateien, Chats
oder Screenshots.

## 1. Ziel vorbereiten

In der Prisma-Konsole die neue Datenbank anlegen (Region Frankfurt), einen Connection String
erzeugen (Connection pooling aus, beginnt mit `postgres://`) und testen:

```powershell
New-Item -ItemType Directory -Force "$HOME\db-umzug"
$env:NEU = Read-Host "Neue Adresse"
docker run --rm -e NEU postgres:17 sh -c 'psql $NEU -c "select 1"'
```

Eine gesperrte alte Datenbank (Free-Limit erreicht) gibt die Prisma-Konsole über „Restore access“
einmalig für 24 Stunden frei.

## 2. Kopieren

Alte Adresse: bei Datenbanken aus dem Vercel-Marktplatz unter *Storage → Datenbank → .env.local →
Show secret*, Zeile `DATABASE_URL`.

```powershell
$env:ALT = Read-Host "Alte Adresse"
docker run --rm -e ALT -e NEU -v "$HOME\db-umzug:/arbeit" postgres:17 sh -c 'pg_dump -Fc --no-owner --no-privileges -d $ALT -f /arbeit/umzug.dump && pg_restore --no-owner --no-privileges -d $NEU /arbeit/umzug.dump'
```

Keine Ausgabe heißt: erfolgreich. Die Tabelle `_prisma_migrations` wird mitkopiert, der nächste
Build sieht die neue Datenbank also als aktuell an.

## 3. Prüfen

Zeilen je Tabelle auf beiden Seiten zählen. Die Abfrage steht in einer Datei, weil Windows
PowerShell 5.1 innere Anführungszeichen beim Aufruf von Docker entfernt.

```powershell
$q = "select table_name, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text as zeilen from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1"
Set-Content -Encoding ascii "$HOME\db-umzug\zaehlen.sql" $q
docker run --rm -e ALT -v "$HOME\db-umzug:/arbeit" postgres:17 sh -c 'psql $ALT -At -f /arbeit/zaehlen.sql' > "$HOME\db-umzug\alt.txt"
docker run --rm -e NEU -v "$HOME\db-umzug:/arbeit" postgres:17 sh -c 'psql $NEU -At -f /arbeit/zaehlen.sql' > "$HOME\db-umzug\neu.txt"
Compare-Object (Get-Content "$HOME\db-umzug\alt.txt") (Get-Content "$HOME\db-umzug\neu.txt")
```

Gibt `Compare-Object` nichts aus, stimmen alle Zahlen.

## 4. In Vercel umstellen

1. Alte Marktplatz-Datenbank vom Projekt trennen (*Storage → Datenbank → Projects → Remove
   Connection*). Das entfernt `DATABASE_URL`, `DATABASE_URL_POOLED`, `POSTGRES_URL` und
   `PRISMA_DATABASE_URL`. Die Datenbank selbst bleibt als Rückfall bestehen.
2. `DATABASE_URL` neu anlegen: Typ „Secret“, neuer String ohne Anführungszeichen, dieselben
   Umgebungen wie vorher (Madrasa und Archiv: Production + Preview).
3. Das oberste Production-Deployment neu deployen und die Seite testen.

Zwischen Dump und Umstellung keine Änderungen auf der Seite machen. Ein Stripe-Webhook aus dieser
Zeit lässt sich im Stripe-Dashboard erneut senden.

## 5. Aufräumen (etwa eine Woche später)

Alte Datenbanken im Vercel-Marktplatz löschen und den Prisma-Tarif dort auf Free stellen. Die
Integration nicht deinstallieren: Das löscht alle Datenbanken darin. Die Dumps in
`$HOME\db-umzug` enthalten personenbezogene Daten und werden danach gelöscht.
