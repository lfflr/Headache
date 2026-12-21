/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const main = fs.readFileSync(__dirname + '/../js/main.js', 'utf8');
const start = main.indexOf("$('#garminFetch').onclick=async()=>{");
const stop = main.indexOf("$('#garminHistoryFetch').onclick=async()=>{", start);
assert.ok(start >= 0 && stop > start, 'Find actual production Garmin day-import handler');
const handler = main.slice(start, stop);
const copy = x => JSON.parse(JSON.stringify(x));

async function scenario({hydrate=true, fetchOk=true, saveOk=true, existingDay=true}={}) {
 const elements = new Map();
 const $ = key => {
  if (!elements.has(key)) elements.set(key,{value:'',textContent:'',disabled:false});
  return elements.get(key);
 };
 const originalDays={'2026-11-17':{note:'unchanged',garmin:{sleep:6.1,source:'manual'}}};
 const db={days:existingDay?copy(originalDays):{},attacks:[],garminHistory:{},_revision:3};
 const draft = {date:'2026-11-17',value:{garmin:{sleep:6.1,source:'manual'}},
  applyHistory(history){this.value.garmin={...this.value.garmin,...history}}};
 const events=[],apiCalls=[];
 const api = async (endpoint,body)=>{
  apiCalls.push(endpoint);
  if(endpoint==='garmin/import')return fetchOk
   ?{ok:true,j:{sleep:7.5,stress:0,steps:0,sleepStartAt:1794866400,sleepEndAt:1794893400,importedAt:'2026-11-17T12:00:00Z'}}
   :{ok:false,j:{error:'failed',stage:'sleep'}};
  throw Error('Unexpected API endpoint '+endpoint);
 };
 const ctx=vm.createContext({
  $,db,dayDraft:draft,api,fd:date=>date,
  ensureFullSnapshot:async()=>{events.push('hydrate');return hydrate;},
  persist:()=>{events.push('queue');},
  saves:{cancelTimer:()=>events.push('cancel')},
  sendSave:async()=>{events.push('save');return saveOk;},
  loadGarminStatus:async()=>events.push('status'),
  window:{},
 });
 vm.runInContext(fs.readFileSync(__dirname + '/../js/garmin-analysis.js', 'utf8'),ctx);
 vm.runInContext(handler,ctx);
 await $('#garminFetch').onclick();
 return {db,draft,events,apiCalls,status:$('#garminStatus').textContent,button:$('#garminFetch'),originalDays};
}

(async()=>{
 const success=await scenario();
 assert.deepEqual(success.db.days,success.originalDays,'Garmin import must not create or rewrite a day');
 assert.equal(success.db.garminHistory['2026-11-17'].sleep,7.5);
 assert.equal(success.db.garminHistory['2026-11-17'].stress,0,'real zero survives');
 assert.equal(success.db.garminHistory['2026-11-17'].steps,0,'real zero steps survive');
 assert.equal(success.db.garminHistory['2026-11-17'].sleepStartAt,1794866400);
 assert.equal(success.db.garminHistory['2026-11-17'].sleepEndAt,1794893400);
 assert.deepEqual(success.events,['hydrate','queue','cancel','save','status']);
 assert.match(success.status,/dauerhaft gespeichert/);
 assert.equal(success.button.disabled,false,'button reenabled');
 const blocked=await scenario({hydrate:false});
 assert.deepEqual(blocked.apiCalls,[],'no remote import until full snapshot is available');
 assert.deepEqual(blocked.events,['hydrate']);
 assert.deepEqual(blocked.db.garminHistory,{});
 const failedFetch=await scenario({fetchOk:false});
 assert.deepEqual(failedFetch.events,['hydrate'],'failed Garmin API call must not queue save');
 assert.equal(Object.keys(failedFetch.db.garminHistory).length,0);
 const failedSave=await scenario({saveOk:false});
 assert.deepEqual(failedSave.events,['hydrate','queue','cancel','save']);
 assert.doesNotMatch(failedSave.status,/dauerhaft gespeichert/,'must not claim success after failed persistence');
 assert.match(failedSave.status,/Speichern fehlgeschlagen/);
 const garminOnly=await scenario({existingDay:false});
 assert.deepEqual(garminOnly.db.days,{},'Garmin-only import may not create a journal entry');
 assert.equal(garminOnly.db.garminHistory['2026-11-17'].sleep,7.5);
 console.log('GarminDayImportFlowTest: actual handler hydration, success, zeros, no day duplication, remote failure and failed save passed');
})().catch(error=>{console.error(error);process.exitCode=1});
