/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const sandbox={window:{}};
vm.runInNewContext(fs.readFileSync(__dirname+'/../js/helpers.js','utf8'),sandbox);
const {attackRelationRows}=sandbox.window.KSTUtils;
const records=[
 {emo:['Ruhig','Froh'],as:[{pain:4},{pain:8},{pain:0}],hr:60,stress:0},
 {emo:['Ruhig'],as:[{pain:0}],hr:70,stress:null},
 {emo:['Ruhig'],as:[],hr:null,stress:20},
 {emo:['Froh'],as:[{pain:2}],hr:NaN,stress:undefined},
];
const rows=attackRelationRows(['Ruhig','Froh','Traurig'],records,(r,l)=>r.emo.includes(l),[r=>r.hr,r=>r.stress]);
assert.equal(rows.length,2);
assert.equal(rows[0].days,3);
assert.equal(rows[0].attackDays,1,'multiple attacks count as one day');
assert.equal(rows[0].attacks,2,'pain-zero events excluded');
assert.equal(rows[0].pain,6);
assert.ok(Math.abs(rows[0].share-100/3)<1e-10);
assert.equal(rows[0].withAttack[0].mean,60);
assert.equal(rows[0].withoutAttack[0].mean,70);
assert.equal(rows[0].withAttack[1].mean,0,'true zero retained');
assert.equal(rows[0].withAttack[1].n,1);
assert.equal(rows[0].withoutAttack[1].mean,20);
assert.equal(rows[0].withoutAttack[1].n,1,'missing data omitted per metric');
assert.equal(rows[1].attackDays,2,'overlapping feelings stay independent');
assert.equal(rows[1].withoutAttack[0].mean,null);
assert.equal(rows[1].withoutAttack[0].n,0);
const none=attackRelationRows(['All'],[{as:[],hr:0}],()=>true,[r=>r.hr])[0];
assert.equal(none.share,0);
assert.equal(none.pain,null);
assert.equal(none.withAttack[0].mean,null);
assert.equal(none.withoutAttack[0].mean,0);
assert.equal(attackRelationRows(['All'],[],()=>true,[]).length,0);
console.log('AttackRelationsTest: day/attack counts, rates, pain-zero exclusion, missing/zero metrics and overlapping groups passed');
