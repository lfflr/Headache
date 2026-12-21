/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const main=fs.readFileSync(__dirname+'/../js/main.js','utf8');
const begin=main.indexOf("$('#backupJson').onclick=async()=>{");
const end=main.indexOf("\n};",begin);
assert.ok(begin>=0&&end>begin,'find actual asynchronous JSON backup handler');
const handler=main.slice(begin,end+3);
async function run(hydrate){
 const link={clicks:0,remove(){},click(){this.clicks++;}},events=[],urls=[];
 const db={days:{'2026-11-18':{note:'Manual'}},garminHistory:{'2026-11-18':{sleep:7.5,steps:0}},
  attacks:[],legacy:[],_revision:12};
 const button={};const $=()=>button;
 const context=vm.createContext({$,db,JSON,window:{},sessionCurrent:()=>true,Blob:class {constructor(v){this.value=v;}},
  URL:{createObjectURL:v=>{urls.push(v.value.join(''));return 'blob:test';},revokeObjectURL:()=>{}},
  document:{createElement:()=>link,body:{appendChild:()=>{}}},setTimeout:()=>{},
  ymd:()=> '2026-11-18',Date,
  toast:m=>events.push(m),ensureFullSnapshot:async()=>hydrate});
 vm.runInContext(handler,context);
 await $('#backupJson').onclick();
 return {link,events,urls};
}
(async()=>{
 const no=await run(false);assert.equal(no.link.clicks,0,'no partial backup after hydration failure');
 assert.equal(no.urls.length,0);
 const yes=await run(true);assert.equal(yes.link.clicks,1,'full backup offered');
 const backup=JSON.parse(yes.urls[0]);
 assert.equal(backup.days['2026-11-18'].note,'Manual');
 assert.equal(backup.garminHistory['2026-11-18'].sleep,7.5);
 assert.equal(backup.garminHistory['2026-11-18'].steps,0,'zero preserved in canonical Garmin history');
 console.log('BackupExportHydrationTest: partial export rejected, full diary and Garmin JSON backup passed');
})().catch(err=>{console.error(err);process.exitCode=1});
