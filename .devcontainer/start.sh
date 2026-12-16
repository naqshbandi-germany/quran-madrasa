#!/usr/bin/env bash
# Laeuft bei jedem Oeffnen des Codespace: zeigt die Test-Zugaenge und startet die App.
set -euo pipefail
cd "$(dirname "$0")/.."

set -a
# shellcheck disable=SC1091
source .env
set +a

echo
echo "================ Quran Madrasa (Codespace) ================"
echo "Adresse:  ${NEXT_PUBLIC_APP_URL}"
echo "Admin:    admin@quran-madrasa.de  /  ${SEED_ADMIN_PASSWORD:-siehe .env}"
echo "Lehrer:   lehrer@quran-madrasa.de /  ${SEED_TEACHER_PASSWORD:-siehe .env}"
echo "Mails erscheinen hier im Terminal statt im Postfach."
echo "==========================================================="
echo

if (echo > /dev/tcp/127.0.0.1/3000) 2>/dev/null; then
  echo "Die App läuft bereits (Port 3000)."
  exit 0
fi

npm run dev
