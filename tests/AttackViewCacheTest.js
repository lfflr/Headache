/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../js/main.js'), 'utf8');
const start = source.indexOf('let attackViewCache=');
const end = source.indexOf('let calendarMonth=', start);
assert.ok(start > 0 && end > start, 'attack view cache must be present');
const cacheSource = source.slice(start, end);
const coordinatorContext={window:{}};
require('node:vm').runInNewContext(fs.readFileSync(path.join(__dirname,'../js/read-task-coordinator.js'),'utf8'),coordinatorContext);
const run = new Function('window', `
let db={attacks:[
 {id:1,start:'2026-11-03T08:00',pain:5},
 {id:2,start:'2026-11-09T09:00',pain:4}
]};
${cacheSource}
const first=attackView(),same=attackView();
if(first!==same||first.sorted[0].id!==2||!first.dates.has('2026-11-03'))throw Error('cache build failed');
db.attacks.push({id:3,start:'2026-11-10T12:00',pain:0});
attackViewCache=null;
const changed=attackView();
if(changed===first||changed.sorted[0].id!==3)throw Error('cache invalidation failed');
if(changed.dates.has('2026-11-10')||!changed.complaints.has('2026-11-10'))throw Error('pain-free marker classification failed');
db.attacks.push({id:'missing-pain',start:'2026-11-11T12:00',pain:null});
attackViewCache=null;
const missing=attackView();
if(!missing.dates.has('2026-11-11')||missing.complaints.has('2026-11-11'))throw Error('Unknown pain must stay distinct from zero');
// A server page uses start DESC, attack_id DESC. Hydrated data must agree at ties.
db.attacks=Array.from({length:12},(_,i)=>({id:1000000000000+i,start:'2026-11-15T15:08',pain:5}));
const sourceOrder=db.attacks.map(a=>a.id).join(',');
attackViewCache=null;
const tied=attackView().sorted.map(a=>String(a.id));
const expected=Array.from({length:12},(_,i)=>String(1000000000011-i));
if(tied.join(',')!==expected.join(','))throw Error('same-start attacks must use descending string IDs like server pages');
if(tied.slice(0,10).join(',')!==expected.slice(0,10).join(',')||tied.slice(10).join(',')!==expected.slice(10).join(','))throw Error('tie crossing page boundary changed page membership');
if(db.attacks.map(a=>a.id).join(',')!==sourceOrder)throw Error('sorting mutated stored attack order');
db.attacks=[{id:'10',start:'2026-11-15T15:08',pain:0},{id:9,start:'2026-11-15T15:08',pain:5}];
attackViewCache=null;
if(String(attackView().sorted[0].id)!=='9')throw Error('IDs are string keys, not numeric sort values');
return true;
`);
assert.equal(run(coordinatorContext.window), true);
assert.match(fs.readFileSync(path.join(__dirname, '../js/save-coordinator.js'), 'utf8'), /if\(section==='attacks'\|\|!section\)onInvalidateAttacks\(\)/);
assert.match(source, /onInvalidateAttacks:\(\)=>\{attackViewCache=null\}/);
assert.match(source, /function normalize\(\)\{\s*attackViewCache=null/);
console.log('AttackViewCacheTest: cached sorting, stable tie order/page membership, dates and invalidation OK');
