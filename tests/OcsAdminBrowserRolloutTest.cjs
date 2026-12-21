/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');

const src=fs.readFileSync(path.join(__dirname,'../js/api-client.js'),'utf8');
const contract=fs.readFileSync(path.join(__dirname,'../js/ocs-routes.js'),'utf8');
const php=fs.readFileSync(path.join(__dirname,'../lib/Controller/PageController.php'),'utf8');
const template=fs.readFileSync(path.join(__dirname,'../templates/main.php'),'utf8');
assert.match(php,/ocs_write_browser_default/);
assert.match(php,/ocs_write_browser_route/);
assert.match(php,/ocsWriteRollout->allows\(\$route\)/);
assert.match(template,/data-ocs-write-default-route=/);
const calls={legacy:[],ocs:[]};
let route='';
let routes='';
const window={
 OC:{requestToken:'synthetic-token'},
 KSTOcsTransport:{request:async(a,body,ka,opts)=>{
  calls.ocs.push({a,body,ka,opts});
  return {ok:true,status:200,j:{transport:'ocs'}};
 }},
};
const document={
 getElementById:id=>id==='app-content'?{dataset:{ocsWriteDefaultRoute:route,ocsWriteDefaultRoutes:routes}}:null,
 querySelector:()=>({content:'synthetic-token'}),
};
const ctx=vm.createContext({
 window,document,OC:{generateUrl:p=>'/index.php'+p},
 fetch:async(url,opts)=>{
  calls.legacy.push({url,opts});
  return {ok:true,status:200,json:async()=>({transport:'legacy'})};
 },
});
vm.runInContext(contract,ctx);
vm.runInContext(src,ctx);
const call=async(a,body)=>vm.runInContext('api('+JSON.stringify(a)+','+JSON.stringify(body)+')',ctx);
(async()=>{
 const writes=['save','save-entry','preferences',
  'emotions','emotions/delete','emotions/restore'];
 assert.equal((await call('preferences',{synthetic:true})).j.transport,'legacy');
 // Each administrator-supplied exact route switches only itself.
 for(const chosen of writes){
  route=chosen;
  assert.equal((await call(chosen,{synthetic:true})).j.transport,'ocs',chosen);
  for(const other of writes.filter(p=>p!==chosen))
   assert.equal((await call(other,{synthetic:true})).j.transport,'legacy',chosen+' must not switch '+other);
 }
 // Multi-route mode must use only the exact server-rendered allowlist.
 route='';
 routes='preferences,emotions,emotions/delete';
 for(const chosen of writes){
  const expected=['preferences','emotions','emotions/delete'].includes(chosen)?'ocs':'legacy';
  assert.equal((await call(chosen,{synthetic:true})).j.transport,expected,
   'Multi-route server choice: '+chosen);
 }
 routes='';
 assert.equal((await call('emotions',{synthetic:true})).j.transport,'legacy',
  'Empty server route list must fail closed');
 assert.equal(calls.ocs.length,writes.length+3);
 assert.ok(calls.ocs.every(x=>x.opts.token==='synthetic-token'));
 for(const invalid of ['save?retry=1','../save','garmin/import','emotions/delete?x=1','load','']){
  route=invalid;
  for(const chosen of writes)
   assert.equal((await call(chosen,{synthetic:true})).j.transport,'legacy',invalid);
 }
 route='';
 assert.equal((await call('save-entry',{synthetic:true})).j.transport,'legacy',
  'Cleared server-rendered route must return to Legacy');
 // A failed OCS write must never be replayed via Legacy.
 route='save-entry';
 window.KSTOcsTransport.request=async()=>({ok:false,status:409,j:{error:'revision_conflict'}});
 const prior=calls.legacy.length;
 const failure=await call('save-entry',{synthetic:true});
 assert.equal(failure.ok,false);
 assert.equal(failure.status,409);
 assert.equal(failure.j.error,'revision_conflict');
 assert.equal(calls.legacy.length,prior);
 console.log('OcsAdminBrowserRolloutTest: 6 single-route + 3 multi-route checks, exact allowlist, default-off and no POST retry passed');
})().catch(e=>{console.error(e);process.exitCode=1});
