#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Stephan Löffler
# SPDX-License-Identifier: AGPL-3.0-or-later
set -euo pipefail
trap 'echo "Integration failed at line $LINENO"' ERR
dc=(docker compose -f tests/integration/compose.yml)
occ(){ "${dc[@]}" exec -T -u www-data nextcloud php occ "$@"; }
base=http://127.0.0.1:18080
api=$base/index.php/apps/headache/api
admin=ci-admin:test-admin-only
second=ci-second:test-second-only
owner=$(printf ci-admin | sha256sum | cut -d' ' -f1)
post(){ curl -fsS -u "$admin" -H 'Content-Type: application/json' -H 'OCS-APIREQUEST: true' -H "X-KST-Page-Owner: $owner" --data "$2" "$api/$1"; }
occ app:disable firstrunwizard
"${dc[@]}" exec -T -u www-data -e OC_PASS=test-second-only nextcloud php occ user:add --password-from-env ci-second
curl -fsS -u "$second" "$api/load" | jq -e '(.days|length)==0 and (.attacks|length)==0'
curl -fsS -u "$admin" -H "OCS-APIREQUEST: true" "$api/garmin/status" | jq -e '.allowed==false'
occ config:app:set headache garmin_personal_uid --value=ci-admin --type=string
test "$(occ config:app:get headache garmin_personal_uid)" = ci-admin
# The CLI and Apache have separate local app configuration caches.
"${dc[@]}" restart nextcloud
curl -fsS --retry 12 --retry-all-errors --retry-delay 2 "$base/status.php" >/dev/null
curl -fsS -u "$admin" -H "OCS-APIREQUEST: true" "$api/garmin/status" | jq -e 'if .allowed==true then true else error(tostring) end'
curl -fsS -u "$second" -H "OCS-APIREQUEST: true" "$api/garmin/status" | jq -e '.allowed==false'
occ config:app:delete headache garmin_personal_uid
"${dc[@]}" restart nextcloud
curl -fsS --retry 12 --retry-all-errors --retry-delay 2 "$base/status.php" >/dev/null
rev=$(curl -fsS -u "$admin" "$api/load" | jq -r '._revision')
today=$(TZ=Europe/Berlin date +%F)
body=$(printf '{"section":"attacks","id":"ci-sync-attack","_revision":%s,"value":{"start":"%sT11:15","hours":1,"pain":6,"orte":[],"sym":[],"meds":[],"onset":[]}}' "$rev" "$today")
post save-entry "$body" | jq -e '.ok'
curl -fsS -u "$admin" -X MKCALENDAR "$base/remote.php/dav/calendars/ci-admin/ci-diary/"
post calendar-sync/config '{"enabled":true,"calendar":"ci-diary"}'
post calendar-sync/run '{"offset":0}' | jq -e '.ok and .created==1'
post calendar-sync/run '{"offset":0}' | jq -e '.ok and .created==0'
node tests/integration/browser.cjs
curl -fsS -u "$second" "$api/load" | jq -e '(.days|length)==1 and (.attacks|length)==1'
occ user:delete ci-second
for table in days attacks emotions garmin legacy store_meta; do
  count=$("${dc[@]}" exec -T database mariadb -unextcloud -ptest-db-only nextcloud -Nse "SELECT COUNT(*) FROM oc_hda_$table WHERE uid='ci-second'")
  test "$count" = 0
done
curl -fsS -u "$admin" "$api/load" | jq -e '(.days|length)==1 and (.attacks|length)==1'
