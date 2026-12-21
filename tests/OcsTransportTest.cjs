/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert=require('node:assert/strict');
const transport=require('../js/ocs-transport.js');
const success=(data,status=200)=>({status,json:async()=>({ocs:{meta:{status:'ok',statuscode:200},data}})});
const failure=(data,status=409)=>({status,json:async()=>({ocs:{meta:{status:'failure',statuscode:997,message:'Revisionskonflikt'},data}})});
(async()=>{
 let calls=[];
 let t=async(url,opts)=>{calls.push({url,opts});return success({revision:12});};
 let r=await transport.request('save',{_revision:11,days:{},attacks:[]},false,{fetch:t,generateUrl:x=>x,token:'abc'});
 assert.equal(r.ok,true);assert.equal(r.j.revision,12);
 assert.equal(calls[0].opts.method,'POST');assert.equal(calls[0].opts.headers.requesttoken,'abc');
 assert.equal(calls[0].opts.headers['OCS-APIRequest'],'true');
 assert.equal(calls[0].url,'/ocs/v2.php/apps/headache/api/v1/save');
 t=async()=>failure({error:'revision_conflict'});
 r=await transport.request('save',{_revision:11},false,{fetch:t,generateUrl:x=>x,token:'abc'});
 assert.equal(r.ok,false);assert.equal(r.status,409);assert.equal(r.j.error,'revision_conflict');
 t=async()=>success({entries:[{id:'a'}]});
 r=await transport.request('emotions?period=all',undefined,false,{fetch:t,generateUrl:x=>x,token:'abc'});
 assert.equal(r.ok,true);assert.equal(r.j.entries.length,1);
 const beforeOC=globalThis.OC;
 try{
  globalThis.OC={webroot:'/dev/nextcloud',requestToken:'session-token',
   generateUrl:()=>{throw Error('Legacy index.php route generator must not be used for OCS');}};
  let actualUrl='';
  const answer=await transport.request('preferences',undefined,false,{
   fetch:async(url,opts)=>{actualUrl=url;return success({emotionTab:false});},
  });
  assert.equal(actualUrl,'/dev/nextcloud/ocs/v2.php/apps/headache/api/v1/preferences');
  assert.equal(answer.ok,true);
 }finally{if(beforeOC===undefined)delete globalThis.OC;else globalThis.OC=beforeOC;}
 assert.equal(transport.decode({},200).j.error,'invalid_ocs_response');
 assert.equal(transport.decode({ocs:{meta:{status:'failure',statuscode:997,message:'No access'},data:{}}},403).j.error,'No access');
 assert.throws(()=>transport.url('../api/delete'),/allowlisted/);
 assert.throws(()=>transport.url('calendar-sync/run'),/allowlisted/);
 console.log('OcsTransportTest: CSRF token, OCS headers, owner-scoped route, 409, read data, unsafe paths passed');
})().catch(e=>{console.error(e);process.exitCode=1});
