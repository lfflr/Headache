/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const root=__dirname+'/../',owner='a'.repeat(64),calls=[];
let activeOcs='';
const window={OC:{requestToken:'synthetic'},KSTOcsTransport:{request:async(p,body,ka,options)=>{
 calls.push({type:'ocs',p,options});return {ok:false,status:403,j:{error:'account_changed'}};
}}};
const document={getElementById:id=>id==='app-content'?{dataset:{pageOwner:owner,ocsWriteDefaultRoute:activeOcs}}:null,
 querySelector:()=>({content:'synthetic'})};
const ctx=vm.createContext({window,document,OC:{generateUrl:p=>p},fetch:async(_url,options)=>{
 calls.push({type:'legacy',headers:options.headers});
 return {ok:false,status:403,json:async()=>({error:'account_changed'})};
}});
vm.runInContext(fs.readFileSync(root+'js/ocs-routes.js','utf8'),ctx);
vm.runInContext(fs.readFileSync(root+'js/api-client.js','utf8'),ctx);
(async()=>{
 for(const p of ['save','save-entry','emotions','emotions/delete','preferences']) {
  await vm.runInContext('api('+JSON.stringify(p)+',{synthetic:true})',ctx);
  assert.equal(calls.at(-1).type,'legacy');
  assert.equal(calls.at(-1).headers['X-KST-Page-Owner'],owner);
  activeOcs=p;
  await vm.runInContext('api('+JSON.stringify(p)+',{synthetic:true})',ctx);
  assert.equal(calls.at(-1).type,'ocs');
  assert.equal(calls.at(-1).options.pageOwner,owner);
  activeOcs='';
 }
 const transport=require('../js/ocs-transport.js');
 let actualHeaders;
 const response=await transport.request('save-entry',{synthetic:true},false,{pageOwner:owner,token:'synthetic',fetch:async(_url,init)=>{
  actualHeaders=init.headers;
  return {status:403,json:async()=>({ocs:{meta:{status:'failure',statuscode:403,message:'denied'},data:{error:'account_changed'}}})};
 }});
 assert.equal(actualHeaders['X-KST-Page-Owner'],owner);
 assert.equal(response.status,403);
 assert.equal(response.j.error,'account_changed');
 assert.equal(calls.length,10,'No automatic retry or Legacy fallback');
 console.log('BrowserAccountBindingTest: fixed page owner sent over Legacy and OCS; 403 preserved');
})().catch(e=>{console.error(e);process.exitCode=1});
