/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

'use strict';
const assert=require('node:assert/strict');
const {plan}=require('../js/backup-import.js');

const current={days:{'2026-11-08':{note:'Mein Eintrag'}},attacks:[{id:'a1',start:'2026-11-08T10:00',hours:1,pain:4}],
  garminHistory:{'2026-11-08':{sleep:7}},legacy:[{month:'2026-10',ks:1}],_revision:12};
const source={days:{'2026-11-08':{note:'NICHT überschreiben'},'2026-11-07':{note:'Import'}},
  attacks:[{id:'a1',start:'2026-11-08T10:00',hours:2,pain:7},
    {id:'a2',start:'2026-11-07T08:30',hours:0.5,pain:5}],
  garminHistory:{'2026-11-08':{sleep:1},'2026-11-07':{stress:50}},
  legacy:[{month:'2026-10',ks:99},{month:'2026-09',ks:2}],_revision:0};
const initial=JSON.stringify(current);
const first=plan(source,current);
assert.deepEqual(first.counts,{days:1,attacks:1,garminDays:1,legacyMonths:1,existing:4});
assert.equal(first.emptyTarget,false);
assert.equal(first.next._revision,12,'Current optimistic revision preserved');
assert.equal(first.next.days['2026-11-08'].note,'Mein Eintrag');
assert.equal(first.next.attacks.find(a=>a.id==='a1').hours,1);
assert.equal(first.next.garminHistory['2026-11-08'].sleep,7);
assert.equal(first.next.legacy.find(x=>x.month==='2026-10').ks,1);
assert.equal(JSON.stringify(current),initial,'No in-place mutations');

const again=plan(source,first.next);
assert.equal(Object.values(again.counts).filter((_,i)=>i<4).reduce((a,b)=>a+b,0),0,'Repeat import is idempotent');
assert.equal(again.counts.existing,8);

const empty={days:{},attacks:[],garminHistory:{},legacy:[],_revision:3};
const restore=plan(source,empty);
assert.equal(restore.emptyTarget,true);
assert.equal(restore.counts.attacks,2);

for(const malformed of [
  null, {days:[],attacks:[]}, {days:{},attacks:'bad'},
  {...source,attacks:[source.attacks[0],source.attacks[0]]},
  {...source,attacks:[{id:'new',start:'2026-11-01T12:00',hours:0,pain:5}]},
  {...source,days:{'not a date':{}}},
  {...source,garminHistory:[]},
]) assert.throws(()=>plan(malformed,current),'Malformed backup must not be imported');

console.log('Backup import: preview, deduplication, restore and invalid input checks passed');


{
 const at=(id,start,pain)=>({id,start,pain,hours:2});
 const current={days:{'2025-01-03':{}},attacks:[at('existing','2025-01-15T02:00',0)]};
 const source={days:{},_lifelog_history:{cutoff_exclusive:'2025-01-10'},attacks:[
  at('older','2024-12-31T02:00',null),
  at('same-day','2025-01-03T02:00',null),
  at('newer','2025-01-04T02:00',null),
 ]};
 const result=plan(source,current);
 assert.equal(result.historicalCutoff,'2025-01-03');
 assert.equal(result.outsideHistory,2);
 assert.equal(result.counts.attacks,1);
 assert.deepEqual(result.next.attacks,[current.attacks[0],source.attacks[0]]);
 assert.equal(plan(source,result.next).counts.attacks,0);
 assert.throws(()=>plan({...source,_lifelog_history:{cutoff_exclusive:'2025-02-30'}},current),/invalid_history_cutoff/);
}

{
 const a=(id,day)=>({id,start:day+'T02:00',hours:2,pain:null});
 const previous={days:{'2025-03-08':{}},attacks:[a('older','2024-12-31'),a('existing','2025-04-04'),a('newer','2026-01-07')],
  legacy:[{month:'2025-07',ks:3}]};
 const source={days:{},_lifelog_history:{from_inclusive:'2025-01-01',cutoff_exclusive:'2026-01-01'},
  attacks:[a('old','2024-12-30'),a('free','2025-02-02'),a('another-free','2025-02-02'),a('day-known','2025-03-08'),
   a('attack-known','2025-04-04'),a('month-known','2025-07-07'),a('future','2026-01-01')]};
 const supplement=plan(source,previous);
 assert.equal(supplement.historicalFrom,'2025-01-01');
 assert.equal(supplement.historicalCutoff,'2026-01-01');
 assert.equal(supplement.counts.attacks,2);
 assert.equal(supplement.counts.existing,3);
 assert.equal(supplement.outsideHistory,2);
 assert.deepEqual(supplement.next.attacks,[...previous.attacks,source.attacks[1],source.attacks[2]]);
 assert.equal(plan(source,supplement.next).counts.attacks,0);
 assert.throws(()=>plan({...source,_lifelog_history:{...source._lifelog_history,from_inclusive:'2026-01-01'}},previous),/invalid_history_window/);
 assert.throws(()=>plan({...source,days:{'2025-01-01':{}}},previous),/invalid_history_window/);
}

{
 const a=(id,day)=>({id,start:day+'T02:00',hours:2,pain:null});
 const earlier={days:{},_lifelog_history:{cutoff_exclusive:'2025-01-01'},attacks:[
  a('early','2023-02-01'),a('occupied-older','2024-11-03')]};
 const supplement={days:{},_lifelog_history:{from_inclusive:'2025-01-01',cutoff_exclusive:'2026-01-01'},
  attacks:[a('free','2025-05-01'),a('occupied-year','2025-05-02'),a('outside','2026-01-01')]};
 const bundle={format:'kst-runalyze-historie-v1',earlier,supplement};
 const current={days:{'2024-11-03':{},'2025-05-02':{}},attacks:[a('current','2026-01-04')]};
 const preview=plan(bundle,current);
 assert.deepEqual(preview.historicalBundle,{earlier:1,supplement:1});
 assert.deepEqual(preview.next.attacks,[current.attacks[0],earlier.attacks[0],supplement.attacks[0]]);
 assert.deepEqual(preview.next.days,current.days);
 assert.equal(plan(bundle,preview.next).counts.attacks,0);
 assert.throws(()=>plan({...bundle,supplement:{...supplement,_lifelog_history:{from_inclusive:'2025-02-01'}}},current),/invalid_history_bundle/);
}
