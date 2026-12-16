#!/usr/bin/env bash
# Laeuft einmal beim Anlegen des Codespace: .env schreiben, Pakete installieren, Datenbank
# migrieren und Testdaten anlegen. Eine vorhandene .env bleibt unveraendert.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "${CODESPACE_NAME:-}" ]; then
  APP_URL="https://${CODESPACE_NAME}-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
else
  APP_URL="http://localhost:3000"
fi

random() { openssl rand -base64 "$1" | tr -d '/+=\n'; }

if [ ! -f .env ]; then
  cat > .env <<ENV
# Automatisch erzeugt von .devcontainer/setup.sh (nur fuer diesen Codespace).
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/quran_madrasa"
NEXTAUTH_URL="${APP_URL}"
NEXTAUTH_SECRET="$(random 32)"
AUTH_TRUST_HOST="true"
NEXT_PUBLIC_APP_URL="${APP_URL}"
CLASSROOM_PROVIDER="jitsi"
# Ohne RESEND_API_KEY werden keine Mails verschickt, sie erscheinen im Terminal.
# Ohne Stripe-Schluessel ist keine Zahlung moeglich; Teilnehmer ueber "Schueler einladen" eintragen.
SEED_ADMIN_PASSWORD="$(random 12)"
SEED_TEACHER_PASSWORD="$(random 12)"
ENV
  echo ".env angelegt (App-Adresse: ${APP_URL})."
fi

npm ci

# Die Datenbank braucht nach dem Start ein paar Sekunden.
for attempt in $(seq 1 30); do
  if npx prisma migrate deploy; then break; fi
  if [ "$attempt" = 30 ]; then echo "Datenbank nicht erreichbar." >&2; exit 1; fi
  sleep 2
done

set -a
# shellcheck disable=SC1091
source .env
set +a
npm run seed
