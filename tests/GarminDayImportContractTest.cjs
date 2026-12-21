/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const main=fs.readFileSync(__dirname+'/../js/main.js','utf8');
const from=main.indexOf("$('#garminFetch').onclick=async()=>{");
const end=main.indexOf("$('#garminHistoryFetch').onclick=async()=>{",from);
assert.ok(from>=0&&end>from,'daily Garmin import handler must exist');
const handler=main.slice(from,end);
const inOrder=(...text)=>{let at=0;for(const item of text){const i=handler.indexOf(item,at);assert.ok(i>=at,'missing/out-of-order: '+item);at=i+item.length;}};
inOrder('await ensureFullSnapshot()', "api('garmin/import'", 'db.garminHistory[requestedDate]=', 'dayDraft.applyHistory', 'persist()', 'sendSave(true)');
assert.doesNotMatch(handler,/\bupd\(\)|markFullSave\(\)/,'Garmin-only days must not create journal entries or mark an empty queue');
assert.match(handler,/if\(!await ensureFullSnapshot\(\)\)/,'do not start with incomplete snapshot');
assert.match(handler,/if\(stored\)await loadGarminStatus\(\)/,'status refresh only after successful save');
console.log('GarminDayImportContractTest: full hydration, canonical history write and real queued persistence passed');
