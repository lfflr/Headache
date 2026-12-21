/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// Day form presentation. Loading, locking, calculations and persistence stay in main.js.
(() => {
 'use strict';
 function create({$,document,getAllDays,getDate,ensurePlans,wellbeing,emotions,factors,chips,getCurrentDay,onChange,enteredMean,nf,garmin}) {
  const dailyMedication=window.KSTDailyMedication.create({$,getCurrentDay,onChange,canEdit:()=>!$('#dailyMedicationAdd').disabled});
  const plans=window.KSTMedicationPlans?.create({$,getCurrentDay,getAllDays,getDate,ensureLoaded:ensurePlans,onChange,canEdit:()=>!$('#dailyMedicationAdd').disabled});
  function fillFields(d,e){
   const day=getCurrentDay();
   $('#d').value=d;
   const medicationOpen=$('#dailyMedicationDetails').open;dailyMedication.fill();if(medicationOpen)$('#dailyMedicationDetails').open=true;plans?.fill();
   $('#sleep').value=e.sleep??'';
   $('#garminSleep').value=day.garmin.sleep??'';
   $('#garminStress').value=day.garmin.stress??'';
   $('#garminRestingHr').value=day.garmin.restingHr??'';
   ['mo','mi','ab','note'].forEach(k=>$('#'+k).value=e[k]);
   chips('#c-emo',emotions,day.emo,onChange);
   chips('#c-tag',factors,day.tag,onChange);
   drawMoods();
   updatePartMean();
  }
  function drawMoods(){
   const day=getCurrentDay();
   const b=$('#moods');
   b.innerHTML='';
 wellbeing.forEach((m,i)=>{const x=document.createElement('button');x.type='button';x.className='kst-wellbeing-choice'+((day.wellbeing||wellbeing[5-(Number(day.mood)||0)])===m?' on':'');x.innerHTML='<span class="kst-battery" aria-hidden="true"><i style="width:'+((4-i)*25)+'%"></i></span><span>'+m+'</span>';
  x.setAttribute('aria-pressed',String(x.classList.contains('on')));
  x.onclick=()=>{
    const day=getCurrentDay();
    day.wellbeing=m;day.mood=5-i;
    drawMoods();onChange();
   };
   b.appendChild(x);
  });
 const flags=$('#wellbeingFlags');flags.innerHTML='';
 [['Krank','♨'],['Verletzt','✚']].forEach(([label,icon])=>{const x=document.createElement('button');x.type='button';x.className='kst-wellbeing-choice'+(day.healthFlags.includes(label)?' on':'');x.innerHTML='<span class="kst-flag-icon" aria-hidden="true">'+icon+'</span><span>'+label+'</span>';x.setAttribute('aria-pressed',String(day.healthFlags.includes(label)));x.onclick=()=>{const day=getCurrentDay();day.healthFlags=day.healthFlags.includes(label)?day.healthFlags.filter(v=>v!==label):[...day.healthFlags,label];drawMoods();onChange()};flags.appendChild(x)});
}
  function updatePartMean(){
 const day=getCurrentDay();if(!day)return;
 const st=enteredMean(day,'stress')??(Number(day.stress)||0);
 $('#dailyStress').value=String(Math.round(st));
 $('#strv').textContent=(day.stressSetDaily===true||enteredMean(day,'stress')!==null)?nf(st)+' / 10':'– / 10';
 $('#overall-mood-label').textContent='';
 const details=$('#garminDayDetails');if(details){details.hidden=!(garmin.fields.some(key=>garmin.read(day.garmin,key)!==null)||garmin.activityFields.some(key=>garmin.activityRead(day.garmin,key)!==null));details.innerHTML='<details><summary>Garmin: Schlaf, Stress und Aktivität</summary>'+garmin.dayDetails(day.garmin)+'</details>'}
 const imported=$('#garminImportedDetails');if(imported)imported.innerHTML=garmin.dayDetails(day.garmin);
 const gs=day.garmin?.stress;
 $('#garminCompare').textContent=gs==null||st===null?'Garmin-Stress und eigene Einschätzung werden unabhängig gespeichert.':'Vergleich: Eigener Stress '+nf(st)+'/10 · Garmin '+gs+'/100 (unterschiedliche Messmethoden).';
}
  return Object.freeze({fillFields,drawMoods,updatePartMean});
 }
 window.KSTDayView=Object.freeze({create});
})();
