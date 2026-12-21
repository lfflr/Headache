/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {setup,translate}=require('./save-queue.test.cjs');
const read=p=>fs.readFileSync(__dirname+'/../'+p,'utf8');
const copy=value=>JSON.parse(JSON.stringify(value));
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}}

async function moduleTests(){
 const ctx={window:{}};vm.runInNewContext(read('js/save-coordinator.js'),ctx);
 let db={days:{a:{note:'A'},b:{note:'B'}},attacks:[],_revision:40},full=true,enabled=false;
 const calls=[],timers=new Map(),state=new Map(),status=[],notices=[],toast=[];
 let clock=0,invalidations=0,active=0,maxActive=0;
 const create=()=>ctx.window.KSTSaveCoordinator.create({getDatabase:()=>db,hasFullSnapshot:()=>full,
  api:(route,payload,write)=>{const wait=deferred();calls.push({route,payload:copy(payload),write,wait});active++;maxActive=Math.max(maxActive,active);return wait.promise.finally(()=>active--)},
  t:translate,setStatus:s=>status.push(s),toast:s=>toast.push(s),onRejectedChange:n=>notices.push(n),
  onEntryState:(section,id,value)=>state.set(section+'|'+id,value),
  onInvalidateAttacks:()=>invalidations++,isSyncEnabled:()=>enabled,syncAll:()=>{throw Error('sync disabled')},
  setTimeout:(fn,ms)=>{timers.set(++clock,{fn,ms});return clock},clearTimeout:id=>timers.delete(id)});
 const saves=create(),independent=create();
 assert.ok(Object.isFrozen(saves));assert.ok(Object.isFrozen(ctx.window.KSTSaveCoordinator));
 assert.equal(saves.isBusy,false);assert.equal(saves.revision,0);assert.equal(saves.pendingCount,0);
 saves.persist('days','a');saves.persist('days','b');
 assert.equal(state.get('days|a'),'pending');
 assert.equal(timers.size,1,'debounce replaces prior timer');assert.equal([...timers.values()][0].ms,900);
 const first=saves.sendSave(),sameWork=saves.sendSave();assert.equal(calls.length,1,'parallel calls start one request');
 assert.equal(state.get('days|a'),'saving');
 assert.equal(state.get('days|b'),'pending');
 assert.equal(saves.isSaving,true);assert.equal(saves.hasRequest,true);assert.equal(saves.hasTimer,false);
 db.days.a={note:'new A'};saves.persist('days','a');
 calls[0].wait.resolve({ok:true,j:{revision:41}});assert.equal(await first,false);assert.equal(await sameWork,false);
 assert.equal(state.get('days|a'),'pending','old acknowledgement never marks a newer draft as saved');
 assert.equal(saves.pendingCount,2,'old acknowledgement must not clear a newer edit of the same key');
 assert.equal(db._revision,41);assert.equal(calls[0].payload.value.note,'A');
 const second=saves.sendSave();assert.equal(calls[1].payload.id,'b','earlier change of other key saves first');
 assert.equal(calls[1].payload._revision,41);calls[1].wait.resolve({ok:true,j:{revision:42}});assert.equal(await second,false);
 const third=saves.sendSave();assert.equal(calls[2].payload.id,'a');assert.equal(calls[2].payload.value.note,'new A');
 const manual=saves.flushEntry('days','a');
 assert.equal(calls.length,3,'manual flush joins the in-flight autosave without queueing another write');
 assert.equal(calls[2].payload._revision,42);calls[2].wait.resolve({ok:true,j:{revision:43}});assert.equal(await third,true);
 assert.equal(await manual,true);assert.equal(state.get('days|a'),'saved');
 assert.equal(await saves.flushEntry('days','a'),true);assert.equal(calls.length,3);
 assert.equal(maxActive,1);assert.equal(saves.isBusy,false);assert.equal(timers.size,0);
 assert.ok(calls.every(call=>call.write===true),'all saves retain the explicit write/CSRF flag');
 assert.equal(independent.revision,0);assert.equal(independent.pendingCount,0);

 // Full-snapshot acknowledgement preserves edits made while that request is pending.
 saves.persist();assert.equal(invalidations,1);
 const fullSave=saves.sendSave();assert.equal(calls[3].route,'save');
 db.days.b={note:'typed during snapshot save'};saves.persist('days','b');
 calls[3].wait.resolve({ok:true,j:{revision:44}});assert.equal(await fullSave,false);
 assert.equal(saves.pendingCount,1);assert.equal(calls[3].payload.days.b.note,'B');
 const newer=saves.sendSave();assert.equal(calls[4].route,'save-entry');
 assert.equal(calls[4].payload.value.note,'typed during snapshot save');
 calls[4].wait.resolve({ok:true,j:{revision:45}});assert.equal(await newer,true);

 // Rejected network promises release task/request ownership and permit an explicit retry.
 saves.persist('days','a');const failed=saves.sendSave();calls[5].wait.reject(Error('synthetic network failure'));
 await assert.rejects(failed,/synthetic network failure/);
 assert.equal(state.get('days|a'),'failed');
 assert.equal(saves.isSaving,false);assert.equal(saves.hasRequest,false);assert.equal(saves.dirty,true);
 assert.equal(saves.pendingCount,1);assert.equal(db._revision,45);
 const retry=saves.sendSave();calls[6].wait.resolve({ok:true,j:{revision:46}});assert.equal(await retry,true);

 // Read current database/fullness at invocation rather than capturing an old snapshot.
 db={days:{a:{note:'replacement database'}},attacks:[],_revision:70};full=false;
 saves.persist('days','a');saves.markFullSave();saves.cancelTimer();
 assert.equal(timers.size,0);assert.equal(await saves.sendSave(),false);
 assert.equal(calls.length,7,'partial database cannot be sent as full payload');
 full=true;const complete=saves.sendSave();assert.equal(calls[7].payload.days.a.note,'replacement database');
 assert.equal(calls[7].payload._revision,70);calls[7].wait.resolve({ok:true,j:{revision:71}});assert.equal(await complete,true);
 assert.equal(saves.isBusy,false);assert.equal(saves.rejectedCount,0);

 // Park latest locked input, keep it detached and preserve ordinary conflicts for retry.
 saves.persist('days','a');const locked=saves.sendSave();db.days.a.note='latest unsaved input';saves.persist('days','a');
 calls[8].wait.resolve({ok:false,status:409,j:{error:'day_locked'}});assert.equal(await locked,false);
 assert.equal(state.get('days|a'),'locked');
 assert.equal(saves.rejectedCount,1);assert.equal(saves.pendingCount,0);
 // Preserve the existing local revision rule: the later input stays dirty until
 // a subsequent drain observes that the locked entry has been parked.
 assert.equal(saves.dirty,true);assert.equal(await saves.sendSave(),true);
 assert.equal(saves.dirty,false);assert.equal(calls.length,9);
 db={days:{a:{note:'server replacement'}},attacks:[],_revision:72};
 assert.equal(saves.rejectedDrafts().entries[0].value.note,'latest unsaved input');assert.deepEqual(notices,[1]);
 saves.persist('days','a');const conflict=saves.sendSave();calls[9].wait.resolve({ok:false,status:409,j:{}});
 assert.equal(await conflict,false);assert.equal(saves.pendingCount,1);assert.equal(saves.rejectedCount,1);
 const recovered=saves.sendSave();calls[10].wait.resolve({ok:true,j:{revision:73}});assert.equal(await recovered,true);
 assert.equal(independent.rejectedCount,0);assert.equal(saves.isBusy,false);
}

async function localizedMessages(){
 const ctx={window:{}};vm.runInNewContext(read('js/save-coordinator.js'),ctx);
 const db={days:{a:{note:'unchanged payload'},b:{note:'second entry'}},attacks:[],_revision:7};
 let reply={ok:false,status:503,j:{}};
 const requests=[],statuses=[],toasts=[],translations=[];
 const catalog={
  'Speichern fehlgeschlagen (HTTP {status})':'{status}: write failed',
  'Speicherkonflikt: Daten in anderer Sitzung geändert. Bitte JSON sichern und neu laden.':'Conflict: preserve your draft',
  'Speicherkonflikt – bitte Seite neu laden':'Reload after conflict',
  'Sitzung/CSRF: Seite neu laden':'Refresh the session',
  'Eintrag gesperrt – Eingaben nicht gespeichert':'Locked: not saved',
  'Gespeichert {time} · gesperrte Eingaben wurden nicht gespeichert':'Locked drafts remain; saved at {time}',
 };
 const saves=ctx.window.KSTSaveCoordinator.create({getDatabase:()=>db,hasFullSnapshot:()=>true,
  api:async(route,payload)=>{requests.push({route,payload:copy(payload)});return reply},
  t:(app,text,parameters)=>{translations.push({app,text,parameters});return translate(app,catalog[text]??text,parameters)},
  setStatus:s=>statuses.push(s),toast:s=>toasts.push(s),onRejectedChange:()=>{},onInvalidateAttacks:()=>{},
  isSyncEnabled:()=>false,syncAll:()=>{throw Error('sync disabled')},setTimeout:()=>1,clearTimeout:()=>{}});
 saves.persist('days','a');assert.equal(await saves.sendSave(),false);
 assert.equal(statuses.at(-1),'503: write failed');assert.equal(toasts.at(-1),'503: write failed');
 assert.equal(saves.pendingCount,1);assert.equal(db._revision,7);
 reply={ok:false,status:409,j:{error:'revision_conflict'}};assert.equal(await saves.sendSave(),false);
 assert.equal(statuses.at(-1),'Conflict: preserve your draft');assert.equal(toasts.at(-1),'Reload after conflict');
 assert.equal(saves.pendingCount,1);assert.equal(saves.rejectedCount,1);
 for(const status of [401,403]){
  reply={ok:false,status,j:{}};assert.equal(await saves.sendSave(),false);
  assert.equal(statuses.at(-1),status+': write failed');assert.equal(toasts.at(-1),'Refresh the session');
 }
 reply={ok:false,status:409,j:{error:'day_locked'}};assert.equal(await saves.sendSave(),false);
 assert.equal(toasts.at(-1),'Locked: not saved');assert.equal(saves.rejectedCount,1);
 assert.equal(saves.rejectedDrafts().entries[0].value.note,'unchanged payload');
 saves.persist('days','b');reply={ok:true,j:{revision:8}};assert.equal(await saves.sendSave(),true);
 assert.match(statuses.at(-1),/^Locked drafts remain; saved at \d{2}:\d{2}$/);
 assert.ok(translations.every(call=>call.app==='headache'));
 assert.ok(translations.some(call=>call.parameters?.status===503));
 assert.ok(translations.some(call=>typeof call.parameters?.time==='string'));
 assert.ok(requests.every(call=>call.route==='save-entry'&&call.payload.section==='days'));
 assert.equal(requests[0].payload.value.note,'unchanged payload');assert.equal(db._revision,8);
}

async function actualMainIntegration(){
 // Execute the real main adapters, save coordinator and full-snapshot function together.
 const fixture=setup(),{queue}=fixture,saveReply=deferred(),loadReply=deferred(),loadStarted=deferred();
 fixture.window.t=(app,text,parameters)=>translate(app,{
  '{days} Tageseinträge und {attacks} Attacken geladen':'{attacks} attacks loaded, {days} days',
  'Zwischenzeitliche Änderungen – bitte erneut öffnen':'New edits: please reopen',
 }[text]??text,parameters);
 const requests=[];fixture.setApi((route,payload)=>{
  requests.push({route,payload:payload===undefined?null:copy(payload)});
  if(route==='load'){loadStarted.resolve();return loadReply.promise}
  return saveReply.promise;
 });
 queue.edit('2026-11-09','before hydration');queue.persist('days','2026-11-09');
 const hydration=queue.ensureFullSnapshot();assert.deepEqual(requests.map(x=>x.route),['save-entry']);
 saveReply.resolve({ok:true,j:{revision:1}});await loadStarted.promise;
 assert.deepEqual(requests.map(x=>x.route),['save-entry','load'],'save drains before loading');
 queue.edit('2026-11-09','typed during hydration');queue.persist('days','2026-11-09');
 loadReply.resolve({ok:true,j:{days:{'2026-11-09':{note:'old server snapshot'}},attacks:[],_revision:1}});
 assert.equal(await hydration,false,'revision change rejects late hydration');
 assert.ok(fixture.toasts.includes('New edits: please reopen'));
 assert.equal(queue.getDatabase().days['2026-11-09'].note,'typed during hydration');
 const background=setup();
 background.queue.persist('days','2026-11-09');background.document.hidden=true;
 background.handlers['kst:before-suspend']();await background.queue.sendSave();
 assert.equal(background.calls.length,1,'visibility event starts one save and concurrent send joins it');
 assert.equal(background.queue.getDirty(),false);
 assert.equal(queue.getDirty(),true);assert.equal(queue.getPending(),1);
 fixture.setApi(async route=>route==='load'
  ?{ok:true,j:{days:{'2026-11-09':{note:'typed during hydration'}},attacks:[],_revision:2}}
  :{ok:true,j:{revision:2}});
 assert.equal(await queue.ensureFullSnapshot(),true,'retry saves latest input before accepting a new snapshot');
 assert.equal(queue.getDirty(),false);assert.equal(queue.getDatabase()._revision,2);
 assert.equal(fixture.sv.textContent,'0 attacks loaded, 1 days','whole count message can reorder both parameters');
 assert.equal(queue.getDatabase().days['2026-11-09'].note,'typed during hydration');
 const controller=read('lib/Controller/PageController.php');
 assert.ok(controller.indexOf("'save-coordinator'")<controller.indexOf("'main'"));
}

async function targetedAcknowledgement(){
 const ctx={window:{}};vm.runInNewContext(read('js/save-coordinator.js'),ctx);
 const db={days:{day:{note:'pending'}},attacks:[{id:'attack',pain:5}],_revision:1};
 let fail=null;const calls=[];
 const saves=ctx.window.KSTSaveCoordinator.create({getDatabase:()=>db,hasFullSnapshot:()=>true,
  api:async(route,payload)=>{calls.push(copy(payload));return fail?{ok:false,status:409,j:{error:fail}}:{ok:true,j:{revision:++db._revision}}},
  setStatus:()=>{},toast:()=>{},onInvalidateAttacks:()=>{},onRejectedChange:()=>{},isSyncEnabled:()=>false,
  syncAll:()=>{},setTimeout:()=>1,clearTimeout:()=>{},t:translate});
 saves.persist('days','day');assert.equal(await saves.saveEntry('attacks','attack'),true);
 assert.deepEqual(calls.map(c=>c.section),['days','attacks'],'earlier day saves drain through the same queue');
 assert.deepEqual(calls.map(c=>c._revision),[1,2]);
 fail='revision_conflict';assert.equal(await saves.saveEntry('attacks','attack'),false);
 assert.equal(saves.pendingCount,1,'revision conflict retains pending attack');
 fail=null;assert.equal(await saves.saveEntry('attacks','attack'),true);
 fail='attack_locked';assert.equal(await saves.saveEntry('attacks','attack'),false);
 assert.equal(saves.rejectedDrafts().entries[0].id,'attack','locked draft remains downloadable');
 fail=null;assert.equal(await saves.saveEntry('attacks','attack'),true);assert.equal(saves.rejectedCount,0);
}

(async()=>{await moduleTests();await targetedAcknowledgement();await localizedMessages();await actualMainIntegration();console.log('SaveCoordinatorTest: queue, retries, locks/conflicts, hydration and translated messages with named parameters passed')})().catch(error=>{console.error(error);process.exitCode=1});
