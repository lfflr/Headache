/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../js/main.js'), 'utf8');
const method = (start, end) => source.slice(source.indexOf(start), source.indexOf(end));
const page = method('async function loadAttackPage(', '\nconst medStr=');
assert.match(page, /n<0\|\|n>10000/, 'page bounds are explicit');
assert.match(page, /flushBeforeRead\(\)/, 'read must flush queued writes');
assert.match(page, /api\('attacks\/page\/'\+\(n\*10\)\)/);
assert.match(page, /payload\._revision!==db\._revision/, 'stale pages must not merge');
assert.match(page, /if\(token!==attackPageToken\)return false/, 'stale navigation is ignored');
assert.match(page, /if\(!silent\)toast\(window\.t\('headache','Attackenliste konnte nicht geladen werden'\)\)/,
 'known fallback path must not flash an error toast');
assert.match(page, /meds:Array\.isArray\(a\.meds\)\?a\.meds:\[\]/, 'legacy null medicine arrays are normalized');
assert.match(page, /onset:Array\.isArray\(a\.onset\)\?a\.onset:\[\]/, 'legacy null onset arrays are normalized');
assert.match(source, /if\(!await ensureFullSnapshot\(\)\)return;db\.attacks=db\.attacks\.filter/, 'delete requires complete snapshot');
assert.match(source, /async function saveAttack\(\)\{[\s\S]*?if\(!await ensureFullSnapshot\(\)\)return;/,
 'create/update requires complete snapshot');
assert.match(source, /async function impSave\(\)[\s\S]*?ensureFullSnapshot\(\)/, 'day impact writes require complete snapshot');
assert.match(source, /async function impSave\(\)\{const d=\$\('#impD'\)\.value,selected=impArr\.slice\(\)/,
 'impact payload and date must be snapshotted before the await');
assert.match(source, /const hasRecordedAttack=markers\?\.attacks\.has\(date\)\|\|markers\?\.complaints\?\.has\(date\)/,
 'historical painful and pain-free entries hydrate before showing details');
assert.match(source, /if\(\['s','e'\]\.includes\(t\)&&!fullSnapshotLoaded\)/);
assert.match(source, /loadAttackPage\(0,\{silent:true\}\)/,
 'initial attack tab silently falls back to full loading');
assert.match(source, /\$\('#aform'\)\.scrollIntoView\(\{behavior:'smooth',block:'start'\}\)/,
 'editing scrolls the Nextcloud content area to the form');
assert.doesNotThrow(() => new Function(source));
console.log('AttackPaginationClientTest: narrow read and write safety guards OK');
