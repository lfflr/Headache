/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

'use strict';
// Fast offline regression checks. These are contracts, not a substitute for a
// running Nextcloud/PHP security or performance test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const api = read('lib/Controller/ApiController.php');
const ocs = read('lib/Controller/OcsReadController.php');
const calendar = read('lib/Controller/CalendarController.php');
const store = read('lib/Service/NormalizedStore.php');
const client = read('js/main.js');
const routes = read('appinfo/routes.php');
const exportController = read('lib/Controller/ExportController.php');
const csv = read('lib/Service/CsvExportService.php');

for (const method of ['bootstrap', 'loadDay', 'loadMonth', 'loadAttacks', 'loadAttackPage']) {
 const signature = new RegExp('#\\[UserRateLimit\\(limit: 120, period: 60\\)\\]\\s+public function ' + method + '\\(');
 assert.match(api, signature, method + ' must rate-limit narrow Legacy reads');
 assert.match(ocs, signature, method + ' must rate-limit narrow OCS reads');
}
for (const [source, method] of [[api,'load'],[ocs,'load'],[exportController,'csv'],[calendar,'calendar']]) {
 const signature = new RegExp('#\\[UserRateLimit\\(limit: 30, period: 60\\)\\]\\s+public function ' + method + '\\(');
 assert.match(source, signature, method + ' must rate-limit full-history reads');
}
for (const method of ['save', 'saveEntry']) {
 const start = api.indexOf('public function ' + method + '(');
 const preceding = api.slice(Math.max(0, start - 140), start);
 assert.doesNotMatch(preceding, /NoCSRFRequired/, method + ' must retain Nextcloud CSRF protection');
}
assert.match(api, /checkdate\(\$month, \$day, \$year\)/, 'validate actual calendar dates');
assert.match(api, /no-store, no-cache, must-revalidate/, 'private diary reads are not cacheable');
assert.match(store, /public function pagedAttacks\(string \$uid, int \$offset, int \$limit = 10\)/);
assert.match(store, /setFirstResult\(\$offset\)->setMaxResults\(\$limit\)/, 'attack page is SQL limited');
assert.match(store, /->where\(\$qb->expr\(\)->eq\('uid', \$qb->createNamedParameter\(\$uid\)\)\)/, 'attack page is owner-scoped');
assert.match(routes, /'api#loadAttackPage'/);
assert.match(client, /if\(t==='s'\)\{[\s\S]*?requestAnimationFrame\(\(\)=>\{[\s\S]*?stats\(\)/,
 'stats rendering waits until the tab becomes visible');
assert.match(client, /if\(\['s','e'\]\.includes\(t\)&&!fullSnapshotLoaded\)/,
 'heavy history is not loaded during startup');
assert.match(exportController, /'Cache-Control', 'no-store'/);
assert.match(csv, /\\x\{FEFF\}/, 'CSV formula prefixes following invisible whitespace are escaped');
assert.match(csv, /fputcsv\(\$stream, \$safe/, 'CSV export uses sanitized cells');
assert.match(api, /'invalid_attack_start'/, 'reject invalid attack timestamps');
assert.match(api, /'invalid_day_field'/, 'reject unexpected nested day fields');
assert.match(api, /'invalid_attack_field'/, 'reject unexpected nested attack fields');
assert.match(api, /readEntry\(\$this->currentUid\(\), \$section, \$id\) === null/, 'unknown deletion is checked in the caller namespace');
assert.match(api, /'entry_not_found'\], 404/, 'unknown deletion does not report success');
assert.match(client, /const groupedRecords=new WeakMap\(\)/, 'reuse bucket partitions across chart series');
console.log('SecurityPerformanceContractTest: offline security/performance contracts OK');
