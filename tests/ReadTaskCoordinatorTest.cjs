/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {translate}=require('./save-queue.test.cjs');
const read=p=>fs.readFileSync(__dirname+'/../'+p,'utf8');
const main=read('js/main.js');
const moduleSource=read('js/read-task-coordinator.js');
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}

async function moduleTests(){
 const ctx={window:{}};vm.runInNewContext(moduleSource,ctx);
 const create=ctx.window.KSTReadTaskCoordinator.create,coordinator=create();
 assert.ok(Object.isFrozen(coordinator));
 let starts=0;
 const day=deferred(),month=deferred(),other=deferred();
 const a=coordinator.run('day:2026-11-15',()=>{starts++;return day.promise;});
 assert.equal(starts,1,'loader starts immediately, preserving existing read timing');
 const b=coordinator.run('day:2026-11-15',()=>{throw Error('duplicate loader executed');});
 assert.equal(a,b,'same in-flight key shares exactly the same promise');
 const m=coordinator.run('month:2026-11',()=>{starts++;return month.promise;});
 const o=coordinator.run('day:2026-11-14',()=>{starts++;return other.promise;});
 assert.notEqual(a,m);assert.notEqual(a,o);assert.equal(starts,3);
 const payload={value:0};day.resolve(payload);month.resolve(false);other.resolve('other');
 assert.equal(await a,payload,'result object is not copied or reinterpreted');
 assert.equal(await b,payload);assert.equal(await m,false);assert.equal(await o,'other');
 let retries=0;
 const next=coordinator.run('day:2026-11-15',async()=>{retries++;return 'new';});
 assert.notEqual(next,a);assert.equal(await next,'new');assert.equal(retries,1,'completed success is not cached');
 assert.equal(await coordinator.run('month:2026-11',async()=>true),true,'false result is removed and can retry');
 const fail=deferred();
 const f1=coordinator.run('day:failure',()=>fail.promise);
 const f2=coordinator.run('day:failure',()=>{throw Error('duplicate failing loader executed');});
 assert.equal(f1,f2);fail.reject(Error('network failure'));
 await assert.rejects(f1,/network failure/);
 assert.equal(await coordinator.run('day:failure',async()=> 'recovered'),'recovered','rejected operation is removed');
 assert.throws(()=>coordinator.run('day:sync',()=>{throw Error('sync failure');}),/sync failure/);
 assert.equal(await coordinator.run('day:sync',async()=>true),true,'sync throw must not strand an entry');
 const independent=create(),hold=deferred();
 const firstInstance=coordinator.run('day:isolated',()=>hold.promise);
 assert.equal(await independent.run('day:isolated',async()=> 'separate'),'separate','instances must not share in-flight work');
 hold.resolve('first');assert.equal(await firstInstance,'first');
}

async function applicationTests(){
 const requests=new Map(),calls=[],waiters=[],toasts=[];
 const context=vm.createContext({window:{t:(app,text,parameters)=>translate(app,text==='Tageseintrag konnte nicht geladen werden'?'Entry could not be loaded':text,parameters)},db:{days:{},garminHistory:{},_revision:7},fullSnapshotLoaded:false,
 loadedDayKeys:new Set(),monthMarkerCache:new Map(),monthMarkers:null,
 flushBeforeRead:async()=>true,
 ensureFullSnapshot:async()=>{context.fallbacks++;return true;},fallbacks:0,
 toast:message=>toasts.push(message),
 persist:()=>{throw Error('read coordinator must not write');},
 api:path=>{
  calls.push(path);
  for(const w of waiters)if(calls.length>=w.n)w.resolve();
  assert.ok(requests.has(path),'unexpected request '+path);
  return requests.get(path).promise;
 }});
 vm.runInContext(moduleSource,context);
 vm.runInContext(main.match(/^const readTasks=.*;$/m)[0],context);
 vm.runInContext(main.slice(main.indexOf('async function fetchMonthMarkers('),main.indexOf('async function ensureFullSnapshot(')),context);
 const run=s=>vm.runInContext(s,context);
 const expectRequest=(path,n)=>{
  const d=deferred();requests.set(path,d);
  return {response:d,started:calls.length>=n?Promise.resolve():new Promise(resolve=>waiters.push({n,resolve}))};
 };
 const d=expectRequest('day/2026-11-15',1),m=expectRequest('month/2026-11',2);
 const d1=run("loadDayOnDemand('2026-11-15')"),d2=run("loadDayOnDemand('2026-11-15')");
 const m1=run("loadMonthMarkers('2026-11')"),m2=run("loadMonthMarkers('2026-11')");
 assert.equal(d1,d2);assert.equal(m1,m2);assert.notEqual(d1,m1);
 await Promise.all([d.started,m.started]);
 assert.deepEqual(calls,['day/2026-11-15','month/2026-11'],'actual wrappers issue one request per scope');
 d.response.resolve({ok:true,j:{date:'2026-11-15',entry:{stress:0,note:'synthetic'},garmin:{stress:0},_revision:7}});
 m.response.resolve({ok:true,j:{month:'2026-11',days:['2026-11-15'],attacks:['2026-11-14'],complaints:[],_revision:7}});
 assert.equal(await d1,true);assert.equal(await m1,true);
 assert.equal(context.db.days['2026-11-15'].stress,0);
 assert.equal(context.db.garminHistory['2026-11-15'].stress,0);
 assert.ok(context.loadedDayKeys.has('2026-11-15'));
 assert.ok(context.monthMarkerCache.get('2026-11').attacks.has('2026-11-14'));
 assert.equal(await run("loadDayOnDemand('2026-11-15')"),true);
 assert.equal(await run("loadMonthMarkers('2026-11')"),true);
 assert.equal(calls.length,2,'existing data caches remain owned by the original loaders');

 const failed=expectRequest('day/2026-11-14',3);
 const failure=run("loadDayOnDemand('2026-11-14')");await failed.started;
 failed.response.resolve({ok:false,j:{}});
 assert.equal(await failure,false);assert.equal(context.loadedDayKeys.has('2026-11-14'),false);
 assert.equal(toasts.length,1);assert.equal(toasts[0],'Entry could not be loaded');
 const retry=expectRequest('day/2026-11-14',4);
 const retried=run("loadDayOnDemand('2026-11-14')");await retry.started;
 retry.response.resolve({ok:true,j:{date:'2026-11-14',entry:null,_revision:7}});
 assert.equal(await retried,true);assert.ok(context.loadedDayKeys.has('2026-11-14'));
 assert.equal(context.db.days['2026-11-14'],undefined,'empty server day is not turned into a saved record');

 const stale=expectRequest('day/2026-11-13',5);
 const staleDay=run("loadDayOnDemand('2026-11-13')");await stale.started;
 context.db._revision=8;
 stale.response.resolve({ok:true,j:{date:'2026-11-13',entry:{note:'stale'},_revision:7}});
 assert.equal(await staleDay,true);assert.equal(context.fallbacks,1);
 assert.equal(context.db.days['2026-11-13'],undefined,'stale response must not merge');
 assert.equal(context.loadedDayKeys.has('2026-11-13'),false);
 const staleMonthRequest=expectRequest('month/2026-10',6);
 const staleMonth=run("loadMonthMarkers('2026-10')");await staleMonthRequest.started;
 staleMonthRequest.response.resolve({ok:true,j:{month:'2026-10',days:[],attacks:[],_revision:7}});
 assert.equal(await staleMonth,true);assert.equal(context.fallbacks,2);
 assert.equal(context.monthMarkerCache.has('2026-10'),false);

 context.fullSnapshotLoaded=true;
 assert.equal(await run("loadDayOnDemand('2026-10-01')"),true);
 assert.equal(await run("loadMonthMarkers('2026-09')"),true);
 assert.equal(calls.length,6,'full snapshot still bypasses narrow requests');
 assert.equal(context.db._revision,8);
 const controller=read('lib/Controller/PageController.php');
 assert.ok(controller.indexOf("'read-task-coordinator'")<controller.indexOf("'main'"));
}

(async()=>{await moduleTests();await applicationTests();console.log('ReadTaskCoordinatorTest: shared promises, scope isolation, settlement/retry, actual loaders, caches and revision safeguards passed');})().catch(error=>{console.error(error);process.exitCode=1;});
