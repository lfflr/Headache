/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(__dirname+'/../js/emotion.js','utf8');
assert.match(source,/pendingEmotionSave\.fingerprint!==fingerprint/,'new payload must get new id');
assert.match(source,/payload\.entryId=pendingEmotionSave\.id/,'same payload reuses existing id');
assert.match(source,/pendingEmotionSave=null;\s*clearEmotionForm\(\);/,'successful save clears pending id');
const sent=[];
const elements=new Map();
const responses=new Map();
const owner='a'.repeat(64);
const context={
 Intl,
 window:{OC:{requestToken:'synthetic'},addEventListener:()=>{}},
 document:{getElementById:id=>{
  if(id==='app-content')return {dataset:{pageOwner:owner}};
  if(!elements.has(id))elements.set(id,{value:'all'});
  return elements.get(id);
 },querySelector:()=>({content:'synthetic'})},
 crypto:{getRandomValues:bytes=>{for(let i=0;i<bytes.length;i++)bytes[i]=i+1;return bytes}},
 OC:{generateUrl:s=>s},
 api:async (route,body)=>{
  if(body===undefined){
   assert.ok(responses.has(route),'Unexpected GET: '+route);
   return responses.get(route);
  }
  sent.push({route,body});return {ok:false,status:403,j:{error:'account_changed'}};
 },
 performance
};
vm.createContext(context);
const instrumented=source.replace(/\}\)\(\);\s*$/, 'window.__testEmotionRequest=request;window.__newEmotionId=newEmotionId;window.toBerlinInput=toBerlinInput;window.csvCell=csvCell;window.load=load;window.entries=()=>entries;renderHistory=()=>{};renderStats=()=>{};})();');
assert.notEqual(instrumented,source,'instrumentation hook found');
vm.runInContext(instrumented,context);
(async()=>{
 const id=context.window.__newEmotionId();
 assert.equal(id,'0102030405060708090a0b0c0d0e0f10');
 const localTime=context.window.toBerlinInput('2026-07-12T10:15:27Z');
 assert.equal(localTime,'2026-07-12T12:15');
 assert.equal(context.window.toBerlinInput('2026-01-12T10:15:27Z'),'2026-01-12T11:15');
 assert.match(source,/payload\.localTime=timeField\.value;\s*const fingerprint=JSON\.stringify\(payload\)/);
 const r=await context.window.__testEmotionRequest('emotions',{entryId:id,davor:'synthetic',localTime});
 assert.equal(r.ok,false);assert.equal(r.data.error,'account_changed');
 assert.equal(sent.length,1);
 assert.equal(sent[0].route,'emotions');
 assert.equal(sent[0].body.entryId,id);
 assert.equal(sent[0].body.davor,'synthetic');
 assert.equal(sent[0].body.localTime,localTime);
 const d=await context.window.__testEmotionRequest('emotions/delete',{id});
 assert.equal(d.ok,false);
 assert.equal(sent[1].route,'emotions/delete');
 assert.equal(sent[1].body.id,id);
 const edit=await context.window.__testEmotionRequest('emotions/edit',{edit:{id,version:owner}});
 assert.equal(edit.ok,false);
 assert.equal(sent[2].route,'emotions/edit');
 assert.equal(sent[2].body.edit.version,owner);

 const base='emotions';
 const response=data=>({ok:true,j:data});
 const saved={id,editVersion:'b'.repeat(64)};
 let resolveOld;
 responses.set(base+'?period=all&offset=0',new Promise(resolve=>{resolveOld=resolve;}));
 responses.set(base+'/stats?period=all',response({total:1}));
 const oldPage=context.window.load(false);
 responses.set(base+'?period=all&offset=0',response({entries:[saved]}));
 responses.set(base+'/stats?period=all',response({total:1}));
 await context.window.load(true);
 assert.equal(context.window.entries()[0]?.editVersion,saved.editVersion,'refresh must run during an older history request');
 resolveOld(response({entries:[{id,editVersion:owner}]}));
 await oldPage;
 assert.equal(context.window.entries().length,1,'an older response must be ignored');
 assert.equal(context.window.entries()[0].editVersion,saved.editVersion);

 const csvCell=context.window.csvCell;
 assert.equal(csvCell('synthetisch "zitiert"'),'"synthetisch ""zitiert"""');
 for(const prefix of ['', ' ', '\u00a0', '\ufeff']) {
  for(const marker of ['=', '+', '-', '@']){
   const cell=prefix+marker+'Testwert';
   assert.equal(csvCell(cell),'"'+ "'" + cell + '"');
  }
 }
 assert.equal(csvCell('\nTestwert'),'"'+ "'" + '\nTestwert"');
 console.log('EmotionWriteSafetyTest: shared dispatch, revisions after overlapping history reads and CSV cell protection passed');
})().catch(e=>{console.error(e);process.exitCode=1});
