/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// Calendar DOM rendering only; navigation, marker caches and loading stay in main.js.
(() => {
 'use strict';
 function create({$,document,p2,fd,onDaySelect,onAttackSelect}) {
  function renderDay({month,today,selected,dayRecorded,attacks,complaints}){
 const grid=$('#cal-grid');if(!grid)return;
 if(!/^\d{4}-\d{2}$/.test(month))return;
 const [year,mon]=month.split('-').map(Number);
 const first=new Date(year,mon-1,1);
 const count=new Date(year,mon,0).getDate();
 const offset=(first.getDay()+6)%7;
 $('#cal-month').textContent=new Intl.DateTimeFormat('de-DE',{month:'long',year:'numeric'}).format(first);
 grid.replaceChildren();
 for(let i=0;i<offset;i++){
  const spacer=document.createElement('span');spacer.className='kst-cal-empty';spacer.setAttribute('aria-hidden','true');grid.appendChild(spacer);
 }
 for(let n=1;n<=count;n++){
  const date=month+'-'+p2(n),hasDay=dayRecorded(date),hasAttack=attacks.has(date);
  const b=document.createElement('button');b.type='button';b.className='kst-cal-day';b.textContent=String(n);
  if(date===selected){b.classList.add('selected');b.setAttribute('aria-pressed','true')}else b.setAttribute('aria-pressed','false');
  if(date===today){b.classList.add('today');b.setAttribute('aria-current','date')}
  // Missing entries stay unfilled; headache takes precedence over diffuse complaints.
  const hasComplaint=!hasAttack&&complaints.has(date);
  if(hasAttack||hasComplaint||hasDay)b.classList.add(hasAttack?'kst-headache-day':hasComplaint?'kst-complaint-day':'kst-clear-day');
  b.setAttribute('aria-label',fd(date)+(date===today?', heute':'')+(hasDay?', Tageseintrag vorhanden':'')+(hasAttack?', Kopfschmerztag':hasComplaint?', diffuse Beschwerde':hasDay?', beschwerdefreier Tag':', kein gespeicherter Eintrag'));
  b.onclick=()=>onDaySelect(date);grid.appendChild(b);
 }
}
  function renderAttack({month,today,selected,attacks,complaints,dayRecorded=()=>false}){
 const grid=$('#cal-grid-a');if(!grid)return;
 if(!/^\d{4}-\d{2}$/.test(month))return;
 const [year,mon]=month.split('-').map(Number);
 const first=new Date(year,mon-1,1);
 const count=new Date(year,mon,0).getDate();
 const offset=(first.getDay()+6)%7;
 $('#cal-month-a').textContent=new Intl.DateTimeFormat('de-DE',{month:'long',year:'numeric'}).format(first);
 grid.replaceChildren();
 for(let i=0;i<offset;i++){
  const spacer=document.createElement('span');spacer.className='kst-cal-empty';spacer.setAttribute('aria-hidden','true');grid.appendChild(spacer);
 }
 for(let n=1;n<=count;n++){
  const date=month+'-'+p2(n),hasAttack=attacks.has(date),hasDay=dayRecorded(date);
  const b=document.createElement('button');b.type='button';b.className='kst-cal-day';b.textContent=String(n);
  if(date===selected){b.classList.add('selected');b.setAttribute('aria-pressed','true')}
  else b.setAttribute('aria-pressed','false');
  if(date===today){b.classList.add('today');b.setAttribute('aria-current','date')}
  const hasComplaint=!hasAttack&&complaints.has(date);
  if(hasAttack||hasComplaint||hasDay)b.classList.add(hasAttack?'kst-headache-day':hasComplaint?'kst-complaint-day':'kst-clear-day');
  b.setAttribute('aria-label',fd(date)+(date===today?', heute':'')+(hasDay?', Tageseintrag vorhanden':'')+(hasAttack?', Kopfschmerztag':hasComplaint?', diffuse Beschwerde':hasDay?', beschwerdefreier Tag':', kein gespeicherter Eintrag'));
  b.onclick=()=>onAttackSelect(date);
  grid.appendChild(b);
 }
}
  return Object.freeze({renderDay,renderAttack});
 }
 window.KSTCalendarViews=Object.freeze({create});
})();
