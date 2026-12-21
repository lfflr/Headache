/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
(() => {
 'use strict';
 const purposes=Object.freeze({prophylaxis:'Prophylaxe',regular:'Dauermedikation'});
 const valid = rows => Array.isArray(rows)&&rows.length<=30&&rows.every(m=>m&&typeof m==='object'&&!Array.isArray(m)&&Object.keys(m).length===3&&typeof m.purpose==='string'&&typeof m.n==='string'&&m.n.trim().length>0&&m.n.length<=120&&typeof m.dose==='string'&&m.dose.length<=80&&Object.hasOwn(purposes,m.purpose));
 const describe = rows => (rows||[]).map(m=>m.n+(m.dose?' · '+m.dose:'')+' · '+(purposes[m.purpose]||'Unbekannt')).join('; ');
 function create({$,getCurrentDay,onChange,canEdit,confirm=message=>window.confirm(message)}){
  const esc=window.KSTUtils.esc;
  function render(){
   $('#dailyMedicationRows').innerHTML=(getCurrentDay().dailyMedications||[]).map((m,i)=>'<div class="kst-daily-med-row"><span>'+esc(describe([m]))+'</span><button type="button" data-daily-remove="'+i+'" aria-label="Einnahme '+esc(m.n)+' entfernen">✕</button></div>').join('');
  }
  function fill(){
   $('#dailyMedicationName').value='';$('#dailyMedicationDose').value='';$('#dailyMedicationPurpose').value='prophylaxis';$('#dailyMedicationStatus').textContent='';$('#dailyMedicationDetails').open=!!getCurrentDay().dailyMedications?.length;render();
  }
  $('#dailyMedicationAdd').onclick=()=>{
   if(!canEdit())return;
   const day=getCurrentDay(),next=[...(day.dailyMedications||[]),{n:$('#dailyMedicationName').value.trim(),dose:$('#dailyMedicationDose').value.trim(),purpose:$('#dailyMedicationPurpose').value}];
   if(!valid(next)){$('#dailyMedicationStatus').textContent='Präparat angeben (max. 120 Zeichen), Dosis max. 80 Zeichen; höchstens 30 Einnahmen pro Tag.';return}
   day.dailyMedications=next;fill();onChange();
  };
  $('#dailyMedicationRows').onclick=event=>{
   const button=event.target.closest('[data-daily-remove]');if(!button||!canEdit())return;
   const index=Number(button.dataset.dailyRemove),rows=getCurrentDay().dailyMedications||[];
   if(!Number.isInteger(index)||!rows[index]||!confirm('Diese dokumentierte Einnahme entfernen?'))return;
   getCurrentDay().dailyMedications=rows.filter((_,i)=>i!==index);render();onChange();
  };
  return Object.freeze({fill,render});
 }
 function history(days,from,to){
  const esc=window.KSTUtils.esc;
  const rows=Object.entries(days).filter(([date])=>date>=from&&date<=to).sort(([a],[b])=>b.localeCompare(a)).flatMap(([date,day])=>(day.dailyMedications||[]).map(m=>'<tr><td>'+esc(date)+'</td><td>'+esc(m.n)+'</td><td>'+esc(m.dose||'Nicht erfasst')+'</td><td>'+esc(purposes[m.purpose]||'Unbekannt')+'</td></tr>'));
  return '<p class="mu">Tatsächlich dokumentierte Einnahmen im gewählten Zeitraum, unabhängig von Attackenfiltern. Keine automatisch angenommenen Einnahmen; getrennt von Akutmedikation und MÜK-Gruppenzählung.</p>'+(rows.length?'<div class="wrap"><table><thead><tr><th>Tag</th><th>Präparat</th><th>Dosis</th><th>Zweck</th></tr></thead><tbody>'+rows.join('')+'</tbody></table></div>':'<p>Keine Prophylaxe oder Dauermedikation dokumentiert.</p>');
 }
 window.KSTDailyMedication=Object.freeze({purposes,valid,describe,create,history});
})();
