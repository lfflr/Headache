/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
(() => {
 'use strict';
 const phases=Object.freeze({
  prodrome:{label:'Vorphase',symptoms:['Müdigkeit','Konzentrationsprobleme','Nackenbeschwerden','Stimmungsschwankungen']},
  aura:{label:'Aura',symptoms:['Sehstörungen','Gefühlsstörungen','Sprachstörungen']},
  postdrome:{label:'Nachphase',symptoms:['Erschöpfung','Konzentrationsprobleme','Restbeschwerden']}
 });
 const impacts=Object.freeze(['Alltag uneingeschränkt möglich','Alltag teilweise eingeschränkt','Deutlich eingeschränkt','Alltag nicht möglich / Bettruhe']);
 // Project earlier phase observations into existing sections without rewriting records.
 const section=phase=>phase==='prodrome'?'onset':'sym';
 const canonical=(key,label)=>key==='sym'?({'Konzentrationsprobleme':'Konzentrationsstörungen','Erschöpfung':'Müdigkeit/Erschöpfung'}[label]||label):label;
 function selection(draft,key){
  const values=[...(draft[key]||[])];
  for(const phase of draft.phases||[])if(Object.hasOwn(phases,phase.phase)&&section(phase.phase)===key)values.push(...(phase.symptoms||[]));
  return [...new Set(values.map(label=>canonical(key,label)))];
 }
 function applySelection(draft,key,selected){
  if(!['onset','sym'].includes(key))return;
  const chosen=new Set(selected.map(label=>canonical(key,label)));
  // Keep the original names and phase timing/provenance for unchanged observations.
  draft[key]=(draft[key]||[]).filter(label=>chosen.has(canonical(key,label)));
  draft.phases=(draft.phases||[]).map(phase=>{
   if(!Object.hasOwn(phases,phase.phase)||section(phase.phase)!==key)return phase;
   return {...phase,symptoms:(phase.symptoms||[]).filter(label=>chosen.has(canonical(key,label)))};
  }).filter(phase=>phase.at||phase.symptoms.length);
  const represented=new Set(selection(draft,key));
  for(const label of chosen)if(!represented.has(label)){draft[key].push(label);represented.add(label)}
 }
 function text(attack){
  const parts=(attack.phases||[]).filter(p=>Object.hasOwn(phases,p.phase)).map(p=>phases[p.phase].label+': '+(p.symptoms||[]).join(', ')+(p.at?' · '+p.at.slice(8,10)+'.'+p.at.slice(5,7)+'.'+p.at.slice(0,4)+' '+p.at.slice(11):' · Zeitpunkt nicht erfasst'));
  if(Number.isInteger(attack.functionalImpact)&&attack.functionalImpact>=1&&attack.functionalImpact<=4)parts.push('Alltagsbeeinträchtigung: '+impacts[attack.functionalImpact-1]);
  return parts.join(' | ');
 }
 const summary=(attack,esc)=>{const value=text(attack);return value?'<div class="mu kst-clinical-summary">'+esc(value)+'</div>':''};
 window.KSTClinical=Object.freeze({phases,impacts,selection,applySelection,text,summary});
})();
