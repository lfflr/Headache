/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
(() => {
 'use strict';
 let state='checking',pending=null,generation=0,terminal=false;
 let reads=new AbortController();
 const root=()=>document.getElementById('app-content');
 function render(next){
  state=next;
  root()?.toggleAttribute('data-session-blocked',next!=='ready');
  const notice=document.getElementById('kst-session-notice');
  if(notice){
   notice.hidden=next==='ready';
   for(const p of notice.querySelectorAll('[data-session-state]'))p.hidden=p.dataset.sessionState!==next;
   document.getElementById('kst-session-retry').hidden=next==='locked'||next==='checking';
   document.getElementById('kst-session-reload').hidden=next==='checking';
  }
 }
 function suspend(next='checking'){
  generation++;
  pending=null;
  render(terminal?'locked':next);
  reads.abort();
  reads=new AbortController();
  window.dispatchEvent(new Event('kst:session-suspended'));
 }
 function lock(){
  terminal=true;
  suspend('locked');
 }
 async function verify(){
  if(terminal||document.hidden)return false;
  if(state==='ready')return true;
  if(pending)return pending;
  if(navigator.onLine===false){suspend('offline');return false;}
  render('checking');
  const current=generation;
  const task=(async()=>{
   try{
    const response=await fetch(OC.generateUrl('/apps/headache/api/session-check'),{
     credentials:'same-origin',cache:'no-store',redirect:'manual',signal:reads.signal,
     headers:{'Accept':'application/json','X-KST-Page-Owner':root()?.dataset.pageOwner||''}
    });
    if(current!==generation)return false;
    if(response.type==='opaqueredirect'||response.status===401||response.status===403){lock();return false;}
    const data=response.ok?await response.json():null;
    if(current!==generation)return false;
    if(data?.valid===true){
     render('ready');
     window.dispatchEvent(new Event('kst:session-ready'));
     return true;
    }
    render('offline');return false;
   }catch(_){if(current===generation)render('offline');return false;}
  })();
  pending=task;
  try{return await task;}finally{if(pending===task)pending=null;}
 }
 function isCurrent(epoch){
  return state==='ready'&&generation===epoch;
 }
 function observe(result,epoch){
  if(!isCurrent(epoch))return;
  if(result?.status===401||result?.j?.error==='account_changed')lock();
  else if(result?.status===0)suspend('offline');
 }
 function hidePage(){
  if(state==='ready')window.dispatchEvent(new Event('kst:before-suspend'));
  suspend();
 }
 function init(){
  if(state!=='ready')render(state);
  document.getElementById('kst-session-retry')?.addEventListener('click',()=>void verify());
  document.getElementById('kst-session-reload')?.addEventListener('click',()=>location.reload());
  document.addEventListener('visibilitychange',()=>{
   if(document.hidden)hidePage();
   else void verify();
  });
  window.addEventListener('pagehide',hidePage);
  window.addEventListener('pageshow',event=>{if(event.persisted)void verify();});
  window.addEventListener('offline',()=>suspend('offline'));
  window.addEventListener('online',()=>{if(!document.hidden)void verify();});
 }
 window.KSTSession=Object.freeze({verify,observe,isCurrent,
  get ready(){return state==='ready';},
  get epoch(){return generation;},
  get readSignal(){return reads.signal;}
 });
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
 else init();
})();
