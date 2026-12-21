/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/* Optional emotion diary. Stored only via authenticated Nextcloud API, never localStorage. */
(() => {
'use strict';
const categories = [
 ['Angst / Stress','#D6336C',['besorgt','skeptisch','Zweifel haben','misstrauisch','irritiert','durcheinander','verwirrt','ungeduldig','aufgeregt','angespannt','aufgewühlt','unruhig','nervös','gehemmt','unsicher','verunsichert','überfordert','überlastet','gestresst','eifersüchtig','entsetzt','schockiert','Angst haben','ängstlich'],'Es wird schiefgehen · Ich werde versagen · Das ist gefährlich'],
 ['Hoffnungslosigkeit','#6366B8',['mutlos','deprimiert','verzweifelt','hoffnungslos'],'Man kann nichts tun · Das lässt sich nicht ändern'],
 ['Ohnmacht','#F2672B',['blockiert','gelähmt','hilflos','ohnmächtig'],'Ich kann nichts tun · Ich kann das nicht ändern'],
 ['Scham','#D9638A',['sich schämen','peinlich berührt'],'Ich bin falsch · Mit mir stimmt etwas nicht'],
 ['Trauer','#8A7C82',['traurig','betrübt','enttäuscht','niedergeschlagen','bedrückt'],'Ich bekomme das Verlorene nicht wieder'],
 ['Ärger / Wut','#E03131',['ärgerlich','wütend','hasserfüllt','zornig','bestürzt','fassungslos','entrüstet','erschüttert','empört','geladen','aufgebracht','die Nase voll haben','etwas satt haben','widerwillig','trotzig','beleidigt','genervt','gereizt','Reizbarkeit'],'Das ist falsch · Das darf man nicht'],
 ['Freude / Glück','#2F9E5B',['erfreut','glücklich','motiviert','dankbar','erfüllt','zufrieden','begeistert','sicher','berührt','angetan','inspiriert','interessiert','ausgeglichen','entspannt','beruhigt','erleichtert'],'Das ist schön · Das ist gut · Das brauche ich'],
 ['Frust','#1E9AA6',['frustriert','resigniert','verbittert','entmutigt','un-/demotiviert'],'Meine Mühe ist sinnlos'],
 ['Unzufriedenheit','#C27C0E',['unzufrieden','schlecht gelaunt','unbefriedigt'],'Es ist nicht so, wie es sein soll'],
 ['Schuld','#9B4F9E',['schuldig','verpflichtet','verantwortlich'],'Ich habe etwas falsch gemacht · Ich bin schuld daran'],
 ['Einsamkeit','#2F7FD0',['einsam'],'Niemand interessiert sich für mich'],
 ['Gleichgültigkeit','#5B9AA0',['desinteressiert','gelangweilt','angeödet','lustlos','teilnahmslos','gefühllos','gleichgültig'],'Das ist mir nicht wichtig'],
 ['Ergänzend','#888780',['Panik','Ekel','Überraschung','Leere','Stolz','Liebe','Geborgenheit','Vorfreude','Hoffnung','Ambivalenz'],''],
];
const el=id=>document.getElementById(id);
const selected=new Map(),colors=new Map(),groups=new Map(),buttons=new Map(),counts=new Map();
let entries=[],loading=false,hasMore=false,nextOffset=0,queryGeneration=0,statsData=null;
// Preserve a generated entry ID across manual retries of identical content.
let pendingEmotionSave=null;
let editing=null,originalEdit=null;
const emotionFields={davor:'em-before',situation:'em-situation',gedanken:'em-thoughts',verhalten:'em-behavior'};
const berlinTime=new Intl.DateTimeFormat('sv-SE',{
 timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
});
function toBerlinInput(ts){return berlinTime.format(new Date(ts)).replace(' ','T');}
function returnToEntry(){
 if(el('t-m').hidden)return;
 const heading=el('em-form').hidden?el('em-new'):el('em-entry-title');
 heading.focus({preventScroll:true});
 heading.scrollIntoView({block:'start'});
}
function formContent(){
 const fields=Object.fromEntries(Object.entries(emotionFields).map(([field,id])=>[field,el(id).value.trim()]));
 return {...fields,emotions:[...selected].map(([name,pct])=>({name,pct}))};
}
function setEditing(entry){
 editing=entry;
 el('em-entry-title').textContent=entry?'Emotionseintrag bearbeiten':'Emotionstagebuch';
 el('em-time').value=toBerlinInput(entry?entry.ts:Date.now());
 el('em-status').textContent='';
 originalEdit=entry?JSON.stringify([formContent(),el('em-time').value]):null;
 if(entry)el('em-saved').textContent='';
 else{
  for(const toggle of el('em-categories').querySelectorAll('button.on')){
   toggle.classList.remove('on');
   toggle.setAttribute('aria-expanded','false');
  }
  for(const group of el('em-groups').children)group.hidden=true;
  hideHoverTip();
 }
}
function setFormOpen(open){
 el('em-form').hidden=!open;
 el('em-new').hidden=open;
 el('em-new').setAttribute('aria-expanded',String(open));
 el('em-cancel').hidden=!open;
}
function clearEmotionForm(){
 pendingEmotionSave=null;
 Object.values(emotionFields).forEach(id=>el(id).value='');
 reset();
 setEditing(null);
 setFormOpen(false);
}
function openEditor(entry){
 if(el('em-save').disabled)return;
 if(Object.values(emotionFields).some(id=>el(id).value.trim())||selected.size){
  if(!confirm('Den aktuellen Entwurf verwerfen?'))return;
 }
 pendingEmotionSave=null;
 reset();
 for(const [field,id] of Object.entries(emotionFields))el(id).value=entry[field]??'';
 for(const item of entry.emotions??[]){
  selected.set(item.name,item.pct);
  buttons.get(item.name)?.classList.add('on');
  buttons.get(item.name)?.setAttribute('aria-pressed','true');
 }
 renderSelection();
 setEditing(entry);
 setFormOpen(true);
 returnToEntry();
}
function newEmotionId(){
 const bytes=new Uint8Array(16);
 crypto.getRandomValues(bytes);
 return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
async function request(endpoint,payload){
 const result=await api(endpoint,payload);
 const data=result.j?.error==='session_unverified'
  ?{error:'Anmeldung nicht bestätigt'}:result.j||{error:'Netzwerkfehler'};
 return {ok:result.ok,data};
}
function node(tag,className,text){const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;}
let hoverTip=null;
function showHoverTip(target,text){
 if(window.matchMedia('(hover: hover)').matches===false)return;
 if(!hoverTip){hoverTip=node('div','kst-emotion-tooltip');hoverTip.setAttribute('role','tooltip');document.body.appendChild(hoverTip);}
 hoverTip.textContent=text;hoverTip.hidden=false;
 const rect=target.getBoundingClientRect(),width=hoverTip.offsetWidth,height=hoverTip.offsetHeight;
 hoverTip.style.left=Math.max(8,Math.min(rect.left,window.innerWidth-width-8))+'px';
 hoverTip.style.top=(rect.top-height-8>8?rect.top-height-8:rect.bottom+8)+'px';
}
function hideHoverTip(){if(hoverTip)hoverTip.hidden=true;}
window.addEventListener('scroll',hideHoverTip,{passive:true});
function renderSelection(){
 const holder=el('em-selected');holder.replaceChildren();
 counts.forEach((badge,group)=>{const total=[...selected.keys()].filter(name=>groups.get(name)===group).length;badge.textContent=String(total);badge.hidden=!total;});
 if(!selected.size){holder.appendChild(node('p','mu','Noch nichts ausgewählt.'));return;}
 selected.forEach((pct,name)=>{
  const row=node('div','kst-emotion-intensity');row.style.setProperty('--em-c',colors.get(name));
  row.appendChild(node('strong','',name));
  const input=node('input');input.type='range';input.min='0';input.max='100';input.step='5';input.value=String(pct);input.setAttribute('aria-label','Intensität '+name);
  const value=node('span','',pct+' %');input.oninput=()=>{selected.set(name,Number(input.value));value.textContent=input.value+' %';};
  row.append(input,value);holder.appendChild(row);
 });
}
function drawCategories(){
 categories.forEach(([name,color,feelings,thoughts])=>{
  const box=node('div','kst-emotion-group');box.hidden=true;
  const toggle=node('button','kst-emotion-category',name);toggle.type='button';toggle.style.setProperty('--em-c',color);
  const help=feelings.join(' · ');
  toggle.title=help;
  toggle.addEventListener('mouseenter',()=>showHoverTip(toggle,help));toggle.addEventListener('mouseleave',hideHoverTip);
  toggle.addEventListener('blur',hideHoverTip);
  const badge=node('span','kst-emotion-badge');badge.hidden=true;toggle.appendChild(badge);counts.set(name,badge);
  toggle.setAttribute('aria-expanded','false');
  toggle.onclick=()=>{box.hidden=!box.hidden;toggle.classList.toggle('on',!box.hidden);toggle.setAttribute('aria-expanded',String(!box.hidden));};
  box.appendChild(node('h3','',name));
  const hint=node('p','kst-emotion-hint',thoughts?'Typische Gedanken: '+thoughts:'');if(thoughts)box.appendChild(hint);
  const chips=node('div','kst-emotion-chips');
  feelings.forEach(feeling=>{
   colors.set(feeling,color);groups.set(feeling,name);
   const button=node('button','kst-emotion-chip',feeling);button.type='button';buttons.set(feeling,button);
   button.style.setProperty('--em-c',color);
   button.title=thoughts||feeling;
   button.addEventListener('mouseenter',()=>showHoverTip(button,button.title));button.addEventListener('mouseleave',hideHoverTip);
   button.onclick=()=>{
    if(selected.has(feeling))selected.delete(feeling);else selected.set(feeling,50);
    button.classList.toggle('on',selected.has(feeling));button.setAttribute('aria-pressed',String(selected.has(feeling)));
    renderSelection();
   };
   chips.appendChild(button);
  });box.appendChild(chips);el('em-categories').appendChild(toggle);el('em-groups').appendChild(box);
 });
 renderSelection();
}
function reset(){selected.clear();buttons.forEach(b=>{b.classList.remove('on');b.setAttribute('aria-pressed','false');});renderSelection();}
function fmt(ts){return new Date(ts).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Berlin'});}
function renderStats(){
 const target=el('em-stats');target.replaceChildren();
 if(!statsData?.withEmotions){target.appendChild(node('p','mu','Noch keine Emotionen für die Auswertung erfasst.'));return;}
 const all=new Map(),grouped=new Map(),total=statsData.mentions;
 (statsData.feelings||[]).forEach(e=>{
  all.set(e.name,{count:e.count,sum:e.sum});
  const g=groups.get(e.name)||'Ergänzend',b=grouped.get(g)||{count:0,sum:0};b.count+=e.count;b.sum+=e.sum;grouped.set(g,b);
 });
 target.appendChild(node('p','mu',statsData.withEmotions+' Einträge mit Emotionen · '+(total/statsData.withEmotions).toFixed(1).replace('.',',')+' Emotionen je Eintrag'));
 function bar(label,count,sum,percentage,color){
  const row=node('div','kst-emotion-stat');row.appendChild(node('span','',label));
  const track=node('div','kst-emotion-track'),fill=node('i');fill.style.background=color;fill.style.width=Math.max(1,percentage)+'%';track.appendChild(fill);
  row.append(track,node('span','',count+'× · Ø '+Math.round(sum/count)+' %'));target.appendChild(row);
 }
 target.appendChild(node('h3','','Häufigste Emotionen'));
 [...all].sort((a,b)=>b[1].count-a[1].count).slice(0,8).forEach(([name,o])=>bar(name,o.count,o.sum,o.sum/o.count,colors.get(name)||'#888780'));
 target.appendChild(node('h3','','Nach Emotionsgruppe'));
 [...grouped].sort((a,b)=>b[1].count-a[1].count).forEach(([name,o])=>bar(name,o.count,o.sum,100*o.count/total,categories.find(x=>x[0]===name)?.[1]||'#888780'));
}
function historyAction(symbol,label,action){
 const button=node('button','btn s kst-emotion-icon');
 button.type='button';
 button.dataset.action=action;
 button.setAttribute('aria-label',label);
 button.title=label;
 const icon=node('span','',symbol);
 icon.setAttribute('aria-hidden','true');
 button.appendChild(icon);
 return button;
}
const savedEmotionCollator=new Intl.Collator('de');

function renderSavedFeelings(emotions){
 const feelings=(Array.isArray(emotions)?emotions:[])
  .filter(item=>typeof item?.name==='string' && item.name.trim()!=='')
  .map(({name,pct})=>({name,pct:Number.isInteger(pct) && pct>=0 && pct<=100 ? pct : null}));
 if(!feelings.length)return node('span','','–');

 feelings.sort((a,b)=>(b.pct??-1)-(a.pct??-1) || savedEmotionCollator.compare(a.name,b.name));
 const list=node('ul','kst-emotion-saved-list');
 list.setAttribute('role','list');
 for(const {name,pct} of feelings){
  const row=node('li','kst-emotion-saved-row');
  const track=node('span','kst-emotion-saved-track');
  track.setAttribute('aria-hidden','true');
  if(pct!==null){
   const fill=node('span','kst-emotion-saved-fill');
   fill.style.inlineSize=pct+'%';
   fill.style.setProperty('--em-c',colors.get(name)||'#888780');
   track.appendChild(fill);
  }
  row.append(node('span','kst-emotion-saved-name',name),track,
   node('span','kst-emotion-saved-value',pct===null?'Keine Angabe':pct+' %'));
  list.appendChild(row);
 }
 return list;
}

function showEmotion(entry){
 const fields=[
  ['Datum und Uhrzeit',fmt(entry.ts)],['Was war davor?',entry.davor],['Situation',entry.situation],
  ['Gedanken',entry.gedanken],['Verhalten',entry.verhalten],
 ];
 const feelings=node('dd');
 feelings.appendChild(renderSavedFeelings(entry.emotions));
 el('em-view-content').replaceChildren(...fields.flatMap(([label,value])=>[
  node('dt','',label),node('dd','',value||'–'),
 ]),node('dt','','Gefühle'),feelings);
 el('em-view').showModal();
}
function renderHistory(){
 const target=el('em-history');target.replaceChildren();el('em-history-label').textContent='Tabellarische Auswertung ('+entries.length+(statsData?' von '+statsData.total:hasMore?'+':'')+' Einträge)';
 if(!entries.length){target.appendChild(node('p','mu','Keine Einträge im gewählten Zeitraum.'));return;}
 const printing=el('app-content')?.classList.contains('kst-print-emotion');
 const scroller=node('div','kst-emotion-table-scroll');
 const table=node('table','kst-emotion-table');
 const thead=node('thead'),header=node('tr');
 (printing?['Datum','Vorher','Situation','Gedanken','Verhalten','Gefühle']:['Datum','Vorher','Situation','Gedanken','Verhalten','Gefühle','Aktion']).forEach((label,i)=>{
  const th=node('th',i===6?'kst-emotion-actions-cell':'',label);th.scope='col';header.appendChild(th);
 });
 thead.appendChild(header);table.appendChild(thead);
 const tbody=node('tbody');
 entries.forEach(entry=>{
  const tr=node('tr');
  const dateCell=node('td','kst-emotion-date',fmt(entry.ts));dateCell.dataset.label='Datum';tr.appendChild(dateCell);
  [entry.davor,entry.situation,entry.gedanken,entry.verhalten].forEach((value,i)=>{const cell=node('td','',value||'–');cell.dataset.label=['Vorher','Situation','Gedanken','Verhalten'][i];tr.appendChild(cell);});
  const feelings=node('td','kst-emotion-feelings');
  feelings.dataset.label='Gefühle';
  feelings.appendChild(renderSavedFeelings(entry.emotions));
  tr.appendChild(feelings);
  if(!printing){
   const action=node('td','kst-emotion-actions-cell');action.dataset.label='Aktion';
   const buttons=node('div','kst-emotion-row-actions');
   action.appendChild(buttons);
   if(typeof entry.editVersion==='string' && /^[a-f0-9]{64}$/.test(entry.editVersion)){
    const edit=historyAction('✎','Bearbeiten','edit');
    edit.onclick=()=>openEditor(entry);
    buttons.appendChild(edit);
    const del=historyAction('×','Löschen','delete');
    del.classList.add('kst-action-delete');
    del.onclick=async()=>{
     if(!confirm('Diesen Emotionseintrag löschen?'))return;
     const r=await request('emotions/delete',{id:entry.id});if(!r.ok){el('em-report-status').textContent=r.data.error||'Löschen fehlgeschlagen';return;}
     if(editing?.id===entry.id){
      clearEmotionForm();
     }
     await load(true);
    };buttons.appendChild(del);
   }else{
    const view=node('button','btn s','Ansehen');
    view.type='button';
    view.dataset.action='view';
    view.onclick=()=>showEmotion(entry);
    buttons.appendChild(view);
    const status=entry.editVersion===null?'Eintrag gesperrt':'Bearbeitungsstatus nicht verfügbar';
    buttons.appendChild(node('span','mu kst-emotion-locked',status));
   }
   tr.appendChild(action);
  }
  tbody.appendChild(tr);
 });
 table.appendChild(tbody);scroller.appendChild(table);target.appendChild(scroller);
}
async function load(reset=false){
 // A refresh after a write must supersede any in-flight history page.
 if(loading&&!reset)return;
 loading=true;
 const generation=++queryGeneration,period=el('em-period').value,offset=reset?0:nextOffset;
 const begin=performance.now();
 const work=[request('emotions?period='+encodeURIComponent(period)+'&offset='+offset)];
 if(reset||statsData===null)work.push(request('emotions/stats?period='+encodeURIComponent(period)));
 const [r,s]=await Promise.all(work);
 if(generation!==queryGeneration)return;
 loading=false;
 if(!r.ok){el('em-report-status').textContent=r.data.error||'Einträge konnten nicht geladen werden';return;}
 const list=Array.isArray(r.data.entries)?r.data.entries:[];
 entries=reset?list:entries.concat(list);
 nextOffset=r.data.nextOffset??(offset+list.length);hasMore=!!r.data.hasMore;
 el('em-more').hidden=!hasMore;
 if(s){if(s.ok){statsData=s.data;renderStats();}else el('em-report-status').textContent=s.data.error||'Statistik konnte nicht geladen werden';}
 renderHistory();
 const duration=Math.round(performance.now()-begin);
 el('em-performance').textContent='Abfrage: '+(r.data.queryMs??'?')+' ms (Server) · '+duration+' ms (gesamt)'+(s?.ok?' · Statistik: '+s.data.queryMs+' ms (Server)':'');
}
function csvCell(value){const t=String(value??'');return '"'+(/^[\u0000-\u0020\u00a0\ufeff]*[=+\-@]|^[\t\r\n]/.test(t)?"'":'')+t.replace(/"/g,'""')+'"';}
function saveCsv(records){const rows=[['Datum','Uhrzeit','Was war davor','Situation','Gedanken','Emotionen','Verhalten']];
 records.forEach(e=>{const d=new Date(e.ts);rows.push([d.toLocaleDateString('de-DE',{timeZone:'Europe/Berlin'}),d.toLocaleTimeString('de-DE',{timeZone:'Europe/Berlin'}),e.davor,e.situation,e.gedanken,(e.emotions||[]).map(m=>m.name+' ('+m.pct+' %)').join(', '),e.verhalten]);});
 const blob=new Blob(['\ufeff'+rows.map(row=>row.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'});
 const url=URL.createObjectURL(blob),link=node('a');link.href=url;link.download='emotionstagebuch.csv';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
async function allForExport(period=el('em-period').value){
 const session=window.KSTSession,epoch=session?.epoch;
 const all=[];let offset=0;
 for(let i=0;i<200;i++){
  const r=await request('emotions?period='+encodeURIComponent(period)+'&offset='+offset);
  if(session&&!session.isCurrent(epoch))throw new Error('Anmeldung nicht bestätigt');
  if(!r.ok)throw new Error(r.data.error||'Exportdaten konnten nicht geladen werden');
  const batch=Array.isArray(r.data.entries)?r.data.entries:[];
  all.push(...batch);offset=r.data.nextOffset??(offset+batch.length);
  if(!r.data.hasMore)return all;
  if(!batch.length)throw new Error('Unvollständige Exportdaten');
 }
 throw new Error('Exportumfang zu groß');
}
function init(){
 if(!el('em-categories'))return;
 el('em-time').value=toBerlinInput(Date.now());
 drawCategories();load(true);
 el('em-new').onclick=()=>{
  if(el('em-save').disabled)return;
  clearEmotionForm();
  el('em-saved').textContent='';
  setFormOpen(true);
  returnToEntry();
 };
 el('em-period').onchange=()=>{statsData=null;nextOffset=0;entries=[];el('em-stats').replaceChildren();load(true);};
 el('em-more').onclick=()=>load(false);
 el('em-reset').onclick=reset;
 const viewDialog=el('em-view');
 viewDialog.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return;
  event.preventDefault();
  event.stopPropagation();
  viewDialog.close();
 });
 el('em-cancel').onclick=()=>{
  clearEmotionForm();returnToEntry();
 };
 el('em-thought-toggle').onchange=e=>el('em-groups').classList.toggle('kst-emotion-show-hints',e.target.checked);
 el('em-save').onclick=async()=>{
  el('em-saved').textContent='';
  const payload=formContent();
  if(editing && originalEdit===JSON.stringify([payload,el('em-time').value])){
   clearEmotionForm();
   returnToEntry();
   el('em-saved').textContent='Keine Änderungen.';
   return;
  }
  if(!payload.emotions.length&&!payload.davor&&!payload.situation&&!payload.gedanken&&!payload.verhalten){el('em-status').textContent='Bitte Situation beschreiben oder eine Emotion wählen';return;}
  const timeField=el('em-time');
  if(!timeField.reportValidity())return;
  const editingEntry=editing;
  if(editingEntry){
   payload.edit={id:editingEntry.id,version:editingEntry.editVersion,localTime:timeField.value};
  }else{
   payload.localTime=timeField.value;
   const fingerprint=JSON.stringify(payload);
   if(!pendingEmotionSave||pendingEmotionSave.fingerprint!==fingerprint){
    pendingEmotionSave={fingerprint,id:newEmotionId()};
   }
   payload.entryId=pendingEmotionSave.id;
  }
  const button=el('em-save');button.disabled=true;
  el('em-status').textContent='Wird gespeichert …';
  el('em-cancel').disabled=true;
  try{
   const r=await request(editingEntry?'emotions/edit':'emotions',payload);
   if(!r.ok){el('em-status').textContent=r.data.error||'Speichern fehlgeschlagen';return;}
   if(editingEntry && r.data.updated!==true){
    el('em-status').textContent='Der Server hat die Änderung nicht bestätigt. Bitte Seite neu laden und Eintrag prüfen.';
    return;
   }
   pendingEmotionSave=null;
   clearEmotionForm();
   el('em-saved').textContent=editingEntry?'Änderungen gespeichert.':'Emotionseintrag gespeichert.';
   returnToEntry();
   await load(true);
  }finally{
   button.disabled=false;
   el('em-cancel').disabled=false;
  }
 };
 el('em-export-csv').onclick=async()=>{
  const session=window.KSTSession,epoch=session?.epoch;
  try{
   const records=await allForExport();
   if(!session||session.isCurrent(epoch))saveCsv(records);
  }catch(e){el('em-report-status').textContent=e.message;}
 };
 el('em-export-pdf').onclick=async()=>{
  const session=window.KSTSession,epoch=session?.epoch;
  const from=el('em-pdf-from').value,to=el('em-pdf-to').value;
  if((from&&!to)||(!from&&to)||(from&&to&&from>to)){
   el('em-report-status').textContent='Bitte einen vollständigen, gültigen PDF-Zeitraum wählen.';return;
  }
  let all;try{all=await allForExport(from?'all':el('em-period').value);}catch(e){el('em-report-status').textContent=e.message;return;}
  if(session&&!session.isCurrent(epoch))return;
  if(from){
   const berlinDate=ts=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ts));
   all=all.filter(e=>{const d=berlinDate(e.ts);return d>=from&&d<=to;});
  }
  if(!all.length){el('em-report-status').textContent='Keine Emotionseinträge im gewählten PDF-Zeitraum.';return;}
  const previous=entries,previousHasMore=hasMore;entries=all;hasMore=false;
  const app=document.getElementById('app-content');app.classList.add('kst-print-emotion');renderHistory();
  if(from)app.classList.add('kst-print-custom-range');
  const heading=document.createElement('p');heading.className='kst-emotion-print-heading';heading.textContent='Emotionstagebuch · '+(from?'Zeitraum: '+from+' bis '+to:'Auswertung: '+el('em-period').selectedOptions[0].textContent)+' · erstellt am '+new Date().toLocaleDateString('de-DE');
  el('em-history').prepend(heading);
  const details=[...document.querySelectorAll('#t-m details')],state=details.map(x=>x.open);
  details.forEach(x=>x.open=true);
  window.addEventListener('afterprint',()=>{app.classList.remove('kst-print-emotion','kst-print-custom-range');details.forEach((x,i)=>x.open=state[i]);entries=previous;hasMore=previousHasMore;renderHistory();},{once:true});
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
   if(!session||session.isCurrent(epoch))window.print();
   else window.dispatchEvent(new Event('afterprint'));
  }));
 };
}
let initialized=false;
window.addEventListener('kst:session-suspended',()=>{
 if(initialized&&el('em-view').open)el('em-view').close();
});
window.addEventListener('kst:session-ready',()=>{
 if(initialized&&!el('t-m').hidden)void load(true);
});
// Keep optional emotion history and its statistics entirely off the startup path.
window.KSTEmotion={activate(){if(initialized)return;initialized=true;init();},
 // Export is available even when the optional Emotion tab has not been opened.
 allForBackup:async()=> (await allForExport('all')).map(({editVersion,...entry})=>entry)};
})();
