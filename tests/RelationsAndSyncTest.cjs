/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const sandbox = {window:{},Intl,Date};
vm.runInNewContext(fs.readFileSync(__dirname+'/../js/helpers.js','utf8'),sandbox);
const {relationRows,formatSyncTime} = sandbox.window.KSTUtils;
const records = [
 {emo:['Ruhig','Froh'],hr:60,stress:0},
 {emo:['Ruhig'],hr:70,stress:null},
 {emo:['Froh'],hr:null,stress:20},
 {emo:['Ruhig'],hr:NaN,stress:undefined},
];
const rows = relationRows(['Ruhig','Froh','Traurig'],records,(r,l)=>r.emo.includes(l),[r=>r.hr,r=>r.stress]);
assert.equal(rows.length,2);
assert.equal(rows[0].days,3);
assert.equal(rows[0].values[0].mean,65);
assert.equal(rows[0].values[0].n,2);
assert.equal(rows[0].values[1].mean,0,'zero is an observed value');
assert.equal(rows[0].values[1].n,1);
assert.equal(rows[1].values[1].mean,10);
assert.equal(relationRows(['X'],[{x:true}],()=>true,[()=>null])[0].values[0].mean,null);
assert.equal(relationRows(['X'],[],()=>true,[]).length,0);
assert.ok(formatSyncTime(null).includes('Noch keine'));
assert.ok(formatSyncTime('invalid').includes('Noch keine'));
assert.ok(formatSyncTime('2026-11-12T05:00:00Z').includes('06:00'));
assert.ok(formatSyncTime('2026-07-12T05:00:00Z').includes('07:00'));
console.log('RelationsAndSyncTest: grouped means, separate denominators, missing/zero values and Berlin DST passed');
