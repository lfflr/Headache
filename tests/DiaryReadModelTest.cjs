/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const read=p=>fs.readFileSync(__dirname+'/../'+p,'utf8');
const main=read('js/main.js');
const ctx=vm.createContext({window:{},
 api:()=>{throw Error('read selectors must not issue requests');},
 persist:()=>{throw Error('read selectors must not enqueue writes');}});
vm.runInContext(read('js/diary-read-model.js'),ctx);
let db={days:{'2026-11-15':Object.freeze({stress:0,stressSetDaily:true,note:'stored'})},attacks:[],_revision:7};
let draft={note:'first draft'},full=false;
let markers=new Map([['2026-11',{days:new Set(['2026-11-14']),attacks:new Set(['2026-11-13']),complaints:new Set(['2026-11-12'])}]]);
let index={sorted:[{id:'full'}],dates:new Set(['2026-11-11']),complaints:new Set(['2026-11-10'])};
let partial={items:[{id:'page-20'},{id:'page-21'}],total:22};
let reads=0,indexReads=0,partialReads=0;
const view=ctx.window.KSTDiaryReadModel.create({
 getDatabase:()=>{reads++;return db;},getCurrentDay:()=>{reads++;return draft;},
 hasFullSnapshot:()=>{reads++;return full;},getMonthMarkers:month=>{reads++;return markers.get(month);},
 getAttackView:()=>{indexReads++;return index;},getPartialAttackPage:()=>{partialReads++;return partial;},
 createDay:()=>({note:'',emo:[],tag:[]})});
assert.equal(reads+indexReads+partialReads,0,'factory must not read uninitialized owners during main startup');
assert.equal(Object.isFrozen(view),true);
assert.equal(view.dayEntry('2026-11-15'),db.days['2026-11-15']);
assert.equal(view.dayEntry('2026-11-15').stress,0);
const blank=view.dayEntry('2026-11-16');blank.note='local blank';
assert.equal(view.dayEntry('2026-11-16').note,'','missing entries get a fresh default');
assert.equal(db.days['2026-11-16'],undefined,'reading a missing day must not create a record');
assert.equal(db._revision,7,'reading must not advance server revision');
assert.equal(view.currentDay(),draft);
draft={note:'replacement draft'};
assert.equal(view.currentDay(),draft,'selected draft is resolved again after navigation');

let month=view.calendarMarkers('2026-11');
assert.equal(month.attacks,markers.get('2026-11').attacks);
assert.equal(month.complaints,markers.get('2026-11').complaints);
assert.equal(month.dayRecorded('2026-11-14'),true,'partial markers indicate recorded days');
assert.equal(month.dayRecorded('2026-11-15'),true,'locally loaded day supplements partial markers');
assert.equal(month.dayRecorded('2026-11-16'),false);
assert.equal(indexReads,0,'partial calendar must not consume a full attack index');
const rows=view.attackRows();
assert.equal(rows.all,partial.items,'partial page keeps server order and is not sliced a second time');
assert.equal(rows.total,22,'server total may exceed the loaded page length');
assert.equal(indexReads,0);
partial={items:[],total:0};
assert.equal(view.attackRows().all.length,0,'explicit empty page is not replaced by stale full data');
assert.equal(view.attackRows().total,0);
partial={items:null,total:0};
assert.equal(view.attackRows().all.length,0,'unloaded page retains the previous empty-list fallback');
assert.equal(view.calendarMarkers('2026-12').attacks.size,0,'missing month cache stays empty');
assert.equal(view.calendarMarkers('2026-12').complaints.size,0);

full=true;
const beforePartialReads=partialReads;
month=view.calendarMarkers('2026-11');
assert.equal(month.attacks,index.dates,'full snapshot uses the current derived index');
assert.equal(month.complaints,index.complaints);
assert.equal(view.attackRows().all,index.sorted);
assert.equal(view.attackRows().total,1);
assert.equal(partialReads,beforePartialReads,'full history does not read an obsolete partial page');

db={days:{'2026-11-15':Object.freeze({stress:9,note:'new snapshot'}),'2026-11-17':{}},attacks:[],_revision:8};
markers=new Map();
index={sorted:[{id:'replacement-a'},{id:'replacement-b'}],dates:new Set(['2026-11-18']),complaints:new Set()};
assert.equal(view.dayEntry('2026-11-15'),db.days['2026-11-15'],'snapshot replacement must not retain the previous database');
assert.equal(view.dayEntry('2026-11-15').stress,9);
assert.equal(month.dayRecorded('2026-11-17'),true,'day predicate resolves current database even if a caller retains it');
assert.equal(view.calendarMarkers('2026-11').attacks,index.dates);
assert.equal(view.calendarMarkers('2026-11').dayRecorded('2026-11-14'),false,'new reads do not retain cleared month cache');
assert.equal(view.attackRows().all,index.sorted);
assert.equal(view.attackRows().total,2);
assert.equal(db._revision,8);

// Execute the real main adapters and attack-list renderer, not a parallel implementation.
const nodes=new Map();
const $=id=>{if(!nodes.has(id))nodes.set(id,{innerHTML:'',textContent:'',hidden:false,disabled:false});return nodes.get(id);};
const attack=(id,start)=>({id,start,pain:5,hours:1,onset:[],orte:[],characters:[],sym:[],meds:[]});
Object.assign(ctx,{$,db:{days:{},attacks:[],_revision:1},fullSnapshotLoaded:false,
 monthMarkerCache:new Map(),partialAttackList:[attack('partial','2026-11-15T10:00')],partialAttackTotal:21,page:2,
 attackView:()=>({sorted:Array.from({length:12},(_,i)=>attack('full-'+i,'2026-11-14T10:00')),dates:new Set(),complaints:new Set()}),
 updateOngoing:()=>{},renderCalendar:()=>{},fdt:()=> 'synthetic date',esc:v=>String(v),medStr:()=>'',progressView:()=>'',
 canEnd:()=>false,editable:()=>false});
const run=s=>vm.runInContext(s,ctx);
run(read('js/entry-drafts.js'));
run(read('js/clinical-details.js'));
run(main.match(/^const dayDraft=.*;$/m)[0]);
run("dayDraft.select('2026-11-15',{note:'active'})");
run(main.slice(main.indexOf('const dflt='),main.indexOf('function copy(')));
run(main.match(/^const painLabel=.*;$/m)[0]);
run(main.slice(main.indexOf('function alist(){'),main.indexOf("$('#pgPrev').onclick")));
run('alist()');
assert.match($('#pgInfo').textContent,/Seite 3 von 3/);
assert.equal(($('#alist').innerHTML.match(/class="card"/g)||[]).length,1,'partial page 3 must retain its server row');
assert.equal($('#pgNext').disabled,true);
assert.equal($('#pgPrev').disabled,false);
ctx.fullSnapshotLoaded=true;
run('alist()');
assert.equal(ctx.page,1,'full data clamps the selected page as before');
assert.match($('#pgInfo').textContent,/Seite 2 von 2/);
assert.equal(($('#alist').innerHTML.match(/class="card"/g)||[]).length,2);
ctx.db={days:{'2026-11-15':{note:'replacement'}},attacks:[],_revision:9};
run("dayDraft.select('2026-11-15',{note:'new selected draft'})");
assert.equal(run("getDay('2026-11-15').note"),'replacement');
assert.equal(run('diaryRead.currentDay().note'),'new selected draft');
const controller=read('lib/Controller/PageController.php');
assert.ok(controller.indexOf("'diary-read-model'")<controller.indexOf("'main'"));
console.log('DiaryReadModelTest: lazy factory, zero/empty values, live drafts/snapshots/caches, partial/full rows and real list pagination passed');
