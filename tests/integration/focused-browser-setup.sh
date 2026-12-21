#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Stephan Löffler
# SPDX-License-Identifier: AGPL-3.0-or-later

# Fast setup for the disposable NC35 Chromium/PDF regression.
# Deliberately omits the extensive API/CalDAV stress sequence in smoke.sh,
# which may trigger Nextcloud's HTTP rate limiter before Chromium even starts.
set -euo pipefail
compose=(docker compose -f tests/integration/compose.yml)
base='http://127.0.0.1:18080'
ci_admin_owner=$(printf '%s' 'ci-admin' | sha256sum | cut -d' ' -f1)
for attempt in $(seq 1 90); do
  if curl --silent --fail "$base/status.php" | php -r '
    $s=json_decode(stream_get_contents(STDIN),true);
    exit(is_array($s) && ($s["installed"] ?? false) ? 0 : 1);
  '; then break; fi
  if [ "$attempt" -eq 90 ]; then
    echo 'Disposable Nextcloud did not finish installation' >&2
    "${compose[@]}" logs --tail=80 nextcloud
    exit 1
  fi
  sleep 5
done
"${compose[@]}" exec -T -u www-data nextcloud php occ app:enable headache
expected_version=$(sed -n 's:.*<version>\([^<]*\)</version>.*:\1:p' appinfo/info.xml)
"${compose[@]}" exec -T -u www-data nextcloud php occ app:list | grep -F "headache: ${expected_version}"
"${compose[@]}" restart nextcloud
for attempt in $(seq 1 30); do
  if curl --silent --fail "$base/status.php" >/dev/null; then break; fi
  sleep 2
done
# Exactly one authenticated app request to prove routing works.
status=$(curl --silent --output /dev/null --write-out '%{http_code}' \
  -u ci-admin:test-admin-only "$base/index.php/apps/headache/")
if [ "$status" != '200' ]; then
  echo "Disposable diary page failed: HTTP $status" >&2
  exit 1
fi
# The browser asserts that a historical-restore request cannot bypass the edit
# lock on an already populated diary. Seed exactly one current synthetic entry.
# Without this, the app correctly permits a one-time restore on an empty diary.
revision=$(curl --silent --show-error --fail-with-body -u ci-admin:test-admin-only \
  "$base/index.php/apps/headache/api/load" | \
  php -r '$d=json_decode(stream_get_contents(STDIN),true); if (!is_int($d["_revision"] ?? null)) exit(1); echo $d["_revision"];')
day=$(TZ=Europe/Berlin date +%F)
body=$(printf '{"section":"days","id":"%s","_revision":%s,"value":{"mood":3,"note":"CI seeded synthetic entry"}}' "$day" "$revision")
curl --silent --show-error --fail-with-body -u ci-admin:test-admin-only \
  -H 'Content-Type: application/json' -H 'OCS-APIREQUEST: true' -H "X-KST-Page-Owner: $ci_admin_owner" \
  --data "$body" "$base/index.php/apps/headache/api/save-entry" | \
  php -r '$d=json_decode(stream_get_contents(STDIN),true); if (($d["ok"] ?? false)!==true) exit(1);'
echo 'Focused NC35 setup passed (populated synthetic diary; no bulk requests).'
