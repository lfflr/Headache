/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=name=>fs.readFileSync(__dirname+'/../js/'+name+'.js','utf8');
const handlers={},nodes={},nav={onLine:true};
const win={addEventListener:(k,v)=>handlers[k]=v,dispatchEvent:event=>handlers[event.type]?.(event)};
let blocked=false,checkCount=0,flushCount=0,resolveRead,resolveWrite;
let verification={ok:true,status:200,json:async()=>({valid:true})};
nodes['app-content']={dataset:{pageOwner:'synthetic'},toggleAttribute:(_key,value)=>{blocked=value}};
nodes['kst-session-notice']={querySelectorAll:()=>[]};
for(const key of ['kst-session-retry','kst-session-reload'])nodes[key]={addEventListener:()=>{}};
const doc={readyState:'complete',hidden:false,getElementById:id=>nodes[id],addEventListener:(k,v)=>handlers[k]=v,
 querySelector:()=>null};
const requests=[];
const context=vm.createContext({window:win,document:doc,navigator:nav,OC:{generateUrl:x=>x},Event,AbortController,
 fetch:async(url,options)=>{
  if(url.endsWith('/session-check')){checkCount++;return verification;}
  requests.push(options);
  return new Promise(resolve=>{if(options.method==='POST')resolveWrite=resolve;else resolveRead=resolve;});
 }});
vm.runInContext(source('pwa-session')+source('api-client')+'\nwindow.api=api;',context);
const result=data=>({ok:true,status:200,json:async()=>data});
(async()=>{
 const session=win.KSTSession;
 handlers['kst:before-suspend']=()=>{
  assert.equal(session.ready,true,'flush starts while the original session is still eligible');
  flushCount++;
 };
 assert.equal(blocked,true);
 assert.equal((await win.api('load')).j.error,'session_unverified');
 assert.deepEqual(await Promise.all([session.verify(),session.verify()]),[true,true]);
 assert.equal(checkCount,1,'verification requests are shared');
 assert.equal(blocked,false);
 const lateRead=win.api('load');
 const sentWrite=win.api('save-entry',{synthetic:true},true);
 assert.equal(requests[0].headers['X-KST-Page-Owner'],'synthetic');
 assert.equal(requests[1].keepalive,true);
 doc.hidden=true;handlers.visibilitychange();
 assert.equal(blocked,true);
 assert.equal(requests[0].signal.aborted,true);
 assert.equal(requests[1].signal,undefined);
 assert.equal(flushCount,1);
 assert.equal(await session.verify(),false,'a hidden page stays suspended');
 doc.hidden=false;
 assert.equal(await session.verify(),true);
 resolveRead(result({unexpected:true}));
 assert.equal((await lateRead).j.error,'session_unverified','late reads are discarded even after successful recovery');
 resolveWrite(result({revision:2}));
 const acknowledgement=await sentWrite;
 assert.equal(acknowledgement.ok,true);
 assert.equal(acknowledgement.sessionInterrupted,true);
 assert.equal(requests.length,2,'no automatic replay of requests');
 handlers.offline();
 assert.equal(blocked,true);
 assert.equal(flushCount,1,'network loss does not flush writes');
 verification={ok:false,status:403};
 assert.equal(await session.verify(),false);
 verification=result({valid:true});
 assert.equal(await session.verify(),false,'account mismatch locks the old page');
 assert.equal(blocked,true);
 console.log('PwaSessionTest: startup, background flush, stale reads, recovery and account lock');
})().catch(e=>{console.error(e);process.exitCode=1});
