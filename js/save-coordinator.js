/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// One owner for the existing save queue. Database and server revision remain live caller-owned data.
(() => {
 'use strict';
 function create({getDatabase,hasFullSnapshot,api,setStatus,toast,onInvalidateAttacks,
  onRejectedChange,onEntryState=()=>{},isSyncEnabled,syncAll,setTimeout,clearTimeout,t}) {
  const canContinue=epoch=>!window.KSTSession||window.KSTSession.isCurrent(epoch);
  let saveT=null,dirty=false,saveRevision=0,savedRevision=0,saveInFlight=null,calendarSyncPending=false;
  const pendingChanges=new Map();let fullSaveRevision=0,acknowledgements=0;
  // Detached drafts for locked entries and revision conflicts. Locked entries are parked;
  // conflicts stay pending for retry and must also be downloadable before reloading.
  const rejectedEntries=new Map();
  function rejectedDrafts(){
   return {format:'headache-unsaved-drafts',version:1,entries:[...rejectedEntries.values()]};
  }
  const persist=(section,id)=>{
   saveRevision++;dirty=true;
   if(section==='attacks'||!section)onInvalidateAttacks();
   if((section==='days'||section==='attacks')&&id!==undefined&&id!==null){
    pendingChanges.set(section+'|'+String(id),{section,id:String(id),revision:saveRevision});
    onEntryState(section,String(id),'pending');
   }else fullSaveRevision=saveRevision;
   clearTimeout(saveT);saveT=setTimeout(()=>sendSave(),900);
  };
  // Serialize saves so parallel tab changes cannot race against the revision lock.
  let saveTask=null;
  async function sendSave(skipCalendar=false){
   if(saveTask)return saveTask;
   saveTask=performSave(skipCalendar);
   try{return await saveTask}finally{saveTask=null}
  }
  async function performSave(skipCalendar=false){
   clearTimeout(saveT);saveT=null;
   const currentRevision=saveRevision;
   // A full snapshot is reserved for explicit legacy imports. Ordinary edits are
   // committed one by one, even if several fields change within the debounce window.
   const changes=[...pendingChanges.values()].sort((a,b)=>a.revision-b.revision);
   const change=!fullSaveRevision?changes[0]??null:null;
   if(!change&&!fullSaveRevision){dirty=false;return true}
   const value=change?.section==='days'?getDatabase().days[change.id]??null:
    change?.section==='attacks'?getDatabase().attacks.find(a=>String(a.id)===change.id)??null:null;
   if(!change&&fullSaveRevision&&!hasFullSnapshot()){
    setStatus(t('headache','Vollständige Daten müssen vor dem Import geladen werden.'));
    return false;
   }
   const submitted=change?[change]:changes;
   for(const entry of submitted)onEntryState(entry.section,entry.id,'saving');
   const request=change?api('save-entry',{section:change.section,id:change.id,value,_revision:getDatabase()._revision},true):api('save',getDatabase(),true);
   saveInFlight=request;
   let r;
   try{r=await request}catch(error){
    for(const entry of submitted)onEntryState(entry.section,entry.id,'failed');
    throw error;
   }finally{if(saveInFlight===request)saveInFlight=null}
   if(r.ok){
    acknowledgements++;
    if(change&&rejectedEntries.delete(change.section+'|'+change.id))onRejectedChange(rejectedEntries.size);
    if(Number.isInteger(r.j.revision))getDatabase()._revision=r.j.revision;
    // Reconcile only after a successful attack save (including a deletion).
    if(change?.section==='attacks'||(!change&&fullSaveRevision))calendarSyncPending=true;
    if(change){
     const key=change.section+'|'+change.id;
     if(pendingChanges.get(key)?.revision===change.revision){
      pendingChanges.delete(key);
      onEntryState(change.section,change.id,'saved');
     }
     savedRevision=Math.max(savedRevision,change.revision);
    }else{
     if(rejectedEntries.delete('$snapshot'))onRejectedChange(rejectedEntries.size);
     for(const [key,entry] of pendingChanges)if(entry.revision<=currentRevision){
      pendingChanges.delete(key);
      onEntryState(entry.section,entry.id,'saved');
     }
     if(fullSaveRevision&&fullSaveRevision<=currentRevision)fullSaveRevision=0;
     savedRevision=Math.max(savedRevision,currentRevision);
    }
    dirty=pendingChanges.size>0||fullSaveRevision>0||saveRevision>savedRevision;
    if(dirty){
     if(!saveT&&!r.sessionInterrupted)saveT=setTimeout(()=>sendSave(skipCalendar),0);
     setStatus(t('headache','Weitere Änderungen werden gespeichert …'));
    }else{
     clearTimeout(saveT);saveT=null;
     const time=new Date().toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'});
     setStatus(rejectedEntries.size
      ?t('headache','Gespeichert {time} · gesperrte Eingaben wurden nicht gespeichert',{time})
      :t('headache','Gespeichert {time}',{time}));
     if(!r.sessionInterrupted&&isSyncEnabled()&&calendarSyncPending){calendarSyncPending=false;syncAll(false)}
    }
   }else{
    dirty=true;
    for(const entry of submitted)onEntryState(entry.section,entry.id,'failed');
    if(r.status===422&&r.j?.error==='attack_too_close'){
     const message=t('headache','Zwischen zwei Attackenbeginnen muss mindestens eine Stunde liegen. Bitte die vorhandene Attacke bearbeiten.');
     setStatus(message);toast(message);return false;
    }
    if(r.status===422&&r.j?.error==='attack_end_locked'){
     const message=t('headache','Das Attackenende kann nicht geändert werden. Eine laufende Attacke kann nur innerhalb von 48 Stunden beendet werden; eine beendete Attacke kann nicht wieder geöffnet werden.');
     setStatus(message);toast(message);return false;
    }
    const locked=r.status===409&&(r.j?.error==='day_locked'||r.j?.error==='attack_locked');
    if(locked){
     if(change){
      // Park the refused entry: left in the queue it would block every newer edit and
      // the loading of further data until the page is reloaded.
      const key=change.section+'|'+change.id;
      pendingChanges.delete(key);
      onEntryState(change.section,change.id,'locked');
      // Keep a detached copy of the latest input, including edits made while the
      // refused request was in flight. History loads may replace the database afterwards.
      const latest=change.section==='days'?getDatabase().days[change.id]??null:
       getDatabase().attacks.find(a=>String(a.id)===change.id)??null;
      rejectedEntries.set(key,JSON.parse(JSON.stringify({section:change.section,id:change.id,value:latest})));
      onRejectedChange(rejectedEntries.size);
      savedRevision=Math.max(savedRevision,change.revision);
      dirty=pendingChanges.size>0||fullSaveRevision>0||saveRevision>savedRevision;
      if(dirty&&!saveT&&!r.sessionInterrupted)saveT=setTimeout(()=>sendSave(skipCalendar),0);
     }
     setStatus(t('headache','Eintrag gesperrt (älter als drei Kalendertage). Entwürfe nur in diesem Tab – bitte vor dem Verlassen herunterladen.'));
     toast(t('headache','Eintrag gesperrt – Eingaben nicht gespeichert'));
     return false;
    }
    if(r.status===409){
     // Settings hydration is blocked while this queue is dirty. Expose the
     // existing inline download instead, preserving every pending local edit.
     if(fullSaveRevision){
      rejectedEntries.set('$snapshot',JSON.parse(JSON.stringify({section:'snapshot',id:'full',value:getDatabase()})));
     }else{
      for(const pending of pendingChanges.values()){
       const latest=pending.section==='days'?getDatabase().days[pending.id]??null:
        getDatabase().attacks.find(a=>String(a.id)===pending.id)??null;
       rejectedEntries.set(pending.section+'|'+pending.id,
        JSON.parse(JSON.stringify({section:pending.section,id:pending.id,value:latest})));
      }
     }
     onRejectedChange(rejectedEntries.size);
    }
    setStatus(r.status===409
     ?t('headache','Speicherkonflikt: Daten in anderer Sitzung geändert. Bitte JSON sichern und neu laden.')
     :t('headache','Speichern fehlgeschlagen (HTTP {status})',{status:r.status}));
    toast(r.status===409
     ?t('headache','Speicherkonflikt – bitte Seite neu laden')
     :r.status===401||r.status===403
      ?t('headache','Sitzung/CSRF: Seite neu laden')
      :t('headache','Speichern fehlgeschlagen (HTTP {status})',{status:r.status}));
   }
   return r.ok&&!dirty;
  }
  async function saveEntry(section,id){
   persist(section,id);
   return flushEntry(section,id);
  }
  async function flushEntry(section,id){
   const epoch=window.KSTSession?.epoch;
   const key=section+'|'+String(id);
   if(!canContinue(epoch))return false;
   if(!pendingChanges.has(key))return !rejectedEntries.has(key);
   for(let attempts=0;attempts<200;attempts++){
    const before=acknowledgements;
    await sendSave();
    if(!pendingChanges.has(key)&&!fullSaveRevision)return !rejectedEntries.has(key);
    if(acknowledgements===before||!canContinue(epoch))return false;
   }
   return false;
  }
  return Object.freeze({persist,sendSave,saveEntry,flushEntry,rejectedDrafts,
   cancelTimer:()=>{clearTimeout(saveT);saveT=null;},markFullSave:()=>{fullSaveRevision=saveRevision},
   get dirty(){return dirty},get isSaving(){return Boolean(saveTask)},
   get hasTimer(){return Boolean(saveT)},get hasRequest(){return Boolean(saveInFlight)},
   get isBusy(){return Boolean(dirty||saveTask||saveT)},get revision(){return saveRevision},
   get pendingCount(){return pendingChanges.size},get rejectedCount(){return rejectedEntries.size}
  });
 }
 window.KSTSaveCoordinator=Object.freeze({create});
})();
