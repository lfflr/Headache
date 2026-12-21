/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// Local form drafts only. Loading, edit policies and persistence stay with the caller.
(() => {
 'use strict';
 const copy=value=>JSON.parse(JSON.stringify(value));
 function createDay() {
  let date=null,value=null,storedGarmin={},displayedGarmin={};
  function select(nextDate,entry,history) {
   date=nextDate;value=copy(entry);
   value.imp=value.imp||[];value.emo=value.emo||[];value.healthFlags=value.healthFlags||[];
   storedGarmin=copy(value.garmin||{});
   // Garmin history is a read-only overlay, not part of the saved day entry.
   displayedGarmin={sleep:null,stress:null,restingHr:null,source:'manual',...storedGarmin,...(history||{})};
   value.garmin=copy(displayedGarmin);
   if(!value.parts||Array.isArray(value.parts))value.parts={};
  }
  function applyHistory(history) {
   // An explicit import changes the history, not the diary's own Garmin payload.
   displayedGarmin={...displayedGarmin,...copy(history||{})};
   value.garmin=copy(displayedGarmin);
  }
  function snapshot() {
   const result=copy(value),own=copy(storedGarmin);
   // Only deliberate edits to a Garmin field belong in the diary payload.
   // Do not persist unrelated measurements merely because a day was opened.
   for(const [field,next] of Object.entries(value.garmin||{})) {
    if(JSON.stringify(next)!==JSON.stringify(displayedGarmin[field]))own[field]=next;
   }
   result.garmin=own;
   return result;
  }
  return Object.freeze({get date(){return date},get value(){return value},select,applyHistory,snapshot});
 }
 const emptyAttack=()=>({orte:[],sym:[],onset:[],meds:[],characters:[],painProgress:[],endedAt:null,phases:[],functionalImpact:null});
 function createAttack() {
  let id=null,value=emptyAttack();
  function reset(){id=null;value=emptyAttack()}
  function edit(attack) {
   id=attack.id;value=copy({orte:attack.orte,sym:attack.sym,onset:attack.onset,meds:attack.meds,
    characters:attack.characters||[],painProgress:attack.painProgress||[],endedAt:attack.endedAt||null,phases:attack.phases||[],functionalImpact:attack.functionalImpact??null});
  }
  return Object.freeze({get id(){return id},get value(){return value},reset,edit});
 }
 window.KSTEntryDrafts=Object.freeze({createDay,createAttack});
})();
