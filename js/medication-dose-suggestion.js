/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
/**
 * Read-only convenience suggestion: last recorded dose and administration route of this same medicine,
 * from the current user's already-loaded attack history. No persistence,
 * side effects, cross-user lookup, or implicit dose recommendation.
 */
((root)=>{
 'use strict';
 const validRoutes=new Set(['oral','rectal','injection','nasal','other']);
 function lastIntake(attacks,name,selectionKey){
  if(!Array.isArray(attacks)||typeof selectionKey!=='function')return {dose:'',route:''};
  const wanted=selectionKey(name);
  if(!wanted)return {dose:'',route:''};
  let doseValue='',doseStamp='',routeValue='',routeStamp='';
  for(const attack of attacks){
   if(!attack||typeof attack!=='object')continue;
   for(const medication of Array.isArray(attack.meds)?attack.meds:[]){
    if(!medication||selectionKey(medication.n)!==wanted)continue;
    for(const intake of Array.isArray(medication.intakes)?medication.intakes:[]){
     if(!intake||typeof intake!=='object')continue;
     // Ignore undated legacy doses and invalid/future timestamps: they cannot
     // establish what was taken last. Same timestamp is deterministic (first).
     const at=typeof intake.at==='string'?intake.at:'';
     if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(at)||!Number.isFinite(Date.parse(at))||Date.parse(at)>Date.now())continue;
     const dose=typeof intake.dose==='string'?intake.dose.trim():'';
     if(dose&&dose.length<=80&&(!doseStamp||at>doseStamp)){
      doseValue=dose;doseStamp=at;
     }
     if(validRoutes.has(intake.route)&&(!routeStamp||at>routeStamp)){
      routeValue=intake.route;routeStamp=at;
     }
    }
   }
  }
  return {dose:doseValue,route:routeValue};
 }
 const lastDose=(attacks,name,selectionKey)=>lastIntake(attacks,name,selectionKey).dose;
 const api=Object.freeze({lastDose,lastIntake});
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 else root.KSTMedicationDoseSuggestion=api;
})(typeof window!=='undefined'?window:globalThis);
