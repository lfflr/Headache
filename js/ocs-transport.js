/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
/** Optional OCS transport for future browser rollout; never switches API by itself. */
((root) => {
 'use strict';
 const isPlain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 function decode(body,status){
  if(!isPlain(body)||!isPlain(body.ocs)||!isPlain(body.ocs.meta)
    ||!Object.prototype.hasOwnProperty.call(body.ocs,'data'))
   // Nextcloud may return a non-OCS HTML/plain-text 429 before the app handler.
   // Preserve the HTTP rate limit and never retry a write with uncertain status.
   return {ok:false,status,j:{error:status===429?'rate_limited':'invalid_ocs_response'}};
  const m=body.ocs.meta;
  const code=Number(m.statuscode);
  // OCS v2 may expose the underlying creation status (201) as meta.statuscode.
  // Keep the envelope status mandatory: a 2xx code with meta.status=failure is not success.
  const success=status>=200&&status<300&&m.status==='ok'&&(code===100||(Number.isInteger(code)&&code>=200&&code<300));
  const data=body.ocs.data;
  // Match the existing JSON transport shape: {ok,status,j}.
  // Do not let a successful HTTP status hide an OCS failure envelope.
  const error=isPlain(data)?data:{};
  // Some OCS front controllers return HTTP 200 with a failed OCS meta code.
  // Preserve the effective error class for existing Legacy-oriented callers;
  // never override a non-2xx HTTP error or invent a successful response.
  const effectiveStatus=!success&&status>=200&&status<300
   &&Number.isInteger(code)&&code>=400&&code<=599?code:status;
  return {ok:success,status:effectiveStatus,
   j:success?data:{...error,error:error.error||m.message||'ocs_error'}};
 }
 function url(path){
  const routes=typeof module!=='undefined'&&module.exports
   ?require('./ocs-routes.js'):root.KSTOcsRoutes;
  if(!routes || !(routes.allowsRead(path)||routes.allowsWrite(path)))
   throw new Error('OCS API path not allowlisted');
  return '/ocs/v2.php/apps/headache/api/v1/'+path;
 }
 async function request(path,body,keepalive=false,options={}){
  const fetchFn=options.fetch||root.fetch;
  // The OCS front controller is NOT an index.php app route.
  // OC.generateUrl would incorrectly prefix /index.php for subfolder installs.
  // Reject paths unsupported for the current HTTP method, even for direct calls.
  const routes=typeof module!=='undefined'&&module.exports
   ?require('./ocs-routes.js'):root.KSTOcsRoutes;
  if(!routes?.allows(path,body===undefined?'GET':'POST'))
   throw new Error('OCS API path not allowlisted for method');
  const link=options.generateUrl?options.generateUrl(url(path)):
   ((typeof root.OC?.webroot==='string'?root.OC.webroot:'')+url(path));
  const serialized=body===undefined?undefined:JSON.stringify(body);
  const token=options.token===undefined?(root.OC?.requestToken||''):options.token;
  try{
   const response=await fetchFn(link,{
    method:serialized===undefined?'GET':'POST',
    headers:{'OCS-APIRequest':'true','Accept':'application/json','Content-Type':'application/json','requesttoken':token,'X-KST-Page-Owner':options.pageOwner||''},
    credentials:'same-origin',cache:'no-store',redirect:'manual',signal:options.signal,body:serialized,
    keepalive:!!keepalive&&!!serialized&&serialized.length<60000,
   });
   if(response.type==='opaqueredirect')return {ok:false,status:401,j:{error:'session_unverified'}};
   if(response.headers?.get('X-KST-Session')==='account-changed')
    return {ok:false,status:403,j:{error:'account_changed'}};
   const parsed=await response.json().catch(()=>null);
   return decode(parsed,response.status);
  }catch(e){return {ok:false,status:0,j:{error:'network_error'}};}
 }
 const api=Object.freeze({url,decode,request});
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 else root.KSTOcsTransport=api;
})(typeof window!=='undefined'?window:globalThis);
