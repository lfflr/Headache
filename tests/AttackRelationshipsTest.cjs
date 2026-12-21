/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const box={window:{}};
vm.runInNewContext(fs.readFileSync(__dirname+'/../js/helpers.js','utf8'),box);
const {attackMetricRows,categoryAttackRows}=box.window.KSTUtils;
const records=[
 {ok:true,rec:true,e:{emo:['Ruhig']},as:[{pain:4},{pain:7}],value:0},
 {ok:true,rec:true,e:{emo:['Angespannt']},as:[],value:8},
 {ok:true,rec:true,e:{emo:[]},as:[{pain:0}],value:null},
 {ok:true,rec:false,e:null,as:[],value:100}, // Garmin alone does not confirm an attack-free day.
 {ok:false,rec:true,e:{emo:['Ruhig']},as:[{pain:9}],value:999}
];
const [row]=attackMetricRows(records,[{label:'Messwert',read:r=>r.value}]);
assert.equal(row.withAttack.n,1,'multiple attacks still one measured day');
assert.equal(row.withAttack.days,1);
assert.equal(row.withAttack.mean,0,'measured zero participates');
assert.equal(row.withoutAttack.n,1,'missing and Garmin-only values omitted');
assert.equal(row.withoutAttack.days,2,'strength-zero event is not an attack');
assert.equal(row.delta,-8);
const missing=attackMetricRows(records,[{label:'Missing',read:()=>undefined}])[0];
assert.equal(missing.delta,null);assert.equal(missing.withAttack.mean,null);
const categories=categoryAttackRows(['Ruhig','Angespannt','Unbenutzt'],records,r=>r.e.emo);
assert.equal(categories.length,2);
const calm=categories.find(r=>r.label==='Ruhig');
assert.equal(calm.present.n,1);assert.equal(calm.present.attacks,1);
assert.equal(calm.present.share,100);assert.equal(calm.absent.n,2);assert.equal(calm.delta,100);
const empty=categoryAttackRows(['Ruhig'],[],()=>[]);
assert.equal(empty.length,0);
console.log('AttackRelationshipsTest: per-metric coverage, valid zeros, unique attack days, filters, missing data and category denominators passed');

const known=box.window.KSTUtils.hasKnownAttackHour;
assert.equal(known({start:'2026-11-12T00:00'},'2026-11-13'),false);
assert.equal(known({start:'2026-11-13T00:00'},'2026-11-13'),true);
assert.equal(known({id:'dmkg-old',start:'2026-11-13T00:00'},'2026-11-13'),false);
assert.equal(known({start:'2026-11-12T00:30'},'2026-11-13'),true);
assert.equal(known({start:'2026-11-12T12:00'},'2026-11-13'),true);
assert.equal(known({start:'invalid'},'2026-11-13'),false);
console.log('AttackRelationshipsTest: historical midnight placeholders excluded only from hour statistics');
