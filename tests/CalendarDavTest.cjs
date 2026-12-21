/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
const assert=require('node:assert/strict');
require('../js/calendar-dav.js');
global.OC={requestToken:'synthetic',webroot:'/cloud'};
global.document={querySelector:()=>null};
const uid='headache-attack-'+'a'.repeat(64)+'@nextcloud';
const name='headache-sync-'+'b'.repeat(48)+'.ics';
const ics='BEGIN:VEVENT\r\nUID:'+uid+'\r\nSUMMARY:Test\r\nEND:VEVENT\r\n';
const base={user:'one',calendar:'diary',items:{[name]:{uid,ics}},obsolete:{}};
const remove={...base,items:{},obsolete:{[name]:uid}};
async function run(plan,old,tag='"one"',active=true,status=204){
 const requests=[];
 global.fetch=async(path,opts)=>{
  assert.equal(path,'/cloud/remote.php/dav/calendars/one/diary/'+name);
  if(opts.method==='GET')return {status:old?200:404,ok:!!old,text:async()=>old,headers:{get:()=>tag}};
  requests.push(opts);
  return {ok:status===204,status};
 };
 await HeadacheDav.sync(plan,()=>active,()=>{});
 return requests;
}
(async()=>{
 assert.equal((await run(base,null))[0].headers['If-None-Match'],'*');
 assert.equal((await run(base,ics)).length,0);
 assert.equal((await run(base,ics+'X:1'))[0].headers['If-Match'],'"one"');
 assert.equal((await run(remove,ics))[0].method,'DELETE');
 assert.equal((await run(remove,null)).length,0);
 await assert.rejects(run(remove,ics+'UID:other'),/Fremder/);
 await assert.rejects(run(base,ics.replace(uid,'foreign')),/Fremder/);
 await assert.rejects(run(remove,ics,null),/version/);
 await assert.rejects(run(remove,ics,'"one"',false),/unterbrochen/);
 await assert.rejects(run(remove,ics,'"one"',true,412),/412/);
 await assert.rejects(run({...base,calendar:'..'},null),/Kalenderpfad/);
})().catch(err=>{console.error(err);process.exitCode=1});
