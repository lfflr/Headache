/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// Shared Nextcloud JSON transport. Keep UI and persistence decisions in their modules.
// Explicit OCS canaries and one administrator-selected browser write route.
// Change window.KST_OCS_READ_CANARY explicitly from the browser console.
// The flag is never persisted; reload returns to the existing JSON API.
// All writes, unknown GETs and failures stay on their dedicated safe paths.
// Eligibility is defined once in ocs-routes.js; the session canary stays here.
async function api(a,body,ka){
 const session=window.KSTSession;
 const epoch=session?.epoch;
 if(session&&!session.ready)return unverifiedSession();
 const result=await apiRequest(a,body,ka,body===undefined?session?.readSignal:undefined);
 if(session){
  session.observe(result,epoch);
  if(!session.isCurrent(epoch)){
   if(body===undefined)return unverifiedSession();
   // An already dispatched write can still report its acknowledgement.
   return {...result,sessionInterrupted:true};
  }
 }
 return result;
}
function unverifiedSession(){
 return {ok:false,status:0,j:{error:'session_unverified'},sessionInterrupted:true};
}
async function apiRequest(a,body,ka,signal){
 // Bound to the account which originally rendered this browser tab.
 const pageOwner=document.getElementById?.('app-content')?.dataset?.pageOwner || '';
 const appData=document.getElementById?.('app-content')?.dataset;
 const adminWriteRoute=appData?.ocsWriteDefaultRoute;
 const adminWriteRoutes=(appData?.ocsWriteDefaultRoutes||'').split(',');
 const adminWriteSelected=(adminWriteRoute===a || adminWriteRoutes.includes(a))
   && window.KSTOcsRoutes?.allowsWrite(a);
 if(body!==undefined && (adminWriteSelected || (window.KST_OCS_WRITE_CANARY===true
   && window.KST_OCS_WRITE_CANARY_ROUTE===a))
   && window.KSTOcsTransport && window.KSTOcsRoutes?.allowsWrite(a)){
  const token=document.querySelector('head meta[name="requesttoken"]')?.content
   ||window.OC?.requestToken||'';
  // Never use the OCS header as an intentional replacement for the session token.
  if(!token)return {ok:false,status:412,j:{error:'missing_session_token'}};
  return window.KSTOcsTransport.request(a,body,ka,{token,pageOwner});
 }
 if(body===undefined && window.KST_OCS_READ_CANARY===true
  && window.KSTOcsTransport && window.KSTOcsRoutes?.allowsRead(a)){
   // Fail closed on OCS errors. Do not silently mix versions or retry a
   // potentially stale read with the legacy API.
   return window.KSTOcsTransport.request(a,undefined,false,{pageOwner,signal});
 }
 const s=body===undefined?undefined:JSON.stringify(body);
 try{const r=await fetch(OC.generateUrl('/apps/headache/api/'+a),{method:s===undefined?'GET':'POST',headers:{'requesttoken':(document.querySelector('head meta[name="requesttoken"]')?.content||window.OC?.requestToken||''),'Content-Type':'application/json','X-KST-Page-Owner':pageOwner},body:s,credentials:'same-origin',cache:'no-store',redirect:'manual',signal,keepalive:!!ka&&!!s&&s.length<60000});
  if(r.type==='opaqueredirect')return {ok:false,status:401,j:{error:'session_unverified'}};
  let j={};try{j=await r.json()}catch(e){}return{ok:r.ok,status:r.status,j}}catch(e){return{ok:false,status:0,j:{}}}}
async function downloadBoundExport(url,fallbackName){
 const session=window.KSTSession;
 if(!session?.ready)return false;
 const epoch=session.epoch;
 const owner=document.getElementById('app-content').dataset.pageOwner;
 try{
  const response=await fetch(url,{credentials:'same-origin',cache:'no-store',redirect:'manual',
   signal:session.readSignal,headers:{'X-KST-Page-Owner':owner}});
  const status=response.type==='opaqueredirect'?401:response.status;
  const changed=response.headers.get('X-KST-Session')==='account-changed';
  session.observe({status,j:{error:changed?'account_changed':null}},epoch);
  if(!response.ok||!session.isCurrent(epoch))return false;
  const blob=await response.blob();
  if(!session.isCurrent(epoch))return false;
  const filename=response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/i)?.[1];
  const objectUrl=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=objectUrl;link.download=filename||fallbackName;
  document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);
  return true;
 }catch(_){return false;}
}
