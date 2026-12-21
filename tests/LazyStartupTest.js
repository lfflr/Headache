/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const script = fs.readFileSync(path.join(__dirname, '../js/main.js'), 'utf8');
const start = script.slice(script.indexOf('async function start(){'), script.indexOf('\nfunction sessionCurrent('));
assert.ok(start.includes("api('bootstrap/'+today)"), 'startup must use one combined day/month request');
assert.match(start, /if\(boot\.ok&&boot\.j\?\.date===today/, 'bootstrap response must be validated');
assert.ok(start.includes("Promise.all([api('day/'+today),api('month/'+month)])"));
assert.doesNotMatch(start, /api\('load'\)/, 'start should not fetch the entire diary');
assert.match(script, /queueMicrotask\(\(\)=>window\.KSTSession\?window\.KSTSession\.verify\(\):startWhenReady\(\)\)/, 'session verification starts after const date helpers initialize');
assert.doesNotMatch(script, /\nstart\(\);\n/, 'synchronous startup triggers temporal dead zone');
assert.match(script, /async function ensureFullSnapshot\(\)/);
assert.match(script, /if\(saves\.revision!==localRevision\)/, 'unsaved edits must not be overwritten by hydration');
assert.match(fs.readFileSync(path.join(__dirname, '../js/save-coordinator.js'),'utf8'), /if\(!change&&fullSaveRevision&&!hasFullSnapshot\(\)\)/, 'partial data must never become a full snapshot save');
assert.match(script, /if\(\['s','e'\]\.includes\(t\)&&!fullSnapshotLoaded\)/, 'stats and export tabs load history explicitly');
assert.match(script, /api\('attacks\/page\/'\+\(n\*10\)\)/, 'attack list fetches a bounded page');
assert.match(script, /if\(!await loadAttackPage\(0,\{silent:true\}\)\)/, 'attack tab silently falls back when pagination is unavailable');
assert.match(script, /if\(!await ensureFullSnapshot\(\)\)return;db\.attacks=db\.attacks\.filter/, 'attack deletion hydrates before writing');
assert.match(script, /if\(!fullSnapshotLoaded&&!loadedDayKeys.has\(d\)\)/, 'unvisited days must load on demand');
assert.match(script, /api\('day\/'\+date\)/, 'day navigation uses the narrow endpoint');
assert.match(script, /api\('month\/'\+month\)/, 'calendar navigation uses month markers');
assert.match(script, /void preferencesPromise/, 'optional preferences may not delay first render');
assert.ok(script.includes("readTasks.run('month:'+month,()=>fetchMonthMarkers(month))"), 'month reads use the tested shared coordinator');
assert.ok(script.includes("readTasks.run('day:'+date,()=>fetchDayOnDemand(date))"), 'day reads use a separate key in the tested coordinator');
assert.match(script, /renderCalendar\(\);readStatusDone\(\)/, 'successful calendar renders clear the loading status');
assert.match(script, /if\(revision!==db\._revision\|\|p\._revision!==db\._revision\)/, 'revision mismatch must not merge stale data');
assert.doesNotThrow(() => new Function(script));
console.log('LazyStartupTest: narrow boot + safe hydration guards OK');
