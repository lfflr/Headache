/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../js/main.js'), 'utf8');
assert.match(source, /timeZone:'Europe\/Berlin'/);
assert.match(source, /function applyDayLock\(\)\s*\{\s*const cutoff=addD\(berlinToday\(\),-3\)/);
assert.match(source, /const editable=a=>a\.start\.slice\(0,10\)>=addD\(berlinToday\(\),-3\)/);
const coordinator=fs.readFileSync(path.join(__dirname, '../js/save-coordinator.js'), 'utf8');
assert.match(coordinator, /r\.j\?\.error==='day_locked'/);
assert.match(coordinator, /r\.j\?\.error==='attack_locked'/);
assert.match(coordinator, /Entwürfe nur in diesem Tab/);
console.log('DayLockClientTest: Berlin cutoff and distinct lock failure message OK');
