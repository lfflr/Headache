/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const main=fs.readFileSync(__dirname+'/../js/main.js','utf8');
const begin=main.indexOf("$('#garminHistoryFetch').onclick=async()=>{");
const end=main.indexOf('\nlet toastTimer=',begin);
assert.ok(begin>=0 && end>begin,'find production historical import handler');
const handler=main.slice(begin,end);
const clone=value=>JSON.parse(JSON.stringify(value));
const addD=(date,count)=>{const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+count);return d.toISOString().slice(0,10)};
async function run({hydrate=true,failFetch=0,failSave=0,from='2026-11-10',to='2026-11-10'}={}){
 const elements=new Map(),events=[],calls=[];
 const $=key=>{if(!elements.has(key))elements.set(key,{value:'',textContent:'',disabled:false});return elements.get(key)};
 $('#garminFrom').value=from;$('#garminTo').value=to;
 const days={'2026-11-10':{note:'manual text',garmin:{sleep:6,source:'manual'}}};
 const db={days:clone(days),attacks:[],garminHistory:{'2026-11-10':{sleep:6.5,steps:7}},_revision:7};
 let saveCalls=0;
 const api=async(name,body)=>{
  assert.equal(name,'garmin/import-range');calls.push(body);
  if(failFetch===calls.length)return {ok:false,j:{error:'remote failure'}};
  return {ok:true,j:{importedAt:'2026-11-18T07:00:00Z',items:body.from==='2026-11-10'?
   {'2026-11-10':{sleep:7.25,stress:0,steps:0,sleepStartAt:1794261600,sleepEndAt:1794287700}}:
   {[body.from]:{stress:20}}}};
 };
 const context=vm.createContext({$,db,api,Date,Math,Object,Error,window:{},
  ymd:()=> '2026-11-18',addD,toast:()=>{},dayDraft:{date:'2026-11-10'},
  ensureFullSnapshot:async()=>{events.push('hydrate');return hydrate},
  persist:()=>events.push('persist'),saves:{cancelTimer:()=>events.push('cancel')},
  sendSave:async()=>{events.push('save');saveCalls++;return saveCalls!==failSave},
  loadGarminStatus:async()=>events.push('status'),fillDay:()=>events.push('fill')});
 vm.runInContext(fs.readFileSync(__dirname+'/../js/garmin-analysis.js','utf8'),context);
 vm.runInContext(handler,context);
 await $('#garminHistoryFetch').onclick();
 return {db,days,events,calls,status:$('#garminHistoryStatus').textContent,disabled:$('#garminHistoryFetch').disabled};
}
(async()=>{
 const ok=await run();
 assert.deepEqual(ok.events,['hydrate','persist','cancel','save','status','fill']);
 assert.deepEqual(ok.db.days,ok.days,'historical import must not rewrite manual diary days');
 assert.equal(ok.db.garminHistory['2026-11-10'].sleep,7.25,'retrospective corrected sleep');
 assert.equal(ok.db.garminHistory['2026-11-10'].stress,0,'real zero');
 assert.equal(ok.db.garminHistory['2026-11-10'].steps,0,'real zero replaces earlier steps');
 assert.equal(ok.db.garminHistory['2026-11-10'].sleepStartAt,1794261600);
 assert.equal(ok.db.garminHistory['2026-11-10'].sleepEndAt,1794287700);
 assert.match(ok.status,/Abgeschlossen/);
 assert.equal(ok.disabled,false);
 const noHydration=await run({hydrate:false});
 assert.deepEqual(noHydration.events,['hydrate'],'no request or write without full hydration');
 assert.equal(noHydration.calls.length,0);
 assert.deepEqual(noHydration.db.garminHistory['2026-11-10'],{sleep:6.5,steps:7});
 assert.match(noHydration.status,/nicht gestartet/);
 const failedFetch=await run({failFetch:1});
 assert.deepEqual(failedFetch.events,['hydrate'],'failed response must not queue save');
 const failedSave=await run({failSave:1});
 assert.deepEqual(failedSave.events,['hydrate','persist','cancel','save'],'failed persistence must not claim success');
 assert.match(failedSave.status,/Import unterbrochen/);
 const chunks=await run({from:'2026-10-20',to:'2026-11-18'});
 assert.equal(chunks.calls.length,2,'30-day range must use two bounded requests');
 assert.deepEqual(JSON.parse(JSON.stringify(chunks.calls)),[
  {from:'2026-10-20',to:'2026-11-16'},
  {from:'2026-11-17',to:'2026-11-18'}]);
 assert.equal(chunks.events.filter(x=>x==='save').length,2,'persist each 28-day block');
 const secondFailure=await run({from:'2026-10-20',to:'2026-11-18',failFetch:2});
 assert.equal(secondFailure.events.filter(x=>x==='save').length,1,'first completed block persists before later fetch failure');
 assert.match(secondFailure.status,/Import unterbrochen nach 28 Tagen/);
 console.log('GarminHistoryImportFlowTest: hydration, field corrections, zeros, chunking and failure handling passed');
})().catch(e=>{console.error(e);process.exitCode=1});
