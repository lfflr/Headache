/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
(() => {
 'use strict';
 const slots=['morning','noon','evening'],labels=['morgens','mittags','abends'];
 const events=days=>Object.entries(days).sort(([a],[b])=>a.localeCompare(b)).flatMap(([date,day])=>(day.medicationPlanChanges||[]).map((plan,index)=>({date,index,plan})));
 const activeAt=(days,date)=>{
  const current=new Map();for(const event of events(days))if(event.date<=date)current.set(event.plan.id,event.plan);
  return [...current.values()].filter(plan=>plan.active);
 };
 const scheduled=(plan,date)=>plan.frequency==='daily'||plan.weekdays.includes(new Date(date+'T12:00:00Z').getUTCDay());
 const describe=plan=>slots.map((key,i)=>plan[key]?labels[i]+': '+plan[key]:null).filter(Boolean).join(' · ');
 const valid=rows=>Array.isArray(rows)&&rows.length<=100&&rows.every(p=>p&&Object.keys(p).length===10&&typeof p.id==='string'&&/^[a-z0-9-]{1,80}$/.test(p.id)&&typeof p.n==='string'&&p.n.trim()&&p.n.length<=120&&slots.every(k=>typeof p[k]==='string'&&p[k].length<=80)&&(!p.active||slots.some(k=>p[k].trim()))&&['daily','weekly'].includes(p.frequency)&&Array.isArray(p.weekdays)&&p.weekdays.every(d=>Number.isInteger(d)&&d>=0&&d<=6)&&new Set(p.weekdays).size===p.weekdays.length&&(p.frequency!=='weekly'||p.weekdays.length>0)&&['prophylaxis','regular'].includes(p.purpose)&&typeof p.active==='boolean'&&typeof p.recordedAt==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(p.recordedAt));
 const history=days=>{
  const esc=window.KSTUtils.esc,prior=new Map();
  return events(days).map(({date,plan})=>{
   const old=prior.get(plan.id),changed=old&&slots.some(k=>old[k]!==plan[k]);prior.set(plan.id,plan);
   return '<tr><td>'+esc(date)+'</td><td>'+esc(plan.n)+'</td><td>'+esc(describe(plan))+'</td><td>'+(!plan.active?'Beendet':changed?'Dosierung geändert':old?'Plan geändert':'Beginn')+'</td><td>'+esc(plan.frequency==='daily'?'Täglich':'Wöchentlich: '+plan.weekdays.map(d=>['So','Mo','Di','Mi','Do','Fr','Sa'][d]).join(', '))+'</td><td>'+esc(plan.recordedAt)+'</td></tr>';
  }).reverse().join('');
 };
 function create({$,getCurrentDay,getAllDays,getDate,onChange,canEdit,ensureLoaded}){
  let editId=null;
  const esc=window.KSTUtils.esc;
  const all=()=>({...getAllDays(),[getDate()]:getCurrentDay()});
  const reset=()=>{editId=null;$('#planStatus').textContent='';$('#planWeekdays').value='';$('#planPurpose').value='prophylaxis';$('#planName').value='';for(const key of slots)$('#plan-'+key).value='';$('#planFrequency').value='daily';$('#planSave').textContent='Plan speichern';$('#planCancel').hidden=true;};
  function render(){
   const days=all(),date=getDate();
   $('#medicationPlanRows').innerHTML=activeAt(days,date).map(plan=>'<div class="kst-plan-row"><span><strong>'+esc(plan.n)+'</strong> · '+esc(describe(plan))+'<small>'+esc(plan.frequency==='daily'?'Täglich':'Wöchentlich: '+plan.weekdays.map(d=>['So','Mo','Di','Mi','Do','Fr','Sa'][d]).join(', '))+(scheduled(plan,date)?' · heute vorgesehen':' · heute nicht vorgesehen')+'</small></span><button type="button" data-plan-edit="'+esc(plan.id)+'" '+(!canEdit()?'disabled':'')+'>Ändern</button><button type="button" data-plan-stop="'+esc(plan.id)+'" '+(!canEdit()?'disabled':'')+'>Beenden</button></div>').join('')||'<p class="mu">Kein laufender Plan an diesem Tag.</p>';
   $('#medicationPlanHistory').innerHTML='<div class="wrap"><table><thead><tr><th>Gültig ab</th><th>Präparat</th><th>Dosierung</th><th>Änderung</th><th>Rhythmus</th><th>Erfasst am (UTC)</th></tr></thead><tbody>'+history(days)+'</tbody></table></div>';
   for(const id of ['planName','plan-morning','plan-noon','plan-evening','planFrequency','planWeekdays','planPurpose','planSave'])$('#'+id).disabled=!canEdit();
  }
  async function ready(){const date=getDate();if(!await ensureLoaded()||date!==getDate())return false;return true}
  function append(plan){if(!canEdit())return false;const day=getCurrentDay(),next=[...(day.medicationPlanChanges||[]),{...plan,recordedAt:new Date().toISOString()}];
   if(!valid(next)){$('#planStatus').textContent='Name und mindestens eine Dosis angeben; bei wöchentlich gültige Wochentage wählen (z. B. Mo, Do).';return false}
   day.medicationPlanChanges=next;onChange();reset();render();$('#planStatus').textContent='Neue Fassung gültig ab '+getDate()+'. Frühere Fassungen bleiben erhalten.';return true;
  }
  $('#medicationPlans').addEventListener('toggle',async()=>{if($('#medicationPlans').open&&await ready())render()});
  $('#planSave').onclick=async()=>{
   if(!canEdit()||!await ready())return;
   const raw=$('#planWeekdays').value.trim(),days=raw?raw.split(/[ ,;]+/).map(v=>({mo:1,di:2,mi:3,do:4,fr:5,sa:6,so:7}[v.toLowerCase()]??Number(v))):[];
   const weekdays=days.every(d=>Number.isInteger(d)&&d>=1&&d<=7)?[...new Set(days.map(d=>d%7))]:[-1];
   append({id:editId||crypto.randomUUID(),n:$('#planName').value.trim(),...Object.fromEntries(slots.map(k=>[k,$('#plan-'+k).value.trim()])),frequency:$('#planFrequency').value,weekdays:$('#planFrequency').value==='daily'?[]:weekdays,purpose:$('#planPurpose').value,active:true});
  };
  $('#planCancel').onclick=reset;
  $('#medicationPlanRows').onclick=event=>{
   const b=event.target.closest('[data-plan-edit],[data-plan-stop]');if(!b||!canEdit())return;
   const id=b.dataset.planEdit||b.dataset.planStop,plan=activeAt(all(),getDate()).find(p=>p.id===id);if(!plan)return;
   if(b.dataset.planStop){if(window.confirm('Plan ab '+getDate()+' beenden? Frühere Fassungen bleiben erhalten.'))append({...plan,active:false});return}
   editId=id;$('#planName').value=plan.n;for(const key of slots)$('#plan-'+key).value=plan[key];$('#planFrequency').value=plan.frequency;$('#planWeekdays').value=plan.weekdays.map(d=>['So','Mo','Di','Mi','Do','Fr','Sa'][d]).join(', ');$('#planPurpose').value=plan.purpose;$('#planSave').textContent='Änderung ab diesem Tag speichern';$('#planCancel').hidden=false;
  };
  return Object.freeze({fill(){reset();if($('#medicationPlans').open)ready().then(ok=>{if(ok)render()})},render});
 }
 window.KSTMedicationPlans=Object.freeze({events,activeAt,scheduled,describe,valid,history,create});
})();
