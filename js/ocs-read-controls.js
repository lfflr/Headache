/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Explicit one-page OCS GET preview for NC35. Never persists, never touches POST.
 */
(function(root) {
 'use strict';
 function bind(doc) {
  const toggle=doc.getElementById('ocsReadPreview');
  const status=doc.getElementById('ocsReadPreviewStatus');
  const probe=doc.getElementById('ocsReadProbe');
  const probeStatus=doc.getElementById('ocsReadProbeStatus');
  if(!toggle||!status)return false;
  // Administratively controlled GET rollout. A per-page override is allowed,
  // but never persists and cannot affect the write API.
  const configured=doc.getElementById('app-content')?.dataset?.ocsReadDefault==='yes';
  root.KST_OCS_READ_CANARY=configured;
  toggle.checked=configured;
  function update(){
   const active=toggle.checked===true;
   root.KST_OCS_READ_CANARY=active;
   if(probe)probe.disabled=!active;
   if(probeStatus)probeStatus.textContent='';
   status.textContent=active?
    'OCS-Lesen für diese Seite aktiv. Nur freigegebene GET-Anfragen verwenden OCS; Schreibzugriffe bleiben unverändert. Bei Fehlern kein automatischer Rückfall. Nach Neuladen gilt wieder die Admin-Einstellung.':
    'Legacy-API aktiv. Nach Neuladen gilt wieder die Admin-Einstellung.';
  }
  toggle.addEventListener('change',update);
  if(probe && probeStatus)probe.addEventListener('click',async()=>{
   if(root.KST_OCS_READ_CANARY!==true || !root.KSTOcsTransport){
    probeStatus.textContent='OCS-Vorschau ist nicht aktiv oder nicht verfügbar.';
    return;
   }
   probe.disabled=true;
   probeStatus.textContent='OCS-Leseverbindung wird geprüft …';
   try{
    // This is a read-only request. Never expose the response body or
    // authenticated health/settings data in the user-facing diagnostics.
    const response=await root.KSTOcsTransport.request('preferences');
    if(root.KST_OCS_READ_CANARY!==true){
     probeStatus.textContent='Vorschau inzwischen deaktiviert; Prüfergebnis verworfen.';
    }else{
     probeStatus.textContent=response.ok?
      'OCS-Lesezugriff erfolgreich (HTTP '+response.status+'). Kein Schreibzugriff ausgeführt.':
      'OCS-Lesezugriff fehlgeschlagen (HTTP '+response.status+'). Es wurde nicht automatisch zur Legacy-API gewechselt.';
    }
   }catch(e){
    probeStatus.textContent='OCS-Lesezugriff fehlgeschlagen. Kein automatischer Rückfall zur Legacy-API.';
   }finally{
    probe.disabled=root.KST_OCS_READ_CANARY!==true;
   }
  });
  update();
  return true;
 }
 const api=Object.freeze({bind});
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 else {
  root.KSTOcsReadControls=api;
  if(root.document?.readyState==='loading')root.document.addEventListener('DOMContentLoaded',()=>bind(root.document),{once:true});
  else if(root.document)bind(root.document);
 }
})(typeof window!=='undefined'?window:globalThis);
