/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const routes = read('appinfo/routes.php');
const controller = read('lib/Controller/ApiController.php');
const store = read('lib/Service/NormalizedStore.php');

assert.match(routes, /api#loadAttackPage.*\/api\/attacks\/page\/\{offset\}/);
assert.match(controller, /public function loadAttackPage\(string \$offset\)/);
assert.match(controller, /invalid_attack_offset/);
assert.match(controller, /normalizedStore->pagedAttacks\(\$uid, \(int\)\$offset\)/);
assert.match(controller, /'Cache-Control', 'no-store, no-cache, must-revalidate'/);
const method = store.slice(store.indexOf('public function pagedAttacks('), store.indexOf('public function readEntry('));
assert.match(method, /\$countQuery->select\(\$countQuery->func\(\)->count\('\*', 'total'\)\)/,
 'aggregate must use Nextcloud function builder');
assert.doesNotMatch(method, /select\('COUNT\(\*\)'\)/,
 'aggregate must not be quoted as a column identifier');
assert.match(method, /createNamedParameter\(\$uid\)/);
assert.match(method, /orderBy\('start_at', 'DESC'\)/);
assert.match(method, /addOrderBy\('attack_id', 'DESC'\)/);
assert.match(method, /setFirstResult\(\$offset\)->setMaxResults\(\$limit\)/);
assert.doesNotMatch(method, /hda_days|hda_garmin|hda_legacy/);
console.log('AttackPaginationContractTest: bounded and owner-scoped read contract OK');
