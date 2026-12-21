#!/bin/sh
# SPDX-FileCopyrightText: 2026 Stephan Löffler
# SPDX-License-Identifier: AGPL-3.0-or-later

# Offline PHP QA: run from this checkout; no Nextcloud bootstrap or database access.
set -eu
cd "$(dirname "$0")/.."

if ! command -v php >/dev/null 2>&1; then
  echo 'ERROR: php CLI not found' >&2
  exit 1
fi

php -v
# Fail early with a clear environment diagnosis instead of six mb_* fatal errors.
if ! php -r 'exit(extension_loaded("mbstring") ? 0 : 1);'; then
  echo 'ERROR: PHP extension mbstring is required for the complete regression suite.' >&2
  echo 'Enable mbstring for the CLI PHP executable shown above, then rerun scripts/qa-php.sh.' >&2
  exit 2
fi
lint_count=0
for path in $(find lib appinfo templates tests -type f -name '*.php' | sort); do
  php -l "$path" >/dev/null || exit 1
  lint_count=$((lint_count + 1))
done
echo "PHP syntax OK: $lint_count files"

test_count=0
for path in tests/*Test.php; do
  echo "RUN $path"
  php "$path" || exit 1
  test_count=$((test_count + 1))
done
echo "PHP tests OK: $test_count files"
