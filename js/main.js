/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const G={orte:['Stirn','Schläfe','Obere Kopfhälfte','Hinterkopf','Einseitig','Beidseitig','Augen'],
sym:['Verstärkung bei körperlicher Aktivität','Übelkeit','Erbrechen','Lichtempfindlichkeit','Lärmempfindlichkeit','Geruchsempfindlichkeit','Schwindel','Konzentrationsstörungen','Müdigkeit/Erschöpfung','Migräneaura','Spannungsgefühl','Sehstörungen','Gefühlsstörungen','Sprachstörungen','Restbeschwerden'],
emo:['Ruhig','Erholt','Gestresst','Froh','Ängstlich','Traurig','Gereizt','Überfordert','Angespannt','Aufgeregt'],
tag:['Wenig geschlafen','Mahlzeit ausgelassen','Wenig getrunken','Viel Bildschirm','Laufen','Rad','Rolle','Kraft','Schwimmen','Klettern','Mittagsruhe','Mit Kids drinnen','Mit Kids draußen','Wenig draußen','Koffein','Alkohol','Wetterwechsel','Menstruation','Konflikt'],
imp:['Arbeit/Schule ausgefallen','Haushalt/Freizeit ausgefallen','Arztbesuch','Notaufnahme','Krankenhaus über Nacht'],
onset:['Plötzlich','Stressinduziert','Nach dem Aufwachen','Im Tagesverlauf stärker werdend','Ggf. Flüssigkeitsmangel','Müdigkeit','Konzentrationsprobleme','Nackenbeschwerden','Stimmungsschwankungen']};
const WELLBEING=['Top','Gut','Normal','Müde','Erschöpft'];
// All 0–10 sliders use the same visual scale and whole-number steps.

const $=s=>document.querySelector(s);
let db={days:{},attacks:[]};
const dayDraft=window.KSTEntryDrafts.createDay();
const daySaveStates=new Map();
const saves=window.KSTSaveCoordinator.create({getDatabase:()=>db,hasFullSnapshot:()=>fullSnapshotLoaded,
 api:(...args)=>api(...args),setStatus:message=>{$('#sv').textContent=message;$('#kst-retry-save').hidden=!saves.dirty},toast:message=>toast(message),
 onInvalidateAttacks:()=>{attackViewCache=null},onRejectedChange:count=>{const notice=$('#rejectedNotice');if(notice)notice.hidden=count===0},
 onEntryState:(section,id,state)=>{
  if(section!=='days')return;
  daySaveStates.set(id,state);
  if(id===dayDraft.date)renderDaySave();
 },
 isSyncEnabled:()=>syncEnabled,syncAll:(...args)=>syncAll(...args),setTimeout,clearTimeout,t:window.t});
const {persist,sendSave,rejectedDrafts}=saves;
// Reuse derived attack indexes until an attack changes or a snapshot is loaded.
let attackViewCache=null;
const countsAsAttack=a=>a.pain===null||Number(a.pain)>0||(a.painProgress||[]).some(p=>Number(p.pain)>0)||(a.meds||[]).some(m=>String(m.n||'').trim()&&(Number(m.c)>0||(m.intakes||[]).length>0));
const zeroPain=a=>a.pain!=null&&a.pain!==''&&Number(a.pain)===0&&!countsAsAttack(a);
const painLabel=value=>value==null?'–':value+'/10';
function attackView(){
 if(!attackViewCache){
  // Keep hydrated lists consistent with server pages: start DESC, string ID DESC.
  const sorted=[...db.attacks].sort((a,b)=>{
   const startOrder=a.start<b.start?1:a.start>b.start?-1:0;
   if(startOrder)return startOrder;
   const left=String(a.id??''),right=String(b.id??'');
   return left<right?1:left>right?-1:0;
  });
  attackViewCache={sorted,
   dates:new Set(sorted.filter(countsAsAttack).map(a=>String(a.start||'').slice(0,10))),
   complaints:new Set(sorted.filter(zeroPain).map(a=>String(a.start||'').slice(0,10)))};
 }
 return attackViewCache;
}
// The first screen reads only today's entry and current-month date markers.
let fullSnapshotLoaded=false,fullSnapshotTask=null,initialDay=null,monthMarkers=null,pendingDaySelection=null;
const loadedDayKeys=new Set(),monthMarkerCache=new Map();
const readTasks=window.KSTReadTaskCoordinator.create();
let monthNavigationToken=0;
function readStatusDone(){
 if(!saves.isBusy)$('#sv').textContent=fullSnapshotLoaded
  ?window.t('headache','Historische Daten geladen')
  :window.t('headache','Daten bei Bedarf geladen · Änderungen werden automatisch gespeichert');
}
async function flushBeforeRead(){
 const epoch=window.KSTSession?.epoch;
 for(let i=0;i<200&&saves.isBusy&&sessionCurrent(epoch);i++){
  if(!await sendSave(true)&&!saves.isSaving&&saves.dirty){
   $('#sv').textContent=window.t('headache','Bitte Änderungen speichern, bevor weitere Daten geladen werden.');
   return false;
  }
 }
 return sessionCurrent(epoch)&&!saves.isBusy;
}
async function fetchMonthMarkers(month){
 if(fullSnapshotLoaded)return true;
 if(monthMarkerCache.has(month))return true;
 if(!await flushBeforeRead())return false;
 const revision=db._revision;
 const r=await api('month/'+month),p=r.j;
 if(!r.ok||p?.month!==month||!Array.isArray(p.days)||!Array.isArray(p.attacks)||!Number.isInteger(p._revision)){
  toast(window.t('headache','Monatsübersicht konnte nicht geladen werden'));return false;
 }
 if(fullSnapshotLoaded)return true;
 if(revision!==db._revision||p._revision!==db._revision){
  // Other sessions may have changed the data. Hydrate consistently instead of
  // merging markers that belong to a different server revision.
  return ensureFullSnapshot();
 }
 const markers={month,days:new Set(p.days),attacks:new Set(p.attacks),complaints:new Set(p.complaints||[])};
 monthMarkerCache.set(month,markers);monthMarkers=markers;
 return true;
}
function loadMonthMarkers(month){
 return readTasks.run('month:'+month,()=>fetchMonthMarkers(month));
}
async function fetchDayOnDemand(date){
 if(fullSnapshotLoaded||loadedDayKeys.has(date))return true;
 if(!await flushBeforeRead())return false;
 const revision=db._revision;
 const r=await api('day/'+date),p=r.j;
 if(!r.ok||p?.date!==date||!(p.entry===null||(p.entry&&typeof p.entry==='object'&&!Array.isArray(p.entry)))||!Number.isInteger(p._revision)){
  toast(window.t('headache','Tageseintrag konnte nicht geladen werden'));return false;
 }
 if(fullSnapshotLoaded)return true;
 if(revision!==db._revision||p._revision!==db._revision)return ensureFullSnapshot();
 if(p.entry)db.days[date]=p.entry;
 if(p.garmin){db.garminHistory=db.garminHistory||{};db.garminHistory[date]=p.garmin}
 loadedDayKeys.add(date);
 return true;
}
function loadDayOnDemand(date){
 return readTasks.run('day:'+date,()=>fetchDayOnDemand(date));
}
async function ensureFullSnapshot(){
 if(fullSnapshotLoaded)return true;
 if(fullSnapshotTask)return fullSnapshotTask;
 fullSnapshotTask=(async()=>{
  // A background fetch must never replace local unsaved edits.
  const epoch=window.KSTSession?.epoch;
  for(let attempts=0;saves.isBusy&&attempts<200&&sessionCurrent(epoch);attempts++){
   const before=db._revision;
   const done=await sendSave(true);
   if(done)break;
   if(db._revision===before){toast(window.t('headache','Änderungen konnten nicht gesichert werden'));return false}
  }
  if(saves.isBusy||!sessionCurrent(epoch))return false;
  const localRevision=saves.revision;
  const r=await api('load');
  if(!r.ok){toast(window.t('headache','Historische Daten konnten nicht geladen werden'));return false}
  if(r.j&&Array.isArray(r.j.days)&&r.j.days.length===0)r.j.days={};
  if(!r.j||!r.j.days||typeof r.j.days!=='object'||Array.isArray(r.j.days)||!Array.isArray(r.j.attacks)){
   toast(window.t('headache','Ungültige Datenantwort beim Nachladen'));return false;
  }
  if(saves.revision!==localRevision){toast(window.t('headache','Zwischenzeitliche Änderungen – bitte erneut öffnen'));return false}
  db=r.j;fullSnapshotLoaded=true;monthMarkers=null;monthMarkerCache.clear();loadedDayKeys.clear();normalize();
  $('#sv').textContent=window.t('headache','{days} Tageseinträge und {attacks} Attacken geladen',{days:Object.keys(db.days).length,attacks:db.attacks.length});
  return true;
 })();
 try{return await fullSnapshotTask}finally{fullSnapshotTask=null}
}
let calendarMonth=null;
let attackCalendarMonth=null,attackCalendarDate=null;
window.addEventListener('kst:before-suspend',()=>{
 if(saves.hasTimer&&!saves.isSaving)void sendSave();
});
window.addEventListener('kst:session-suspended',()=>{
 saves.cancelTimer();
 $('#kst-retry-save').hidden=!saves.dirty;
 renderDaySave();
});
window.addEventListener('beforeunload',event=>{
 if(saves.rejectedCount||saves.dirty){event.preventDefault();event.returnValue=''}
});
async function start(){
 const epoch=window.KSTSession?.epoch;
 const preferencesPromise=loadPreferences();
 const today=ymd(new Date()),month=today.slice(0,7);
 initialDay=today;attackCalendarDate=today;attackCalendarMonth=month;
 const boot=await api('bootstrap/'+today);
 if(!sessionCurrent(epoch))return;
 let dayResponse,monthResponse;
 if(boot.ok&&boot.j?.date===today&&boot.j?.month===month
  &&Array.isArray(boot.j.days)&&Array.isArray(boot.j.attacks)
  &&Number.isInteger(boot.j._revision)){
  dayResponse={ok:true,j:{date:today,entry:boot.j.entry,garmin:boot.j.garmin,_revision:boot.j._revision}};
  monthResponse={ok:true,j:{month,days:boot.j.days,attacks:boot.j.attacks,complaints:boot.j.complaints||[],_revision:boot.j._revision}};
 }else{
  // A running instance may still have the former route cache. Keep startup
  // compatible without weakening the partial-save revision safeguards.
  [dayResponse,monthResponse]=await Promise.all([api('day/'+today),api('month/'+month)]);
 }
 if(!sessionCurrent(epoch))return;
 const dayPayload=dayResponse.j,monthPayload=monthResponse.j;
 const dayValid=dayResponse.ok&&dayPayload?.date===today
  &&(dayPayload.entry===null||(dayPayload.entry&&typeof dayPayload.entry==='object'&&!Array.isArray(dayPayload.entry)))
  &&Number.isInteger(dayPayload._revision);
 const monthValid=monthResponse.ok&&monthPayload?.month===month
  &&Array.isArray(monthPayload.days)&&Array.isArray(monthPayload.attacks)
  &&Number.isInteger(monthPayload._revision);
 if(dayValid&&monthValid&&dayPayload._revision===monthPayload._revision){
  db={days:{},attacks:[],legacy:[],garminHistory:{},_revision:dayPayload._revision};
  if(dayPayload.entry)db.days[today]=dayPayload.entry;
  if(dayPayload.garmin)db.garminHistory[today]=dayPayload.garmin;
  monthMarkers={month,days:new Set(monthPayload.days),attacks:new Set(monthPayload.attacks),complaints:new Set(monthPayload.complaints||[])};
  monthMarkerCache.set(month,monthMarkers);loadedDayKeys.add(today);
  normalize();
 }else if(!await ensureFullSnapshot()){
  if(!sessionCurrent(epoch))return;
  toast(window.t('headache','Daten konnten nicht geladen werden'));
  $('#sv').textContent=window.t('headache','Ladefehler – keine Änderungen vornehmen.');
  return;
 }
 if(!sessionCurrent(epoch))return;
 $('#app').hidden=false;
 // An optional preference request must not hold the daily form hostage.
 void preferencesPromise;
 $('#garminFrom').value=addD(today,-89);$('#garminTo').value=today;
 fillDay(today);$('#impD').value=today;
 if(!fullSnapshotLoaded)$('#sv').textContent=window.t('headache','Heutiger Eintrag geladen · Weitere Daten werden bei Bedarf geladen');
}

function sessionCurrent(epoch){
 return !window.KSTSession||window.KSTSession.isCurrent(epoch);
}
let startupTask=null;
function startWhenReady(){
 if(startupTask||!$('#app').hidden)return;
 const epoch=window.KSTSession?.epoch;
 startupTask=start().finally(()=>{
  startupTask=null;
  if(window.KSTSession?.ready&&!sessionCurrent(epoch))startWhenReady();
 });
}
window.addEventListener('kst:session-ready',()=>{
 renderDaySave();
 if($('#app').hidden)startWhenReady();
 else if(!preferencesLoaded)void loadPreferences();
});
// Wait until the rest of the script has initialized its const helpers.
queueMicrotask(()=>window.KSTSession?window.KSTSession.verify():startWhenReady());
async function loadGarminStatus(){
 const r=await api('garmin/status');
 const allowed=r.ok&&r.j.allowed===true;
 $('#garminHistoryFetch').disabled=!allowed||!r.j.configured;
 $('#garminKey').disabled=$('#garminConnect').disabled=!allowed;
 if(r.ok&&!allowed){
  $('#garminStatus').textContent='Garmin ist für dieses Konto deaktiviert. Die Administration kann ein persönliches Konto freischalten.';
  $('#garminFetch').disabled=true;
  $('#garminAutoStatus').textContent='Kein automatischer Abruf.';
  $('#garminLastSync').textContent='';
  return;
 }
 $('#garminStatus').textContent=!r.ok?'Garmin-Status konnte nicht geladen werden.':r.j.configured?'Garmin API-Schlüssel verschlüsselt hinterlegt.':'Noch kein Garmin API-Schlüssel hinterlegt.';
 $('#garminFetch').disabled=!r.ok||!r.j.configured;
 $('#garminLastSync').textContent='Letzte erfolgreiche Synchronisation: '+(r.ok?window.KSTUtils.formatSyncTime(r.j.lastSuccess):'Status nicht verfügbar.');
 const auto=$('#garminAutoStatus');
 if(!r.ok)auto.textContent='Status des automatischen Imports nicht verfügbar.';
 else if(!r.j.configured)auto.textContent='Automatischer Tagesimport inaktiv (kein Garmin-Schlüssel).';
 else {
  const s=r.j.autoImport||{},date=t=>window.KSTUtils.formatSyncTime(t);
  auto.textContent='Automatischer Import: täglich über Nextcloud-Hintergrundjobs. Letzter erfolgreicher Import: '+date(s.lastSuccess)
    +(s.state==='failed'?' · Letzter Versuch fehlgeschlagen; bestehende Daten bleiben erhalten.':'')
    +(s.lastAttempt?' · Letzter Versuch: '+date(s.lastAttempt):'')
    +(s.state==='ok'?' · Zuletzt geprüfter Zeitraum: '+s.checkedFrom+' bis '+s.checkedTo:'');
 }
}
$('#garminConnect').onclick=async()=>{
 const key=$('#garminKey').value.trim();
 if(!key){toast('Bitte Garmin-Schlüssel eingeben');return}
 const r=await api('garmin/config',{apiKey:key});
 $('#garminKey').value='';
 if(!r.ok){toast(r.j.error||'Schlüssel konnte nicht gespeichert werden');return}
 await loadGarminStatus();toast('Garmin-Schlüssel gespeichert');
};
$('#garminDisconnect').onclick=async()=>{
 if(!confirm('Garmin-Verbindung entfernen? Bereits importierte Messwerte bleiben erhalten.'))return;
 const r=await api('garmin/config',{remove:true});
 if(!r.ok){toast('Verbindung konnte nicht entfernt werden');return}
 await loadGarminStatus();toast('Verbindung entfernt');
};
$('#garminFetch').onclick=async()=>{
 const button=$('#garminFetch');button.disabled=true;$('#garminStatus').textContent='Garmin-Daten werden abgerufen …';
 try {
  // Full-history writes must not start from the lightweight bootstrap snapshot.
  if(!await ensureFullSnapshot()){$('#garminStatus').textContent='Vollständiger Datenbestand konnte nicht geladen werden. Garmin-Import nicht gestartet.';return}
  const requestedDate=dayDraft.date,r=await api('garmin/import',{date:requestedDate});
  if(!r.ok){
   const stages={key:'Schlüssel entschlüsseln',token:'Garmin-Authentifizierung',sleep:'Schlafdaten abrufen',stress:'Stressdaten abrufen'};
   const order=['key','token','sleep','stress'],failed=order.indexOf(r.j.stage);
   const steps=failed<0?'':order.map((stage,i)=>(i<failed?'✓ ':i===failed?'✕ ':'○ ')+stages[stage]).join(' · ');
   $('#garminStatus').textContent=(r.j.error||'Garmin-Import fehlgeschlagen')+(steps?' — '+steps:'');return;
  }
  if(dayDraft.date!==requestedDate){$('#garminStatus').textContent='Tag während des Imports gewechselt; bitte erneut abrufen.';return}
  const imported=r.j;if(imported.sleep==null&&imported.stress==null&&imported.restingHr==null&&!window.KSTGarmin.allFields.some(k=>imported[k]!=null)){$('#garminStatus').textContent='Garmin hat für diesen Tag keine verwertbaren Schlaf-, Stress-, Ruhepuls- oder Aktivitätswerte geliefert.';return}
  // Import readings once into Garmin history, not a second time into the day entry.
  const previous=db.garminHistory?.[requestedDate]||{};
  const importedFields={};
  for(const field of ['sleep','stress','restingHr',...window.KSTGarmin.allFields]){
   if(imported[field]!=null)importedFields[field]=imported[field];
  }
  db.garminHistory=db.garminHistory||{};
  db.garminHistory[requestedDate]={...previous,...importedFields,
   source:'garmin-personal-api',importedAt:imported.importedAt};
  dayDraft.applyHistory(db.garminHistory[requestedDate]);
  $('#garminSleep').value=dayDraft.value.garmin.sleep??'';$('#garminStress').value=dayDraft.value.garmin.stress??'';$('#garminRestingHr').value=dayDraft.value.garmin.restingHr??'';
  // Do not create a diary day solely because Garmin measurements were imported.
  // Queue a real full save, even if the save queue was previously clean.
  persist();saves.cancelTimer();
  const stored=await sendSave(true);
  if(stored)await loadGarminStatus();
  $('#garminStatus').textContent=stored?'Garmin-Daten für '+fd(requestedDate)+' dauerhaft gespeichert.':'Garmin-Daten angezeigt, aber Speichern fehlgeschlagen. Bitte nicht neu laden.';
 } finally {button.disabled=false}
};
$('#garminHistoryFetch').onclick=async()=>{
 const from=$('#garminFrom').value,to=$('#garminTo').value,button=$('#garminHistoryFetch');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to||to>ymd(new Date())){
  toast('Bitte gültigen Zeitraum bis heute wählen');return;
 }
 const days=Math.round((new Date(to+'T12:00:00')-new Date(from+'T12:00:00'))/86400000)+1;
 if(days>366){toast('Bitte maximal 366 Tage auswählen');return}
 button.disabled=true;let processed=0,found=0;
 try {
  // The lightweight initial view cannot be used for a full history write.
  if(!await ensureFullSnapshot())throw Error('Vollständiger Datenbestand konnte nicht geladen werden; Import nicht gestartet');
  for(let start=from;start<=to;start=addD(start,28)){
   const end=addD(start,27)<to?addD(start,27):to;
   $('#garminHistoryStatus').textContent='Garmin-Historie: '+processed+' / '+days+' Tage geprüft …';
   const response=await api('garmin/import-range',{from:start,to:end});
   if(!response.ok)throw Error(response.j.error||'Garmin-Zeitraumabruf fehlgeschlagen');
   const items=response.j.items||{};db.garminHistory=db.garminHistory||{};
   for(const [date,values] of Object.entries(items)){
    const previous=db.garminHistory[date]||{};
    db.garminHistory[date]={...previous,...Object.fromEntries(window.KSTGarmin.allFields.filter(k=>values[k]!=null).map(k=>[k,values[k]])),
     sleep:values.sleep??previous.sleep??null,stress:values.stress??previous.stress??null,restingHr:values.restingHr??previous.restingHr??null,
     source:'garmin-personal-api',importedAt:response.j.importedAt};
    found++;
   }
   processed+=Math.round((new Date(end+'T12:00:00')-new Date(start+'T12:00:00'))/86400000)+1;
   // Garmin history is changed independently of day forms. Queue the batch explicitly.
   persist();saves.cancelTimer();const stored=await sendSave(true);
   if(!stored)throw Error('Historische Daten konnten nicht gespeichert werden');
   await loadGarminStatus();
  }
  fillDay(dayDraft.date);$('#garminHistoryStatus').textContent='Abgeschlossen: '+processed+' Tage geprüft, '+found+' Tagesdatensätze mit Garmin-Werten übernommen und gespeichert.';
 }catch(e){$('#garminHistoryStatus').textContent='Import unterbrochen nach '+processed+' Tagen: '+e.message+' · Bereits gespeicherte Blöcke bleiben erhalten.'}
 finally{button.disabled=false}
};
let toastTimer=null;
function toast(m,duration=1800){const t=$('#toast');clearTimeout(toastTimer);t.textContent=m;t.classList.toggle('kst-toast-success',duration===12000);t.classList.add('on');toastTimer=setTimeout(()=>t.classList.remove('on'),duration)}
const {esc,p2,ymd,fd,fdt,num,fmt,av,needsCalendarSync,factorComparisonRows,relationRows,attackRelationRows,medicationEffects}=window.KSTUtils;
const berlinToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const dflt=()=>({mood:0,wellbeing:'',healthFlags:[],stress:0,stressSetDaily:false,fat:3,sleep:'',garmin:{sleep:null,stress:null,restingHr:null,source:'manual'},emo:[],tag:[],imp:[],parts:{},mo:'',mi:'',ab:'',note:''});
// No captured snapshots: the read model resolves the current owners on each read.
const diaryRead=window.KSTDiaryReadModel.create({getDatabase:()=>db,getCurrentDay:()=>dayDraft.value,
 hasFullSnapshot:()=>fullSnapshotLoaded,getMonthMarkers:month=>monthMarkerCache.get(month),
 getAttackView:attackView,getPartialAttackPage:()=>({items:partialAttackList,total:partialAttackTotal}),createDay:dflt});
const getDay=d=>diaryRead.dayEntry(d);
function copy(t){
 const fb=()=>{const ta=document.createElement('textarea');ta.value=t;document.body.appendChild(ta);ta.select();let ok=false;try{ok=document.execCommand('copy')}catch(e){}ta.remove();toast(ok?'Kopiert ✓':'Kopieren nicht möglich')};
 try{navigator.clipboard.writeText(t).then(()=>toast('Kopiert ✓'),fb)}catch(e){fb()}
}
function chips(boxId,list,arr,onch){
 const box=$(boxId);box.innerHTML='';
 list.forEach(l=>{const b=document.createElement('button');b.type='button';b.className='chip'+(arr.includes(l)?' on':'');b.textContent=l;b.setAttribute('aria-pressed',String(arr.includes(l)));
  b.onclick=()=>{const i=arr.indexOf(l);i<0?arr.push(l):arr.splice(i,1);b.classList.toggle('on');b.setAttribute('aria-pressed',String(arr.includes(l)));onch&&onch()};box.appendChild(b)});
}

/* Heute */
function renderDaySave(){
 const status=$('#daySaveStatus');
 const state=daySaveStates.get(dayDraft.date);
 const messages={
  pending:'Ungespeicherte Änderungen',saving:'Speichert …',saved:'✓ Gespeichert',
  failed:'Nicht gespeichert. Erneut versuchen.',locked:'Nicht gespeichert. Der Tag ist gesperrt.'
 };
 const message=messages[state];
 status.textContent=pendingDaySelection||!message?'':window.t('headache',message);
}
function applyDayLock() {
  const cutoff=addD(berlinToday(),-3);
  const locked=dayDraft.date<cutoff;
  $('#dayLockNotice').hidden=!locked;
  for(const id of ['sleep','garminSleep','garminStress','garminRestingHr','mo','mi','ab','note','dailyStress','dailyMedicationName','dailyMedicationDose','dailyMedicationPurpose','dailyMedicationAdd']){
    $('#'+id).disabled=locked;
  }
  for(const group of ['moods','wellbeingFlags','c-emo','c-tag','parts','dailyMedicationRows']){
    document.querySelectorAll('#'+group+' button, #'+group+' input').forEach(el=>el.disabled=locked);
  }
  renderDaySave();
}
function fillDay(d){
 if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
 if(!fullSnapshotLoaded&&!loadedDayKeys.has(d)){
  pendingDaySelection=d;renderDaySave();
  $('#sv').textContent=window.t('headache','Tageseintrag wird geladen …');
  Promise.all([loadDayOnDemand(d),loadMonthMarkers(d.slice(0,7))])
   .then(([dayOk,monthOk])=>{
    if(pendingDaySelection!==d)return;
    if(dayOk&&monthOk)fillDay(d);
    else restoreDaySelection(d);
   })
   .catch(()=>restoreDaySelection(d));
  return;
 }
 pendingDaySelection=null;
 const e=getDay(d);dayDraft.select(d,e,db.garminHistory?.[d]);
 dayView.fillFields(d,e);
 calendarMonth=d.slice(0,7);renderCalendar();applyDayLock();readStatusDone();
}
function restoreDaySelection(requested){
 if(pendingDaySelection!==requested)return;
 pendingDaySelection=null;
 $('#d').value=dayDraft.date||'';
 const message=window.t('headache','Tageseintrag konnte nicht geladen werden');
 $('#sv').textContent=message;
 renderDaySave();
}
// Read the active draft at event time; date navigation replaces the day object.
const dayView=window.KSTDayView.create({$,document,wellbeing:WELLBEING,emotions:G.emo,factors:G.tag,chips,
 getCurrentDay:diaryRead.currentDay,getAllDays:()=>db.days,getDate:()=>dayDraft.date,ensurePlans:ensureFullSnapshot,onChange:upd,enteredMean,nf:value=>nf(value),garmin:window.KSTGarmin});
// Only genuinely filled time slots participate in the average.
// In particular, merely expanding the panel does NOT create a zero-stress entry.
function enteredPartStress(p){return !!p && (p.stressSet===true || Number(p.stress)>0 || (Number(p.mood)>0 && p.stress!==undefined));}
function enteredMean(e,key){
 if(key==='stress'&&e.stressSetDaily===true)return Number(e.stress);
 const slots=Object.values(e.parts||{}).filter(p=>key==='stress'?enteredPartStress(p):key==='fat'?(p&&(p.fatSet===true||p.fat!=null)):(p&&Number(p.mood)>0));
 const vals=slots.map(p=>Number(p[key])).filter(n=>Number.isFinite(n)&&n>=0&&n<=10);
 return vals.length?vals.reduce((sum,n)=>sum+n,0)/vals.length:null;
}
function updatePartMean(){dayView.updatePartMean()}
$('#dailyStress').addEventListener('input',event=>{
 dayDraft.value.stress=Number(event.target.value);dayDraft.value.stressSetDaily=true;upd();
});
function upd(){
 if(dayDraft.date<addD(berlinToday(),-3)){
  applyDayLock();
  $('#sv').textContent='Tag inzwischen gesperrt. Eingaben vor einem Neuladen kopieren.';
  toast('Tag gesperrt – Eingaben nicht gespeichert');
  return;
 }
 dayDraft.value.sleep=$('#sleep').value.trim();
 // Garmin data is updated only by an explicit Garmin import or manual Garmin edit.
 ['mo','mi','ab','note'].forEach(k=>dayDraft.value[k]=$('#'+k).value.trim());
 dayDraft.value.imp=(db.days[dayDraft.date]&&db.days[dayDraft.date].imp)||[];
 updatePartMean();
 const firstEntry=!Object.prototype.hasOwnProperty.call(db.days,dayDraft.date);
 db.days[dayDraft.date]=dayDraft.snapshot();
 // The month grids depend on entry presence, not on changes to a day's fields.
 // Avoid rebuilding two calendars on every keystroke or slider movement.
 if(firstEntry)renderCalendar();
 persist('days',dayDraft.date);
}
function renderCalendar(){
 // Avoid rebuilding the hidden attack calendar on every day navigation.
 // The attack tab renders it when activated; keep it updated if already visible.
 if(!$('#t-a').hidden) renderAttackCalendar();
 if(!$('#cal-grid'))return;
 const today=ymd(new Date()),month=calendarMonth||today.slice(0,7);
 if(!/^\d{4}-\d{2}$/.test(month))return;
 calendarViews.renderDay({month,today,selected:dayDraft.date,...diaryRead.calendarMarkers(month)});
}
const calendarViews=window.KSTCalendarViews.create({$,document,p2,fd,
 onDaySelect:fillDay,onAttackSelect:selectAttackCalendarDate});
function moveCalendar(delta){
 pendingDaySelection=null;
 const [y,m]=(calendarMonth||ymd(new Date()).slice(0,7)).split('-').map(Number);
 const date=new Date(y,m-1+delta,1);
 const targetMonth=ymd(date).slice(0,7);
 const token=++monthNavigationToken;
 if(fullSnapshotLoaded||monthMarkerCache.has(targetMonth)){
  calendarMonth=targetMonth;renderCalendar();readStatusDone();return;
 }
 $('#sv').textContent=window.t('headache','Monatsübersicht wird geladen …');
 loadMonthMarkers(targetMonth).then(ok=>{
  if(ok&&token===monthNavigationToken){calendarMonth=targetMonth;renderCalendar();readStatusDone()}
 }).catch(()=>toast(window.t('headache','Monatsübersicht konnte nicht geladen werden')));
}
$('#cal-prev').onclick=()=>moveCalendar(-1);
$('#cal-next').onclick=()=>moveCalendar(1);
$('#cal-today').onclick=()=>fillDay(ymd(new Date()));
// An independent calendar for the Attacke tab; the day calendar stays unchanged.
function renderAttackCalendar(){
 if(!$('#cal-grid-a'))return;
 const today=ymd(new Date()),month=attackCalendarMonth||today.slice(0,7);
 if(!/^\d{4}-\d{2}$/.test(month))return;
 calendarViews.renderAttack({month,today,selected:attackCalendarDate||today,...diaryRead.calendarMarkers(month)});
}
async function selectAttackCalendarDate(date){
 if(attackSaving)return;
 attackCalendarDate=date;attackCalendarMonth=date.slice(0,7);
 // Historical attack selection may need details that are not in the current
 // global page. Hydrate before editing; browsing the calendar remains light.
 const markers=monthMarkerCache.get(date.slice(0,7));
 const hasRecordedAttack=markers?.attacks.has(date)||markers?.complaints?.has(date);
 if(!fullSnapshotLoaded&&(date>=addD(ymd(new Date()),-3)||hasRecordedAttack)){
  if(!await ensureFullSnapshot())return;
 }
 const found=fullSnapshotLoaded?attackView().sorted.filter(a=>a.start.slice(0,10)===date):[];
 if(found.length){
  startEdit(found[0].id);
 } else {
  resetA();
  $('#st').value=date+'T12:00';
  $('#impD').value=date;impLoad();
  if(found.length)toast('Ältere Attacken stehen in der Liste; Bearbeiten nur bis drei Tage zurück.');
 }
 renderAttackCalendar();
}
async function moveAttackCalendar(delta){
 const [y,m]=(attackCalendarMonth||ymd(new Date()).slice(0,7)).split('-').map(Number);
 const month=ymd(new Date(y,m-1+delta,1)).slice(0,7);
 if(!await loadMonthMarkers(month))return;
 attackCalendarMonth=month;
 renderAttackCalendar();
}
$('#cal-prev-a').onclick=()=>moveAttackCalendar(-1);
$('#cal-next-a').onclick=()=>moveAttackCalendar(1);
$('#cal-today-a').onclick=()=>selectAttackCalendarDate(ymd(new Date()));
$('#d').onchange=()=>{if($('#d').value)fillDay($('#d').value)};
['sleep','mo','mi','ab','note'].forEach(k=>$('#'+k).addEventListener('input',upd));
['garminSleep','garminStress','garminRestingHr'].forEach(k=>$('#'+k).addEventListener('change',()=>{
 const value=$('#'+k).value.trim(),n=value===''?null:num(value);
 if(n!==null&&(n<0||(k==='garminStress'&&n>100)||(k==='garminSleep'&&n>24)||(k==='garminRestingHr'&&(n<25||n>240)))){toast('Ungültiger Garmin-Wert');fillDay(dayDraft.date);return}
 dayDraft.value.garmin=dayDraft.value.garmin||{};dayDraft.value.garmin[k==='garminSleep'?'sleep':k==='garminStress'?'stress':'restingHr']=n;dayDraft.value.garmin.source='manual';dayDraft.value.garmin.importedAt=null;upd();
}));

/* Attacken */
const MEDS=window.KSTMedication.presets.map(preset=>preset.n);
const CHARACTERS=['Dumpf','Stechend','Ziehend','Pulsierend','Pochend','bohrend','brennend'];
const EFF={g:'Gut',m:'Mittel',s:'Schlecht'};
const attackDraft=window.KSTEntryDrafts.createAttack();
let page=0;
let partialAttackList=null,partialAttackTotal=0,attackPageToken=0;
async function loadAttackPage(n,{silent=false}={}){
 if(!Number.isInteger(n)||n<0||n>10000)return false;
 if(fullSnapshotLoaded){page=n;alist();return true}
 if(!await flushBeforeRead())return false;
 const token=++attackPageToken,revision=db._revision;
 $('#alist').textContent=window.t('headache','Attacken werden geladen …');
 const r=await api('attacks/page/'+(n*10));
 const payload=r.j;
 if(!r.ok||!Array.isArray(payload?.items)||!Number.isInteger(payload.total)
  ||payload.total<0||payload.offset!==n*10||!Number.isInteger(payload._revision)){
  if(!silent)toast(window.t('headache','Attackenliste konnte nicht geladen werden'));return false;
 }
 if(fullSnapshotLoaded){page=n;alist();return true}
 if(revision!==db._revision||payload._revision!==db._revision){
  if(!await ensureFullSnapshot())return false;
  page=n;alist();return true;
 }
 if(token!==attackPageToken)return false;
 partialAttackList=payload.items.map(a=>({
  ...a,
  orte:Array.isArray(a.orte)?a.orte:[],sym:Array.isArray(a.sym)?a.sym:[],
  meds:Array.isArray(a.meds)?a.meds:[],onset:Array.isArray(a.onset)?a.onset:[]
 }));
 partialAttackTotal=payload.total;page=n;alist();return true;
}
const medStr=a=>(a.meds||[]).map(m=>window.KSTMedication.canonicalName(m.n)+(m.c>1?' ×'+m.c:'')+(m.e?' (Gesamtwirkung: '+EFF[m.e]+')':'')+((m.intakes||[]).length?' ['+m.intakes.map(d=>fd(d.at.slice(0,10))+' '+d.at.slice(11,16)+' · '+(EFF[d.e]||'Noch nicht bewertet')).join('; ')+']':'')).join(', ');
const editable=a=>a.start.slice(0,10)>=addD(berlinToday(),-3);
const durationLabel=h=>{const minutes=Math.round(Number(h)*60);return Math.floor(minutes/60)+' Std.'+(minutes%60?' 30 Min.':'')};
function normalize(){
 attackViewCache=null;
 db.attacks.forEach(a=>{a.orte=a.orte||[];a.sym=a.sym||[];a.onset=a.onset||[];a.onsetNote=a.onsetNote||'';a.meds=a.meds||[]});
 db.legacy=db.legacy||[];db.garminHistory=db.garminHistory&&!Array.isArray(db.garminHistory)?db.garminHistory:{};Object.values(db.days).forEach(e=>{e.emo=e.emo||[];e.tag=e.tag||[];e.imp=e.imp||[];if(!e.parts||Array.isArray(e.parts))e.parts={}});
}
// Reuse the unchanged validation logic from attack-progress-validation.js.
const {canEnd,progressValid}=window.KSTAttackProgressValidation;
function syncProgressVisibility(){
 const section=$('.kst-pain-progress'),start=$('#st').value;
 section.hidden=!!attackDraft.value.endedAt||$('#attackLockNotice').hidden===false||!(new Date(start).getTime()<=Date.now());
 if(section.hidden)section.open=false;
}
function drawProgress(){ syncProgressVisibility(); $('#progressRows').innerHTML=attackDraft.value.painProgress.map((p,i)=>'<div class="mu">'+esc(fdt(new Date(p.at)))+' · '+esc(p.pain)+'/10 <button type="button" class="btn s" data-progress-remove="'+i+'">Entfernen</button></div>').join(''); }
$('#progressRows').onclick=e=>{const b=e.target.closest('[data-progress-remove]');if(b){attackDraft.value.painProgress.splice(Number(b.dataset.progressRemove),1);drawProgress();}};
$('#progressPain').oninput=()=>$('#progressPainValue').textContent=$('#progressPain').value;
$('#progressAdd').onclick=()=>{const at=$('#progressAt').value,pain=Number($('#progressPain').value);
 const candidate={start:$('#st').value,endedAt:attackDraft.value.endedAt,painProgress:[{at,pain}]};
 if(!$('#progressPain').value||!at||!progressValid(candidate)||attackDraft.value.painProgress.length>=200||attackDraft.value.painProgress.some(p=>p.at===at)){toast(window.t('headache','Gültigen, eindeutigen Zeitpunkt ab Beginn und Stärke 0–10 angeben.'));return;}
 attackDraft.value.painProgress.push({at,pain});attackDraft.value.painProgress.sort((a,b)=>a.at.localeCompare(b.at));drawProgress();};
function drawClinical(){
 const box=$('#functionalImpact');box.innerHTML='';
 window.KSTClinical.impacts.forEach((label,index)=>{
  const value=index+1,selected=attackDraft.value.functionalImpact===value;
  const button=document.createElement('button');button.type='button';button.className='chip'+(selected?' on':'');
  button.textContent=label;button.setAttribute('aria-pressed',String(selected));
  button.onclick=()=>{attackDraft.value.functionalImpact=attackDraft.value.functionalImpact===value?null:value;drawClinical()};
  box.appendChild(button);
 });
}
function medicationNow(){return window.KSTMedication.berlinNow()}
function newMedication(n){
 const suggested=window.KSTMedicationDoseSuggestion.lastIntake(db.attacks,n,window.KSTMedication.selectionKey);
 return {n,c:1,e:'',group:window.KSTMedication.presetGroup(n),intakes:[{at:medicationNow(),e:'',...(suggested.dose?{dose:suggested.dose}:{}),...(suggested.route?{route:suggested.route}:{})}]};
}
let showAllMedications=false,medicationRankingTask=null;
function drawMedicationChoices(){
 const box=$('#c-med');box.innerHTML='';
 if(typeof fullSnapshotLoaded!=='undefined'&&!fullSnapshotLoaded){if($('#aform').hidden)return;box.textContent='Häufigste Medikamente werden geladen …';if(!medicationRankingTask)medicationRankingTask=ensureFullSnapshot().then(ok=>{if(ok){medList();drawMedicationChoices()}else box.textContent='Medikamentenliste konnte nicht geladen werden. Bitte erneut öffnen.'}).catch(()=>{box.textContent='Medikamentenliste konnte nicht geladen werden.'}).finally(()=>{medicationRankingTask=null});return}
 const ranked=window.KSTMedication.rankedOptions(db.attacks,[...MEDS,...attackDraft.value.meds.map(m=>m.n)]);
 ranked.filter((option,i)=>showAllMedications||i<5||attackDraft.value.meds.some(m=>window.KSTMedication.selectionKey(m.n)===window.KSTMedication.selectionKey(option.n))).forEach(option=>{
  const key=window.KSTMedication.selectionKey(option.n),index=attackDraft.value.meds.findIndex(m=>window.KSTMedication.selectionKey(m.n)===key);
  const on=index>=0,b=document.createElement('button');b.type='button';b.className='chip'+(on?' on':'');b.textContent=option.label;b.setAttribute('aria-pressed',String(on));
  b.onclick=()=>{
   if(on){$('#medRows').querySelector?.('[data-mi="'+index+'"][data-add-intake]')?.focus();return}
   attackDraft.value.meds.push(newMedication(option.n));drawMeds();
  };box.appendChild(b);
 });
 if(ranked.length>5){const more=document.createElement('button');more.type='button';more.className='chip';more.textContent=showAllMedications?'Weniger anzeigen':'Weitere Medikamente ('+(ranked.length-5)+')';more.setAttribute('aria-expanded',String(showAllMedications));more.onclick=()=>{showAllMedications=!showAllMedications;drawMeds()};box.appendChild(more)}
}
function drawMeds(){
 drawMedicationChoices();
 $('#medRows').innerHTML=attackDraft.value.meds.map((m,i)=>{
 const intakes=m.intakes||[],legacy=Math.max(0,m.c-intakes.length);
 return '<div class="mr kst-medication"><div class="kst-med-heading"><b title="'+esc(m.n)+'">'+esc(window.KSTMedication.canonicalName(m.n))+'</b><span class="mu">'+esc(m.c)+'×</span>'
  +'<button type="button" class="kst-med-step" data-mi="'+i+'" data-less-intake="1" aria-label="Letzte Einnahme von '+esc(m.n)+' entfernen">−</button>'
  +'<button type="button" class="kst-med-step" data-mi="'+i+'" data-add-intake="1" aria-label="Weitere Einnahme von '+esc(m.n)+' hinzufügen" '+(m.c>=9?'disabled':'')+'>+</button>'
  +'<button type="button" class="x kst-med-remove" data-mi="'+i+'" data-rm="1" aria-label="Medikament '+esc(m.n)+' entfernen">✕</button></div>'
  +(legacy?'<div class="kst-med-legacy"><span class="mu">Frühere Angaben: '+esc(legacy)+'× · Zeitpunkt unbekannt · Gesamtwirkung</span><span class="eff">'+['g','m','s'].map(k=>'<button type="button" class="'+k+(m.e===k?' on':'')+'" data-mi="'+i+'" data-e="'+k+'" aria-pressed="'+String(m.e===k)+'">'+EFF[k]+'</button>').join('')+'</span></div>':'')
  +intakes.map((dose,j)=>'<div class="kst-med-intake"><input type="datetime-local" data-mi="'+i+'" data-intake="'+j+'" data-dose-time="1" aria-label="Einnahmezeitpunkt '+esc(m.n)+', '+(j+1)+'" value="'+esc(dose.at)+'"><input class="kst-intake-dose" data-mi="'+i+'" data-intake="'+j+'" data-dose-amount="1" maxlength="80" aria-label="Dosis '+esc(m.n)+', '+(j+1)+'" placeholder="Dosis, z. B. 400 mg" value="'+esc(dose.dose||'')+'"><select data-mi="'+i+'" data-intake="'+j+'" data-dose-route="1" aria-label="Verabreichungsform '+esc(m.n)+', '+(j+1)+'">'+Object.entries(window.KSTMedication.routes).map(([key,label])=>'<option value="'+key+'"'+((dose.route||'')===key?' selected':'')+'>'+label+'</option>').join('')+'</select><div class="kst-dose-effects" role="group" aria-label="Wirkung '+esc(m.n)+', '+(j+1)+'">'+['g','m','s'].map(k=>'<button type="button" data-mi="'+i+'" data-intake="'+j+'" data-dose-effect="'+k+'" aria-pressed="'+String(dose.e===k)+'">'+EFF[k]+'</button>').join('')+'</div><button type="button" class="x" data-mi="'+i+'" data-intake="'+j+'" data-remove-intake="1" aria-label="Einnahme '+(j+1)+' entfernen">✕</button></div>').join('')
  +(window.KSTMedication.presetGroup(m.n)!=='unknown'?'<div class="kst-med-group-label">Wirkstoffgruppe: '+esc(window.KSTMedication.groups[window.KSTMedication.groupOf(m)])+'</div>':'<details class="kst-med-group-detail"><summary>Wirkstoffgruppe: '+esc(window.KSTMedication.groups[window.KSTMedication.groupOf(m)])+'</summary><div class="chips" role="group" aria-label="Wirkstoffgruppe '+esc(m.n)+'">'+Object.entries(window.KSTMedication.groups).map(([key,label])=>'<button type="button" class="chip'+(window.KSTMedication.groupOf(m)===key?' on':'')+'" data-mi="'+i+'" data-med-group-choice="'+key+'" aria-pressed="'+String(window.KSTMedication.groupOf(m)===key)+'">'+esc(label)+'</button>').join('')+'</div></details>')+'</div>';
 }).join('');
}
$('#medRows').onclick=e=>{const b=e.target.closest('button[data-mi]');if(!b)return;const i=+b.dataset.mi,m=attackDraft.value.meds[i];
 if(b.dataset.rm){if(!confirm('Medikament einschließlich aller Einnahmen aus diesem Entwurf entfernen?'))return;attackDraft.value.meds.splice(i,1)}
 else if(b.dataset.medGroupChoice){if(window.KSTMedication.presetGroup(m.n)!=='unknown'||!Object.hasOwn(window.KSTMedication.groups,b.dataset.medGroupChoice))return;m.group=b.dataset.medGroupChoice}
 else if(b.dataset.addIntake){if(m.c>=9)return;m.intakes=m.intakes||[];const suggested=window.KSTMedicationDoseSuggestion.lastIntake(db.attacks,m.n,window.KSTMedication.selectionKey),previous=m.intakes[m.intakes.length-1]||{};m.intakes.push({at:medicationNow(),e:'',...(previous.dose||suggested.dose?{dose:previous.dose||suggested.dose}:{}),...(previous.route||suggested.route?{route:previous.route||suggested.route}:{})});m.c++}
 else if(b.dataset.doseEffect){const dose=m.intakes?.[+b.dataset.intake];if(!dose)return;dose.e=dose.e===b.dataset.doseEffect?'':b.dataset.doseEffect;for(const button of b.parentElement?.querySelectorAll('button[data-dose-effect]')||[])button.setAttribute('aria-pressed',String(button.dataset.doseEffect===dose.e));return}
 else if(b.dataset.lessIntake){if(!confirm('Letzte Einnahme einschließlich vorhandener Angaben aus dem Entwurf entfernen?'))return;if((m.intakes||[]).length)m.intakes.pop();m.c--;if(!m.c)attackDraft.value.meds.splice(i,1)}
 else if(b.dataset.removeIntake){if(!confirm('Diese Einnahme einschließlich Zeitpunkt und Wirkung aus dem Entwurf entfernen?'))return;m.intakes.splice(+b.dataset.intake,1);m.c--;if(!m.c)attackDraft.value.meds.splice(i,1)}
 else if(b.dataset.d){if(m.c<=(m.intakes||[]).length)return;if(!confirm('Anzahl der früheren Einnahmen um eins verringern?'))return;m.c--;if(!m.c)attackDraft.value.meds.splice(i,1)}
 else if(b.dataset.e)m.e=m.e===b.dataset.e?'':b.dataset.e;
 drawMeds()};
$('#medRows').addEventListener('change',e=>{const field=e.target;if(field.dataset.intake===undefined)return;const dose=attackDraft.value.meds[+field.dataset.mi]?.intakes?.[+field.dataset.intake];if(!dose)return;if(field.dataset.doseAmount)dose.dose=field.value.trim().slice(0,80);if(field.dataset.doseRoute)dose.route=field.value;if(field.dataset.doseTime)dose.at=field.value;if(field.dataset.doseEffect)dose.e=field.value;});
function addFree(){const n=$('#medFree').value.trim().replace(/[|~]/g,' ').slice(0,60);if(!n)return;if(!attackDraft.value.meds.some(m=>/\d/.test(n)?m.n.trim().toLocaleLowerCase('de-DE')===n.toLocaleLowerCase('de-DE'):window.KSTMedication.selectionKey(m.n)===window.KSTMedication.selectionKey(n)))attackDraft.value.meds.push(newMedication(n));$('#medFree').value='';drawMeds()}
let attackSaving=false,attackFormInitialized=false,ongoingCandidate=null,attackCooldownTimer=null;
let attackNoticeTimer=null,attackNoticeGeneration=0;
function hideAttackNotice(){
 clearTimeout(attackNoticeTimer);attackNoticeTimer=null;attackNoticeGeneration++;$('#attackSaveNotice').hidden=true;
}
function showAttackNotice(message){
 hideAttackNotice();const generation=attackNoticeGeneration;
 $('#attackSaveNotice').textContent=message;$('#attackSaveNotice').hidden=false;
 attackNoticeTimer=setTimeout(()=>{if(generation===attackNoticeGeneration)hideAttackNotice()},12000);
}
function recentAttack(){
 const now=Date.now(),rows=fullSnapshotLoaded?attackView().sorted:partialAttackList||[];
 return rows.find(a=>{const age=now-new Date(a.start).getTime();return age>=0&&age<3600000});
}
function ongoingAttack(){
 const rows=fullSnapshotLoaded?attackView().sorted:ongoingCandidate?[ongoingCandidate]:[];
 return rows.find(a=>!a.endedAt&&editable(a)&&new Date(a.start).getTime()<=Date.now());
}
async function loadOngoing(){
 ongoingCandidate=null;updateOngoing();
 if(fullSnapshotLoaded){updateOngoing();return;}
 if(!await flushBeforeRead())return;
 let rows=partialAttackList||[],offset=0,total=partialAttackTotal;
 while(true){
  ongoingCandidate=rows.find(a=>!a.endedAt&&editable(a)&&new Date(a.start).getTime()<=Date.now())||null;
  if(ongoingCandidate||!rows.length||!editable(rows[rows.length-1])||offset+rows.length>=total)break;
  offset+=10;
  const r=await api('attacks/page/'+offset),p=r.j;
  if(!r.ok||!Array.isArray(p?.items)||p.offset!==offset||!Number.isInteger(p.total))return;
  if(p._revision!==db._revision){if(await ensureFullSnapshot())updateOngoing();return;}
  rows=p.items;total=p.total;
 }
 updateOngoing();
}
function updateOngoing(){
 const recent=recentAttack();$('#ongoingA').disabled=attackSaving||!(recent||ongoingAttack());
 $('#ongoingA').textContent=recent?'Aktuelle Attacke bearbeiten':'Laufende Attacke bearbeiten';
 $('#newA').disabled=attackSaving||!!recent;
 $('#attackCooldown').hidden=!recent;
 $('#attackCooldown').textContent=recent?'Neue Attacke frühestens ab '+fdt(new Date(new Date(recent.start).getTime()+3600000))+'. Bis dahin die vorhandene Attacke bearbeiten.':'';
 clearTimeout(attackCooldownTimer);
 if(recent)attackCooldownTimer=setTimeout(updateOngoing,Math.min(60000,Math.max(1,new Date(recent.start).getTime()+3600000-Date.now())));
}
function openNewAttack(){
 if(attackSaving)return;
 const recent=recentAttack();
 if(recent)startEdit(recent.id);
 else{resetA();focusAttackForm(false);}
}
$('#newA').onclick=openNewAttack;
$('#ongoingA').onclick=async()=>{
 if(attackSaving||!await ensureFullSnapshot())return;
 const a=recentAttack()||ongoingAttack();if(a)startEdit(a.id);updateOngoing();
};
function applyAttackLock(locked){
 $('#attackLockNotice').hidden=!locked;
 syncProgressVisibility();
 document.querySelectorAll('#aform input, #aform button, #aform textarea, #aform select').forEach(el=>{el.disabled=el.id!=='attackJump'&&(attackSaving||(locked&&el.id!=='cancelA'))});
 $('#pain').disabled=attackSaving||locked||$('#painUnknown').checked;
}
function scrollAttackTop(){
 const panel=$('#t-a');
 if(panel.hidden)return;
 panel.scrollIntoView({behavior:'smooth',block:'start'});
 const target=!$('#newA').disabled?'#newA':!$('#ongoingA').disabled?'#ongoingA':'#tab-a';
 $(target).focus({preventScroll:true});
}
function focusAttackForm(locked){
 requestAnimationFrame(()=>{
  if($('#aform').hidden||$('#t-a').hidden)return;
  $('#aform').scrollIntoView({behavior:'smooth',block:'start'});
  $(locked?'#aTitle':'#st').focus({preventScroll:true});
 });
}
function configureDuration(a){
 const ended=!!a?.endedAt,input=$('#hrs');
 input.type=ended?'number':'range';input.min=ended?'0.01':'0.5';input.max=ended?'48':'24';input.step=ended?'0.01':'0.5';
 input.className=ended?'':'kst-scale';
 input.value=ended?a.hours:Math.max(.5,Math.min(24,Math.round(Number(a?.hours||1)*2)/2));
 $('#hrsv').textContent=ended?window.t('headache','{hours} Std. (berechnet, bearbeitbar)',{hours:nf(a.hours)}):durationLabel(input.value);
}

$('#medAdd').onclick=addFree;
$('#medFree').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();addFree()}});
function drawClinicalChips(box,key,list){const selected=window.KSTClinical.selection(attackDraft.value,key);chips(box,[...new Set([...list,...selected])],selected,()=>window.KSTClinical.applySelection(attackDraft.value,key,selected))}
function drawChipsA(){drawClinicalChips('#c-onset','onset',G.onset);chips('#c-orte',G.orte,attackDraft.value.orte);chips('#c-characters',CHARACTERS,attackDraft.value.characters);drawClinicalChips('#c-sym','sym',G.sym);drawMeds();drawClinical()}
function resetA(show=true){
 if(attackSaving)return;attackFormInitialized=true;$('#aform').hidden=!show;
 hideAttackNotice();$('#cancelAttackTop').hidden=!show;medList();attackDraft.reset();$('.kst-pain-progress').open=false;configureDuration(null);applyAttackLock(false);const n=new Date();
 $('#st').value=ymd(n)+'T'+p2(n.getHours())+':'+p2(n.getMinutes());$('#hrs').value='1';$('#hrsv').textContent=durationLabel(1);$('#pain').value=5;$('#painUnknown').checked=false;$('#pain').disabled=false;$('#painv').textContent='5';$('#onsetNote').value='';$('#medFree').value='';
 $('#impD').value=ymd(n);impLoad();
 $('#hrs').disabled=false;$('#attackEndInfo').textContent='';$('#progressAt').value=$('#st').value;drawProgress();drawChipsA();$('#aTitle').textContent=window.t('headache','Neue Attacke');$('#newA').hidden=false;updateOngoing();
}
function startEdit(id){
 const a=(fullSnapshotLoaded?db.attacks:partialAttackList||[]).find(x=>String(x.id)===String(id));if(!a||attackSaving)return;
 hideAttackNotice();$('#cancelAttackTop').hidden=false;attackFormInitialized=true;$('#aform').hidden=false;attackDraft.edit(a);$('.kst-pain-progress').open=attackDraft.value.painProgress.length>0;configureDuration(a);
 $('#st').value=a.start;$('#impD').value=a.start.slice(0,10);impLoad();$('#pain').value=a.pain??5;$('#painUnknown').checked=a.pain==null;$('#painv').textContent=a.pain??'–';$('#onsetNote').value=a.onsetNote||'';$('#medFree').value='';
 $('#attackEndInfo').textContent=attackDraft.value.endedAt?window.t('headache','Beendet: {time}',{time:fdt(new Date(attackDraft.value.endedAt))}):'';$('#progressAt').value=ymd(new Date())+'T'+p2(new Date().getHours())+':'+p2(new Date().getMinutes());drawProgress();
 drawChipsA();$('#aTitle').textContent=window.t('headache','Attacke bearbeiten');$('#newA').hidden=false;applyAttackLock(!editable(a));
 focusAttackForm(!editable(a));
}
function alist(){
 updateOngoing();renderCalendar();
 const {all,total}=diaryRead.attackRows();
 const pages=Math.max(1,Math.ceil(total/10));
 page=Math.min(page,pages-1);
 const a=fullSnapshotLoaded?all.slice(page*10,page*10+10):all;
 $('#alist').innerHTML=a.length?a.map(x=>'<div class="card"><div class="big"><b style="font-size:1rem;color:var(--tx)">'+esc(fdt(new Date(x.start)))+'</b><span>🤕 '+esc(painLabel(x.pain))+' · '+esc(x.hours)+' h</span></div><div>'
  +[].concat(x.onset,x.orte,x.characters||[],x.sym).map(t=>'<span class="tag">'+esc(t)+'</span>').join('')+'</div>'
  +(x.onsetNote?'<div class="mu">Auftreten: '+esc(x.onsetNote)+'</div>':'')+window.KSTClinical.summary(x,esc)+(x.meds.length?'<div class="mu">💊 '+esc(medStr(x))+'</div>':'')
  +progressView(x)+(x.endedAt?'<div class="mu">Beendet: '+esc(fdt(new Date(x.endedAt)))+'</div>':canEnd(x)?'<button class="btn s" data-end="'+esc(x.id)+'">Attacke jetzt beenden</button>':'')
  +(editable(x)?'<div class="kst-attack-row-actions"><button class="btn s" data-edit="'+esc(x.id)+'">Bearbeiten</button><button class="btn s" data-del="'+esc(x.id)+'">Löschen</button></div>':'<button class="btn s" data-edit="'+esc(x.id)+'">Ansehen</button><details class="kst-lock"><summary title="Dieser Eintrag liegt außerhalb der Bearbeitungsfrist und kann nur noch angesehen werden.">🔒 Bearbeitung nicht mehr möglich – die Bearbeitungsfrist von drei Tagen ist abgelaufen.</summary><p>Dieser Eintrag liegt außerhalb der Bearbeitungsfrist und kann nur noch angesehen werden.</p></details>')+'</div>').join('')
  :'<div class="card mu">Noch keine Attacken erfasst.</div>';
 $('#pager').hidden=pages<2;$('#pgInfo').textContent='Seite '+(page+1)+' von '+pages;$('#pgPrev').disabled=page<=0;$('#pgNext').disabled=page>=pages-1;
}
$('#pgPrev').onclick=()=>{if(fullSnapshotLoaded){page--;alist()}else loadAttackPage(page-1)};
$('#pgNext').onclick=()=>{if(fullSnapshotLoaded){page++;alist()}else loadAttackPage(page+1)};
$('#alist').onclick=async e=>{
 if(attackSaving)return;
 const end=e.target.closest('[data-end]');
 if(end){
  if(attackDraft.id!==null){toast('Bitte zuerst die aktuelle Bearbeitung speichern oder abbrechen.');return;}
  if(!await ensureFullSnapshot())return;
  const attack=db.attacks.find(x=>String(x.id)===end.dataset.end);
  if(!attack||!canEnd(attack)){toast('Beenden nur innerhalb von 48 Stunden nach Beginn möglich.');return;}
  const now=new Date(),endedAt=ymd(now)+'T'+p2(now.getHours())+':'+p2(now.getMinutes());
  if(new Date(endedAt)<=new Date(attack.start)){toast('Der Beginn liegt noch keine volle Minute zurück.');return;}
  if(!progressValid({...attack,endedAt})){toast('Schmerzwerte liegen nach dem gewünschten Ende. Bitte zuerst prüfen.');return;}
  attack.endedAt=endedAt;attack.hours=Math.round((new Date(endedAt)-new Date(attack.start))/36000)/100;
  persist('attacks',attack.id);alist();return;
 }
 const d=e.target.closest('[data-del]');
 if(d){const attack=(fullSnapshotLoaded?db.attacks:partialAttackList||[]).find(x=>String(x.id)===d.dataset.del);if(!attack||!editable(attack)){toast('Diese Attacke ist gesperrt');return}if(confirm('Attacke löschen?')){if(!await ensureFullSnapshot())return;db.attacks=db.attacks.filter(x=>String(x.id)!==d.dataset.del);if(String(attackDraft.id)===d.dataset.del)resetA();persist('attacks',d.dataset.del);alist()}return}
 const b=e.target.closest('[data-edit]');if(b){if(!await ensureFullSnapshot())return;startEdit(b.dataset.edit)}
};
$('#pain').oninput=()=>$('#painv').textContent=$('#pain').value;
$('#painUnknown').onchange=()=>{
 $('#pain').disabled=$('#painUnknown').checked;
 $('#painv').textContent=$('#painUnknown').checked?'–':$('#pain').value;
};
$('#hrs').oninput=()=>{
 if(attackDraft.value.endedAt){
  const hours=Number($('#hrs').value),start=new Date($('#st').value);
  if(!Number.isFinite(hours)||hours<=0||hours>48||!Number.isFinite(start.getTime()))return;
  const end=new Date(start.getTime()+Math.round(hours*60)*60000);
  attackDraft.value.endedAt=ymd(end)+'T'+p2(end.getHours())+':'+p2(end.getMinutes());
  $('#hrsv').textContent=nf(Math.round((end-start)/36000)/100)+' Std.';
  $('#attackEndInfo').textContent=window.t('headache','Beendet: {time} · Eine Änderung der Dauer passt das Ende an.',{time:fdt(end)});
 }else $('#hrsv').textContent=durationLabel($('#hrs').value);
};
$('#st').onchange=()=>{syncProgressVisibility();if(attackDraft.value.endedAt){const hours=Math.round((new Date(attackDraft.value.endedAt)-new Date($('#st').value))/36000)/100;$('#hrs').value=hours;$('#hrsv').textContent=window.t('headache','{hours} Std. (berechnet, bearbeitbar)',{hours:nf(hours)})}};
function cancelAttack(){if(attackSaving)return;resetA(false);scrollAttackTop()}
$('#cancelA').onclick=cancelAttack;
$('#cancelAttackTop').onclick=cancelAttack;
async function saveAttack(){
 if(attackSaving)return;
 hideAttackNotice();attackSaving=true;$('#cancelAttackTop').disabled=true;applyAttackLock(false);
 try{
 if(!$('#st').value){toast(window.t('headache','Bitte Beginn angeben'));return}
 if(!await ensureFullSnapshot())return;
 addFree();
 if(attackDraft.id){const previous=db.attacks.find(x=>String(x.id)===String(attackDraft.id));if(!previous||!editable(previous)){toast(window.t('headache','Diese Attacke ist gesperrt'));applyAttackLock(true);return}}
 if(attackDraft.value.endedAt&&(!Number.isFinite(Number($('#hrs').value))||Number($('#hrs').value)<=0||Number($('#hrs').value)>48)){toast('Dauer größer als 0 und höchstens 48 Stunden angeben.');return;}
 const endedHours=attackDraft.value.endedAt?Math.round((new Date(attackDraft.value.endedAt)-new Date($('#st').value))/36000)/100:null;
 const o={id:attackDraft.id||Date.now(),start:$('#st').value,hours:endedHours??Number($('#hrs').value),characters:attackDraft.value.characters,painProgress:attackDraft.value.painProgress,endedAt:attackDraft.value.endedAt,pain:$('#painUnknown').checked?null:+$('#pain').value,onset:attackDraft.value.onset,onsetNote:$('#onsetNote').value.trim(),phases:attackDraft.value.phases,functionalImpact:attackDraft.value.functionalImpact,orte:attackDraft.value.orte,sym:attackDraft.value.sym,meds:attackDraft.value.meds.map(m=>({...m,group:window.KSTMedication.groupOf(m)}))};
 if(o.endedAt&&new Date(o.endedAt).getTime()>Date.now()+300000){toast('Das Ende darf nicht in der Zukunft liegen.');return;}
 if(!o.endedAt&&(!Number.isFinite(o.hours)||o.hours<.5||o.hours>24||!Number.isInteger(o.hours*2))){toast('Dauer in Schritten von 30 Minuten bis 24 Stunden angeben.');return;}
 if(o.meds.some(m=>(m.intakes||[]).some(d=>!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(d.at)||!Number.isFinite(new Date(d.at).getTime())))){toast('Bitte Datum und Uhrzeit der Medikamenteneinnahmen prüfen.');return;}
 if(!progressValid(o)){toast(window.t('headache','Bitte Datum und Uhrzeit im Schmerzverlauf prüfen.'));return;}
 if(!editable(o)){toast(window.t('headache','Attacken älter als drei Tage können nicht bearbeitet werden'));return}
 const was=attackDraft.id;
 if(!was&&window.KSTAttackProgressValidation.hasCloseAttack(o.start,db.attacks)){toast('Zwischen zwei Attackenbeginnen muss mindestens eine Stunde liegen. Bitte die vorhandene Attacke bearbeiten.');return;}
 if(was)db.attacks=db.attacks.map(x=>x.id===was?o:x);else db.attacks.push(o);
 // Reserve the ID before awaiting: failed retries update the same attack.
 attackDraft.edit(o);applyAttackLock(false);
 const saved=await saves.saveEntry('attacks',o.id);
 if(!saved)return;
 attackSaving=false;page=0;alist();
 resetA(false);
 const confirmation=was?window.t('headache','✓ Änderungen gespeichert'):window.t('headache','✓ Attacke gespeichert');
 showAttackNotice(confirmation);
 scrollAttackTop();toast(confirmation,12000);
 }catch(_){toast('Speichern fehlgeschlagen – der Entwurf bleibt erhalten.');}
 finally{attackSaving=false;$('#cancelAttackTop').disabled=false;const current=db.attacks.find(a=>String(a.id)===String(attackDraft.id));applyAttackLock(!!current&&!editable(current));updateOngoing();}
}
$('#aform').addEventListener('input',hideAttackNotice);
$('#aform').addEventListener('change',hideAttackNotice);
$('#addA').onclick=saveAttack;
$('#progressSave').onclick=saveAttack;

let impArr=[];
async function impLoad(){const d=$('#impD').value||ymd(new Date());if(!fullSnapshotLoaded&&!loadedDayKeys.has(d)){
  if(!await loadDayOnDemand(d)||$('#impD').value!==d)return;
 }if($('#impD').value!==d)return;impArr=((db.days[d]||{}).imp||[]).slice();chips('#c-imp',G.imp,impArr,impSave)}
async function impSave(){const d=$('#impD').value,selected=impArr.slice();if(!d)return;
 if(!await ensureFullSnapshot())return;
 const e=db.days[d]=db.days[d]||dflt();e.imp=selected;
 if(d===dayDraft.date)dayDraft.value.imp=selected.slice();persist('days',d)}
$('#impD').onchange=impLoad;
$('#st').addEventListener('change',()=>{const v=$('#st').value;if(v){$('#impD').value=v.slice(0,10);impLoad()}});

/* Auswertung */
const MON=['Jan','Feb','Mrz','Apr','Mai','Jun','Jul','Aug','Sep','Okt','Nov','Dez'];
// Online attack detail renderers are provided by attack-detail-renderers.js.
const RANGES=[['7','7 Tage'],['30','30 Tage'],['90','90 Tage'],['180','6 Monate'],['365','12 Monate'],['all','Alles'],['custom','Eigener Zeitraum']];
const IMPS=['Arbeit','Haushalt','Arzt','Notaufn.','Klinik'];
const F0={range:'90',unit:'auto',min:0,med:'',sym:'',fac:'',hideRunalyzeHistory:false};
let F={...F0};
const addD=(d,n)=>{const x=new Date(d+'T12:00:00');x.setDate(x.getDate()+n);return ymd(x)};
const wdOf=d=>(new Date(d+'T12:00:00').getDay()+6)%7;
const meds=a=>(a.meds||[]).map(m=>window.KSTMedication.canonicalName(m.n));
const emoAll=e=>[...new Set([...(e.emo||[]),...Object.values(e.parts||{}).flatMap(p=>p.emo||[])])];
const partMean=(e,key,zero=false)=>enteredMean(e,key);
const stressOf=e=>partMean(e,'stress',true)??(Number(e.stress)||0);
const moodOf=e=>{if(!e)return null;const i=WELLBEING.indexOf(e.wellbeing);if(i>=0)return 5-i;const v=Number(e.mood)||partMean(e,'mood');return Number.isFinite(v)&&v>=1&&v<=5?v:null};
const garminOf=(e,key,date)=>{
 const source=date&&db.garminHistory?.[date] ? db.garminHistory[date] : e?.garmin;
 return source&&source[key]!=null?num(source[key]):null;
};
const nf=v=>v==null?'–':String(Math.round(v*10)/10).replace('.',',');
const {onlineAttackDetails,averageProgressView,progressView}=window.KSTAttackDetailViews.create({esc,fdt,nf,average:window.KstPainProgress.average});
const pc=(a,b)=>b?Math.round(a/b*100):0;
const bkey=(d,u)=>u==='m'?d.slice(0,7):addD(d,-wdOf(d));
const blabel=(k,u)=>u==='m'?MON[+k.slice(5,7)-1]+' '+k.slice(2,4):k.slice(8,10)+'.'+k.slice(5,7)+'.';
function medList(){const options=window.KSTMedication.selectionOptions(db.attacks.flatMap(meds));MEDS.length=0;for(const option of options)MEDS.push(option.n)}

const isRunalyzeHistory=a=>/^ra-[a-f0-9]{17}$/.test(String(a.id))&&/^(?:Historische Daten · RUNALYZE (?:vor )?2025 [|] |RUNALYZE[.])/.test(String(a.onsetNote||''));

function span(attacks){
 const t=ymd(new Date());let to=t,from;
 if(F.range==='custom'){from=$('#f-from').value||addD(t,-89);to=$('#f-to').value||t}
 else if(F.range==='all'){const ds=[...Object.keys(db.days),...Object.keys(db.garminHistory||{}),...attacks.map(a=>a.start.slice(0,10)),...attacks.flatMap(a=>(a.meds||[]).flatMap(m=>(m.intakes||[]).map(d=>d.at.slice(0,10)))),...(db.legacy||[]).map(l=>l.month+'-01')].sort();from=ds[0]||addD(t,-29)}
 else from=addD(t,-(+F.range-1));
 if(to>t)to=t;if(from>to)from=to;if(from<addD(to,-1099))from=addD(to,-1099);
 return[from,to];
}
function calc(){
 const attacks=F.hideRunalyzeHistory?db.attacks.filter(a=>!isRunalyzeHistory(a)):db.attacks;
 const clinicalAttacks=attacks.filter(a=>!isRunalyzeHistory(a));
 const[from,to]=span(attacks),days=[];
 for(let d=from;d<=to;d=addD(d,1))days.push(d);
 const u=F.unit==='auto'?(days.length>150?'m':'w'):F.unit;
 const byDay={};attacks.forEach(a=>{const k=a.start.slice(0,10);(byDay[k]=byDay[k]||[]).push(a)});
 const facOK=d=>{if(!F.fac)return true;const e=db.days[d];return !!e&&(emoAll(e).includes(F.fac)||e.tag.includes(F.fac))};
 const keep=a=>a.pain>=F.min&&(!F.med||meds(a).includes(F.med))&&(!F.sym||a.sym.includes(F.sym));
 const medicationIndex=window.KSTMedication.collect(clinicalAttacks.filter(keep));
 const archivedMedication=window.KSTMedication.collect(attacks.filter(a=>isRunalyzeHistory(a)&&keep(a)));
 const medicationDays=new Set(medicationIndex.timed.map(e=>e.day));
 const historicalDays=new Set([
  ...medicationIndex.undated.map(e=>e.reference),
  ...archivedMedication.timed.map(e=>e.day),
  ...archivedMedication.undated.map(e=>e.reference)
 ]);
 const B=new Map(),R=[];
 days.forEach(d=>{
  const k=bkey(d,u);if(!B.has(k))B.set(k,{k,n:0,rec:0,h:0,hClinical:0,m:0,mHistorical:0,mLegacy:null,zero:0,zeroDays:0,pain:[],hrs:[],imp:G.imp.map(()=>0)});
  const b=B.get(k),e=db.days[d],all=byDay[d]||[],ok=facOK(d),as=ok?all.filter(keep):[];
  const clinical=as.filter(a=>!isRunalyzeHistory(a));
  const headache=as.some(countsAsAttack);
  b.n++;if(e||all.some(a=>!isRunalyzeHistory(a)))b.rec++;
  b.zero+=clinical.filter(zeroPain).length;
  if(!headache&&clinical.some(zeroPain))b.zeroDays++;
  if(ok&&medicationDays.has(d))b.m++;
  if(ok&&historicalDays.has(d))b.mHistorical++;
  if(headache)b.h++;
  if(clinical.some(countsAsAttack)){b.hClinical++;clinical.filter(countsAsAttack).forEach(a=>{if(a.pain!=null)b.pain.push(a.pain);b.hrs.push(a.hours)})}
  if(e&&e.imp&&ok)e.imp.forEach(x=>{const i=G.imp.indexOf(x);if(i>=0)b.imp[i]++});
  R.push({d,e,as,clinical,ok,pain:clinical.length?Math.max(...clinical.map(a=>a.pain)):0,rec:!!(e||all.length),clinicalRecord:!!(e||all.some(a=>!isRunalyzeHistory(a)))});
 });
 const useLeg=u==='m'&&!F.fac&&!F.med&&!F.sym&&F.min<=1;
 if(useLeg)(db.legacy||[]).forEach(L=>{const b=B.get(L.month);if(b){b.mLegacy=Number.isFinite(Number(L.sm))?Number(L.sm):null;if(b.h===0){b.h=L.ks;b.pain=[L.pain];b.hrs=[L.hrs];b.rec=Math.round(L.rec/100*b.n);b.imp=L.imp.slice();b.leg=true}}});
 return{from,to,u,B:[...B.values()],R,attacks,clinicalAttacks};
}

/* Diagramme (reines SVG/HTML, keine externen Bibliotheken) */
// Chart rendering lives in chart-renderers.js, loaded before main.js.
const {line,vbars,hbars,heat,groupedBars}=window.KSTCharts.create({esc,nf,wdOf,fd});

/* Monthly print matrix inspired by the user's clinical diary form. */
function printMatrix(rows){
 // The fixed-width PDF register has its own stable column contract. Extending
 // the online symptom picker must never append unheaded cells to these rows.
 const columns=[['Einseitig','orte','Einseitig'],['Beidseitig','orte','Beidseitig'],
  ['Aktivität','sym','Verstärkung bei körperlicher Aktivität'],['Übelkeit','sym','Übelkeit'],
  ['Erbrechen','sym','Erbrechen'],['Licht','sym','Lichtempfindlichkeit'],
  ['Lärm','sym','Lärmempfindlichkeit'],['Geruch','sym','Geruchsempfindlichkeit'],
  ['Schwindel','sym','Schwindel'],['Konzentration','sym','Konzentrationsstörungen'],
  ['Erschöpfung','sym','Müdigkeit/Erschöpfung'],['Aura','sym','Migräneaura'],['Spannung','sym','Spannungsgefühl']];
 const symptoms=columns.map(([label,key,value])=>[label,a=>(a[key]||[]).includes(value)]);
 const short=columns.map(([label])=>label);
 const impactLabels=['Arbeit','Haushalt','Arzt','Notaufnahme','Klinik'];
 const grouped=new Map();rows.forEach(r=>{const month=r.d.slice(0,7);if(!grouped.has(month))grouped.set(month,[]);grouped.get(month).push(r)});
 let html='<div class="kst-matrix-intro"><h2>Tagesübersicht – Kopfschmerzregister</h2><p>Eine Zeile je Kalendertag. X = Symptom oder Auswirkung vorhanden; grau = kein Eintrag. Bei mehreren Attacken am Tag werden die höchste Stärke und die gesamte Dauer angezeigt.</p></div>';
 grouped.forEach((days,month)=>{
  const monthName=new Date(month+'-01T12:00:00').toLocaleDateString('de-DE',{month:'long',year:'numeric'});
  const widths=[8,8,10,...Array(short.length).fill(5),...Array(5).fill(6),34,18,16,32,51];
  let table='<section class="kst-month-matrix"><table class="kst-matrix"><colgroup>'+widths.map(w=>'<col style="width:'+w+'mm">').join('')+'</colgroup><thead><tr class="kst-matrix-month"><th colspan="'+widths.length+'">'+esc(monthName)+'</th></tr>'+
   '<tr class="kst-matrix-groups"><th colspan="3">Schmerzdaten</th><th colspan="'+short.length+'">Symptome</th><th colspan="5">Auswirkungen</th><th colspan="3">Akutmedikation</th><th colspan="2">Kommentare</th></tr>'+
   '<tr class="kst-matrix-labels"><th class="kst-matrix-vert">Datum</th><th class="kst-matrix-vert">Stärke</th><th class="kst-matrix-vert">Dauer (h)</th>'+
   [...short,...impactLabels].map(s=>'<th class="kst-matrix-vert">'+esc(s)+'</th>').join('')+
   '<th>Medikament</th><th>Dosis / Anzahl</th><th>Wirkung</th><th>Mögliche Auslöser</th><th>Allgemein</th></tr></thead><tbody'+(days.length<=8?' class="kst-matrix-tail"':'')+'>';
  days.forEach((r,index)=>{
   if(days.length>8&&index===days.length-8)table+='</tbody><tbody class="kst-matrix-tail">';
   const attacks=r.as||[],hasRecord=r.rec;
   const clinical=attacks.filter(a=>!isRunalyzeHistory(a));
   const meds=attacks.flatMap(a=>a.meds||[]),impact=r.e?.imp||[];
   const measured=clinical.filter(a=>a.pain!=null);
   const allMedNames=[...new Set(meds.map(m=>m.n).filter(Boolean))];
   const effects=[...new Set(clinical.flatMap(a=>(a.meds||[]).flatMap(m=>medicationEffects(m))).map(e=>({g:'++',m:'+',s:'0'}[e]||'–')))];
   const causes=[...new Set(clinical.flatMap(a=>a.onset||[]))];
   const text=(r.e?.note||'').trim();
   table+='<tr'+(!hasRecord?' class="kst-matrix-missing"':'')+'><td>'+esc(r.d.slice(8,10))+'</td>'+
    '<td>'+(measured.length?Math.max(...measured.map(a=>Number(a.pain))):'–')+'</td>'+
    '<td>'+(clinical.length?nf(clinical.reduce((sum,a)=>sum+(Number(a.hours)||0),0)):'')+'</td>'+
    symptoms.map(([,fn])=>'<td class="kst-matrix-check">'+(clinical.some(fn)?'X':'')+'</td>').join('')+
    G.imp.map(s=>'<td class="kst-matrix-check">'+(impact.includes(s)?'X':'')+'</td>').join('')+
    '<td class="kst-matrix-medications">'+allMedNames.map(name=>'<span class="kst-matrix-medication">'+esc(name)+'</span>').join('')+'</td><td class="kst-matrix-dose">'+esc(meds.map(m=>m.c||1).join(' / '))+'</td><td class="kst-matrix-effect">'+esc(effects.join(' / '))+'</td>'+
    '<td class="kst-matrix-onset">'+esc(causes.join(', '))+'</td><td>'+esc(text.slice(0,140))+'</td></tr>';
  });
  table+='</tbody></table></section>';html+=table;
 });
 return html+'<p class="kst-matrix-legend">Legende: Strich bei Stärke = keine erfasste Attacke; Grau = keine Tagebuchdaten. Medikamentenwirkung: ++ gut, + mittel, 0 schlecht. Alle Angaben stammen aus dem ausgewählten Zeitraum.</p>';
}

/* Filter */
function filterUI(){
 $('#f-range').innerHTML=RANGES.map(r=>'<button type="button" class="chip'+(F.range===r[0]?' on':'')+'" data-r="'+r[0]+'">'+r[1]+'</button>').join('');
 $('#f-custom').hidden=F.range!=='custom';
 const opt=(l,a,v)=>'<option value="">'+l+'</option>'+a.map(x=>'<option'+(x===v?' selected':'')+'>'+esc(x)+'</option>').join('');
 $('#f-med').innerHTML=opt('Alle',[...new Set([...window.KSTMedication.presets.map(p=>p.n),...db.attacks.flatMap(meds)])].sort(),F.med);
 $('#f-sym').innerHTML=opt('Alle',G.sym,F.sym);
 $('#f-fac').innerHTML=opt('Alle Tage',[...G.emo,...G.tag],F.fac);
 $('#f-min').innerHTML=[0,1,2,3,4,5,6,7,8,9,10].map(n=>'<option value="'+n+'">ab '+n+'</option>').join('');
 $('#f-unit').value=F.unit;$('#f-min').value=F.min;
 $('#f-hide-runalyze-history').checked=F.hideRunalyzeHistory;
}
$('#f-range').onclick=e=>{const b=e.target.closest('[data-r]');if(b){F.range=b.dataset.r;stats()}};
$('#flt').addEventListener('change',e=>{const i=e.target.id;
 if(i==='f-unit')F.unit=e.target.value;else if(i==='f-min')F.min=+e.target.value;else if(i==='f-med')F.med=e.target.value;
 else if(i==='f-sym')F.sym=e.target.value;else if(i==='f-fac')F.fac=e.target.value;
 else if(i==='f-hide-runalyze-history')F.hideRunalyzeHistory=e.target.checked;stats()});
// Date widgets do not consistently fire "change" until blur. Recalculate on
// direct date selection as well, while retaining the existing delegated handler.
for(const id of ['f-from','f-to']){
 $('#'+id).addEventListener('input',()=>{if(F.range==='custom')stats();});
}
$('#f-reset').onclick=()=>{F={...F0};$('#f-from').value='';$('#f-to').value='';stats()};
$('#printFilteredStats').onclick=()=>{
 // calc(), charts and the print matrix use the current analysis filters unchanged.
 // The existing print stylesheet hides the filter controls but keeps the filter summary.
 const epoch=window.KSTSession?.epoch;
 if($('#t-s').hidden||!sessionCurrent(epoch))return;
 preparePrintMatrix();
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  if(sessionCurrent(epoch))window.print();
  else window.dispatchEvent(new Event('afterprint'));
 }));
};

let garminLag=0,analysisFoldPreferences=null,analysisDetails=null;
let painGroupChoice='auto';
const analysisFoldIds=['medicationFrequencyRest','dailyMedicationHistory','attackProgressDetails','attackDetails','garminParameters','attackRelationships','attackWeekday','attackHours','attackNotes','garminAttackDetails','garminRawData','periodOverview','wellbeingShares','emotionShares','factorShares','stressPairCoverage','exhaustionPairCoverage','sleepPhaseCoverage','stressDistributionCoverage','garminDailyValues','garminActivityValues','medicationMonths'];
function foldPreferences(){
 if(!analysisFoldPreferences){
  let storage=null,user='browser';
  try{storage=window.localStorage;user=window.OC?.getCurrentUser?.()?.uid||window.OC?.currentUser||user}catch(_){}
  const key='headache:analysis-folds:v1:'+encodeURIComponent(String(user))+':'+(window.location?.pathname||'/');
  analysisFoldPreferences=window.KSTUtils.createFoldPreferences(storage,key,analysisFoldIds);
 }
 return analysisFoldPreferences;
}

function stats(){
 const foldPrefs=foldPreferences();
 analysisDetails=window.KSTAnalysisDetails?.create({onMount:root=>{for(const node of root.querySelectorAll('details[id]')){const open=foldPrefs.get(node.id);if(typeof open==='boolean')node.open=open;node.addEventListener('toggle',()=>{if(node.isConnected)foldPrefs.remember([[node.id,node.open]])})}}})||null;
 const defer=(id,build)=>analysisDetails?analysisDetails.defer(id,build):build();
 foldPrefs.remember(Array.from(document.querySelectorAll?.('#stats details[id]')||[],node=>[node.id,node.open]));
 filterUI();
 const C=calc(),R=C.R,B=C.B,u=C.u,AT=[];R.forEach(r=>r.as.forEach(a=>AT.push(a)));
 const analysisAttacks=AT.filter(a=>!isRunalyzeHistory(a));
 const hd=B.reduce((s,b)=>s+b.h,0),diffuseDays=B.reduce((s,b)=>s+b.zeroDays,0),md=B.reduce((s,b)=>s+b.m,0),lab=B.map((b,i)=>u==='w'&&i===0?blabel(C.from,u):blabel(b.k,u));
 const card=(t,b)=>{
  const printId=t.startsWith('Kopfschmerztage und Medikamententage pro ')?'pdfDays':({'Kopfschmerzdauer (Ø Stunden pro Attacke)':'pdfDuration','Schmerzstärke im Zeitverlauf':'pdfStrength','Verwendete Schmerzmittel':'pdfMedications','Wirkung der Medikamente':'pdfEffects'}[t]);
  return '<div class="card"'+(printId?' id="'+printId+'"':'')+'><h2>'+t+'</h2>'+b+'</div>';
 };
 const fold=(title,body,id='')=>'<details class="card kst-fold"'+(id?' id="'+id+'"':'')+'><summary><h2>'+title+'</h2></summary>'+(typeof body==='function'?defer(id,body):body)+'</details>';
 const kp=(v,l)=>'<div class="kpi"><b>'+v+'</b><span>'+l+'</span></div>';
 const lg=a=>'<div class="lg">'+a.map(x=>'<span style="--k:'+x[0]+'">'+x[1]+'</span>').join('')+'</div>';
 const per=u==='m'?'Monat':'Woche';
 const ft=[F.min>1?'Stärke ab '+F.min:'',F.med,F.sym,F.fac?'Tage mit '+F.fac:'',F.hideRunalyzeHistory?'RUNALYZE-Historie ausgeblendet':''].filter(Boolean).join(', ');
 let h='<div id="periodSummary"><p class="mu" id="sum">'+fd(C.from)+' – '+fd(C.to)+(ft?' · Filter: '+esc(ft):'')+(B.some(b=>b.leg||b.mLegacy!==null)?' · enthält importierte Monatswerte (📥)':'')+'</p>';
 const painful=analysisAttacks.filter(countsAsAttack);
 const measured=painful.filter(a=>a.pain!=null);
 h+='<div id="summaryStats" class="card kpis">'+kp(hd,'Kopfschmerztage')+kp(painful.length,'Schmerzattacken')+kp(diffuseDays,'Diffuse Tage')+kp(md,'Medikamententage (datiert)')+kp(nf(av(measured,a=>a.pain)),'Ø Ausgangsstärke')+kp(nf(av(painful,a=>a.hours)),'Ø Dauer (h)')+'</div></div>';
 // Build one relationship workspace and append it after the general statistics.
 const generalHeader=h;h='';
 const observedDate=date=>addD(date,-window.KSTGarmin.normalizeLag(garminLag));
 const inRange=date=>date>=C.from&&date<=C.to;
 const comparisonRecords=window.KSTGarmin.comparisonRecords(R.map(r=>({...r,as:r.clinical,rec:r.clinicalRecord})),C.clinicalAttacks);
 {
  const hiddenDays=new Set(db.attacks.filter(isRunalyzeHistory).flatMap(a=>[a.start.slice(0,10),...(a.meds||[]).flatMap(m=>(m.intakes||[]).map(d=>d.at.slice(0,10)))]));
  for(const record of comparisonRecords){
   // An excluded attack must not turn its day into a control without an attack.
   if(hiddenDays.has(record.d)&&!record.as.some(a=>Number(a.pain)>0))record.comparisonExcluded=true;
  }
 }
 const observations=comparisonRecords.filter(r=>r.ok&&r.rec&&!r.comparisonExcluded).map(r=>{
  const sourceDate=observedDate(r.d),valid=inRange(sourceDate);
  return {...r,sourceDate,e:valid?db.days[sourceDate]:null,g:valid?{...(db.days[sourceDate]?.garmin||{}),...(db.garminHistory?.[sourceDate]||{})}:null};
 });
 const journals=R.filter(r=>r.ok&&r.e);
 const validNumber=(value,max)=>{if(value==null||value===''||typeof value==='boolean')return null;const n=num(value);return Number.isFinite(n)&&n>=0&&n<=max?n:null};
 const ownStress=e=>!e?null:enteredMean(e,'stress')??(e.stressSetDaily===true||Number(e.stress)>0?validNumber(e.stress,10):null);
 const garminValue=(r,key,max)=>validNumber(r.g?.[key],max);
 const readActivityGarmin=date=>({...db.days[date]?.garmin,...db.garminHistory?.[date]});
 const activityDaily=window.KSTGarmin.activityRows(R,readActivityGarmin,date=>addD(date,-1),ymd(new Date()));
 const activityByDate=new Map(activityDaily.map(r=>[r.d,r]));
 const metrics=[
  {label:'Stimmung (1–5)',read:r=>moodOf(r.e)},
  {label:'Garmin-Stress (0–100)',read:r=>garminValue(r,'stress',100)},
  {label:'Garmin-Ruhepuls (S/min)',read:r=>garminValue(r,'restingHr',240)},
  {label:'Garmin-Schlaf (Std.)',read:r=>garminValue(r,'sleep',24)},
  {label:'Schlaf, eigene Angabe (Std.)',read:r=>validNumber(r.e?.sleep,24)},
  ...window.KSTGarmin.activityFields.map((key,i)=>({label:['Schritte','Moderate Intensitätsminuten','Intensive Intensitätsminuten'][i],read:r=>window.KSTGarmin.activityRead(r.g,key)})),
  ...['moderateIntensityMinutes','vigorousIntensityMinutes'].map((key,i)=>({label:(i?'Intensiv':'Moderat')+': Abweichung vom eigenen 28-Tage-Ø (%)',read:r=>inRange(r.sourceDate)?activityByDate.get(r.sourceDate)?.values[key].baselinePercent??null:null}))
 ];
 const metricRows=window.KSTUtils.attackMetricRows(observations,metrics);
 const valueCell=v=>nf(v.mean)+' <small>n='+v.n+' / '+v.days+' Tage · '+pc(v.n,v.days)+' % Datenabdeckung</small>';
 const delta=v=>v==null?'–':(v>0?'+':'')+nf(v);
 const comparisonTable='<div class="wrap"><table class="kst-relation-table"><thead><tr><th>Messwert</th><th>Mit passender Attacke</th><th>Ohne dokumentierten Schmerz</th><th>Δ mit − ohne</th></tr></thead><tbody>'+metricRows.map(row=>'<tr><th scope="row">'+esc(row.label)+'</th><td>'+valueCell(row.withAttack)+'</td><td>'+valueCell(row.withoutAttack)+'</td><td>'+delta(row.delta)+'</td></tr>').join('')+'</tbody></table></div>';
 const recorded=observations.length,attackDays=observations.filter(r=>r.as.some(a=>Number(a.pain)>0)).length;
 h+='<details id="attackRelationships" class="card kst-fold kst-stat-group kst-relationship-workspace"><summary><h2>Zusammenhänge</h2></summary><div class="kst-stat-group-body">';
 h+=card('Zusammenhänge mit Attackentagen',
  '<p>Stimmung, Emotionen, Tagesfaktoren, Stress, Ruhepuls und Schlaf für dieselben Attackentage vergleichen.</p>'+
  '<p class="mu">'+comparisonRecords.filter(r=>r.ok&&r.rec&&r.comparisonExcluded).length+' erfasste Tage vom Gruppenvergleich ausgeschlossen (kein Tageseintrag oder dokumentierter Schmerz ohne passenden Attackenbeginn). '+recorded+' verglichene Tage · '+attackDays+' mit und '+(recorded-attackDays)+' ohne dokumentierten Schmerz. Zuordnung: '+esc(window.KSTGarmin.lagLabel(garminLag))+'. Zeitraum und alle aktiven Filter gelten für diesen Bereich. Vergleichstage ohne passenden Attackenbeginn werden nur mit Tageseintrag und ohne dokumentierte Schmerzüberlappung aufgenommen. Das bestätigt keine Schmerzfreiheit.</p>'+
  comparisonTable+'<p class="mu">Jeder Tag zählt einmal, jeder Messwert hat seine eigene Fallzahl n. Garmin allein bestätigt keinen attackenfreien Tag. Fehlende Werte bleiben ohne Wert; gemessene Null zählt. Stimmung: 1 = Erschöpft, 5 = Top. Beobachtungen außerhalb des Zeitraums werden ausgelassen. Zusammenhänge zeigen keine Ursache; Tageswerte belegen keine Reihenfolge vor oder nach einer Attacke.</p>');
 const categoryTable=(title,labels,readValues,records=observations)=>{
  const rows=window.KSTUtils.categoryAttackRows(labels,records,readValues);
  const share=v=>v.n?v.attacks+' / '+v.n+' Tage <small>('+nf(v.share)+' %)</small>':'–';
  return '<details id="'+({'Fünf Stufen des Tagesbefindens':'wellbeingShares','Emotionen':'emotionShares','Tagesfaktoren':'factorShares'}[title])+'" class="kst-relations"><summary>'+esc(title)+' – Attackenanteile anzeigen</summary><div class="wrap"><table class="kst-relation-table"><thead><tr><th>Merkmal</th><th>Mit Merkmal: Attackentage / Tage</th><th>Ohne Markierung: Attackentage / Tage</th><th>Δ Prozentpunkte</th></tr></thead><tbody>'+rows.map(row=>'<tr><th scope="row">'+esc(row.label)+'</th><td>'+share(row.present)+'</td><td>'+share(row.absent)+'</td><td>'+delta(row.delta)+'</td></tr>').join('')+'</tbody></table></div>'+(rows.length?'':'<p class="mu">Keine passenden Einträge.</p>')+'</details>';
 };
 h+=card('Stimmung und Tagesbefinden in Beziehung zu Attacken',
  categoryTable('Fünf Stufen des Tagesbefindens',WELLBEING,r=>[r.e.wellbeing||WELLBEING[5-Number(r.e.mood)]],observations.filter(r=>r.e&&WELLBEING.includes(r.e.wellbeing||WELLBEING[5-Number(r.e.mood)])))+
  '<p class="mu">Die fünf Stufen werden getrennt verglichen. Hier werden nur Tage mit einer der fünf erfassten Stufen verglichen; die Vergleichsgruppe enthält jeweils die anderen Stufen. Kleine Gruppen sind wenig belastbar.</p>');
 h+=card('Emotionen und Tagesfaktoren: Attackenanteile',categoryTable('Emotionen',G.emo,r=>emoAll(r.e))+categoryTable('Tagesfaktoren',G.tag,r=>r.e.tag||[]));

 h+='<p class="mu">Mehrere Emotionen und Faktoren können am selben Tag vorkommen. Ohne Markierung heißt nicht sicher, dass das Merkmal fehlte. Es werden nur Tage mit Tagebucheintrag am Beobachtungstag verglichen; keine Freitexte automatisch bewertet.</p>';
 const relationshipOverview=h;h='';
 // Compare Garmin stress and own ratings on the same paired-day sample.
 const paired=observations.filter(r=>garminValue(r,'stress',100)!==null&&ownStress(r.e)!==null);
 const pairedMood=observations.filter(r=>garminValue(r,'stress',100)!==null&&moodOf(r.e)!==null);
 const moodPairGroups=[['Alle erfassten Tage',pairedMood],['Mit passender Attacke',pairedMood.filter(r=>r.as.some(a=>Number(a.pain)>0))],['Ohne passende Attacke',pairedMood.filter(r=>!r.as.some(a=>Number(a.pain)>0))]];
 const pairGroups=[['Alle erfassten Tage',paired],['Mit passender Attacke',paired.filter(r=>r.as.some(a=>Number(a.pain)>0))],['Ohne passende Attacke',paired.filter(r=>!r.as.some(a=>Number(a.pain)>0))]];
 const groupedRecords=new WeakMap();
 const groupAverage=(records,read)=>{
  let grouped=groupedRecords.get(records);
  if(!grouped){grouped=new Map();for(const r of records){const key=bkey(r.d,u);if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(r)}groupedRecords.set(records,grouped)}
  return B.map(b=>av(grouped.get(b.k)||[],read));
 };
 const bands=B.map(b=>b.hClinical);
 const detailRecords=comparisonRecords.map(r=>({...r,bucket:bkey(r.d,u)}));
 const readDetailGarmin=date=>!inRange(date)?null:{...(db.days[date]?.garmin||{}),...(db.garminHistory?.[date]||{})};

 const pairedGarmin=groupAverage(paired,r=>garminValue(r,'stress',100));
 const pairedOwn=groupAverage(paired,r=>ownStress(r.e));
 h+=card('Garmin-Stress, eigene Bewertung und Erschöpfung',
  '<h3>Garmin-Stress und eigene Stressbewertung</h3>'+
  line(lab,[{c:'#25877d',v:pairedGarmin.map(v=>v===null?null:v/10)},{c:'var(--c1)',v:pairedOwn}],10,bands)+lg([['#25877d','Garmin-Stress (0–100, grafisch durch 10 geteilt)'],['var(--c1)','Eigene Bewertung (0–10)']])+
  '<p class="mu">Nur Tage mit beiden Messwerten, zugeordnet nach obiger Auswahl. Farbiger Hintergrund: Zeitraum mit passender Attacke. Zwei unterschiedliche Messmethoden; gleiche Linienhöhe bedeutet nicht gleiche Stressintensität.</p>'+
  '<details id="stressPairCoverage" class="kst-relations"><summary>Zahlen und Datenabdeckung anzeigen</summary><div class="wrap"><table class="kst-relation-table"><thead><tr><th>Gruppe</th><th>Ø Garmin-Stress (0–100)</th><th>Ø eigene Bewertung (0–10)</th><th>Gepaarte Tage</th></tr></thead><tbody>'+pairGroups.map(([label,rows])=>'<tr><th scope="row">'+label+'</th><td>'+nf(av(rows,r=>garminValue(r,'stress',100)))+'</td><td>'+nf(av(rows,r=>ownStress(r.e)))+'</td><td>'+rows.length+'</td></tr>').join('')+'</tbody></table></div><p class="mu">'+paired.length+' / '+recorded+' erfasste Tage mit beiden Werten ('+pc(paired.length,recorded)+' %).</p></details>');
 h+=card('Garmin-Stress und Erschöpfung aus dem Tagesbefinden',
  line(lab,[{c:'#25877d',v:groupAverage(pairedMood,r=>garminValue(r,'stress',100))},{c:'#b06f9b',axis:'right',v:groupAverage(pairedMood,r=>moodOf(r.e))}],100,bands,true)+
  lg([['#25877d','Garmin-Stress (0–100, linke Achse)'],['#b06f9b','Tagesbefinden (1–5, rechte Achse)']])+
  '<p class="mu">Erschöpfung wird über die bestehende Fünf-Stufen-Bewertung dargestellt: 1 = Erschöpft bis 5 = Top. Rechts steht Erschöpft oben, damit höhere Belastung bei beiden Linien nach oben zeigt. Keine neue Erschöpfungsskala. Pro Vergleich nur Tage mit Garmin-Stress und gültigem Tagesbefinden; diese Fallzahl kann vom Stressvergleich darüber abweichen. Wochen-/Monatspunkte zeigen Mittelwerte der Stufen.</p>'+
  '<details id="exhaustionPairCoverage" class="kst-relations"><summary>Zahlen und Datenabdeckung: Erschöpfung anzeigen</summary><div class="wrap"><table class="kst-relation-table"><thead><tr><th>Gruppe</th><th>Ø Garmin-Stress (0–100)</th><th>Ø Tagesbefinden (1–5)</th><th>Gepaarte Tage</th></tr></thead><tbody>'+moodPairGroups.map(([label,rows])=>'<tr><th scope="row">'+label+'</th><td>'+nf(av(rows,r=>garminValue(r,'stress',100)))+'</td><td>'+nf(av(rows,r=>moodOf(r.e)))+'</td><td>'+rows.length+'</td></tr>').join('')+'</tbody></table></div><p class="mu">'+pairedMood.length+' / '+recorded+' erfasste Tage mit Garmin-Stress und Tagesbefinden ('+pc(pairedMood.length,recorded)+' %).</p></details>');
 const garminComparison=()=>window.KSTGarmin.renderComparison(detailRecords,readDetailGarmin,date=>addD(date,-1),garminLag,false,false);
 const stressAnalytics=h;h='';
 const trends=R.filter(r=>r.ok&&(r.e||db.garminHistory?.[r.d])).map(r=>({...r,g:{...(r.e?.garmin||{}),...(db.garminHistory?.[r.d]||{})}}));
 const moodTimeline=card('Stimmung und Attackentage im Verlauf',line(lab,[{c:'var(--c2)',v:groupAverage(journals,r=>moodOf(r.e))}],5,bands)+lg([['var(--c2)','Stimmung: 1 Erschöpft bis 5 Top']])+'<p class="mu">Verläufe zeigen den tatsächlichen Beobachtungstag; farbiger Hintergrund markiert Zeiträume mit Attacken. Die Zuordnung oben gilt für die Vergleichstabellen und den Stressvergleich.</p>');
 const parameterTrends=()=>window.KSTGarmin.renderParameterTrends(detailRecords,B.map(b=>({k:b.k,label:blabel(b.k,u)})),readDetailGarmin,date=>validNumber(db.days[date]?.sleep,24),false);
 const restingTrend=()=>card('Ruhepuls',line(lab,[{c:'#b06f9b',v:groupAverage(trends,r=>garminValue(r,'restingHr',240))}],undefined,bands)+lg([['#b06f9b','Ruheherzfrequenz (Schläge/min)']]));
 const activityTrend=card('Aktivität: Intensitätsminuten und Schritte',
  '<p class="mu">Moderate und intensive Minuten getrennt, ohne doppelte Gewichtung. Wochen-/Monatssäulen zeigen durchschnittliche gültige Tageswerte, keine Wochensummen. Der eigene Durchschnitt umfasst die vorherigen 28 Kalendertage aus den gespeicherten Garmin-Daten, auch vor dem gewählten Zeitraum. Fehlende Tage werden ausgelassen; Abdeckung siehe Tageswerte. Weniger als 14 Werte sind als wenige Daten markiert. Keine medizinische Belastungsschwelle.</p>'+
  '<h3>Intensitätsminuten: moderat und intensiv</h3>'+groupedBars(lab,[
   {label:'Moderat (min)',c:'#25877d',v:groupAverage(activityDaily,r=>r.values.moderateIntensityMinutes.value)},
   {label:'Intensiv (min)',c:'#b06f9b',v:groupAverage(activityDaily,r=>r.values.vigorousIntensityMinutes.value)}
  ])+lg([['#25877d','Moderat (min)'],['#b06f9b','Intensiv (min)']])+
  '<p class="mu">Beide Intensitätsstufen auf derselben Minutenachse. Der persönliche 28-Tage-Vergleich steht in den Tageswerten und unter Zusammenhänge.</p>'+
  '<h3>Schritte</h3>'+groupedBars(lab,[{label:'Schritte',c:'#25877d',v:groupAverage(activityDaily,r=>r.values.steps.value)}],
   {label:'Ø vorherige 28 Tage',c:'#b06f9b',v:groupAverage(activityDaily.filter(r=>r.values.steps.value!==null),r=>r.values.steps.baseline)})+lg([['#25877d','Schritte · Tageswert'],['#b06f9b','Ø vorherige 28 Tage']])+
  '<p class="mu">Heutige Werte sind vorläufig; auch frühere Werte hängen von Tragezeit und Synchronisierung ab. Der Vortag ist immer der vorherige Kalendertag; bei fehlendem Wert bleibt die Differenz leer. Prozentänderungen nur bei Vergleichswert größer 0. Niedrige Aktivität am Attackentag kann eine Folge der Beschwerden sein. Ganztageswerte belegen keine zeitliche Reihenfolge und keine Ursache. Zeitversetzte Gruppenvergleiche stehen unter Zusammenhänge.</p>'+
  '<details id="garminActivityValues"><summary>Tageswerte, Vortagsvergleich und Datenabdeckung</summary>'+defer('activity-values',()=>window.KSTGarmin.renderActivityTable(activityDaily))+'</details>');
 const notes=()=>{const noteDays=R.map(r=>({...r,as:r.clinical})).filter(r=>r.ok&&(r.e&&['mo','mi','ab','note'].some(k=>r.e[k]?.trim())||r.ok&&r.as.some(a=>a.onsetNote?.trim()))).slice().reverse();
 return '<p class="mu">'+noteDays.length+' Tage mit Notizen im Zeitraum; die letzten 30 werden angezeigt.</p>'+noteDays.slice(0,30).map(r=>'<article class="kst-day-context"><h3>'+fd(r.d)+'</h3>'+[['mo','Morgens'],['mi','Nachmittags'],['ab','Abends'],['note','Notizen']].filter(([k])=>r.e?.[k]?.trim()).map(([k,label])=>'<p><strong>'+label+':</strong> '+esc(r.e[k])+'</p>').join('')+r.as.filter(a=>a.onsetNote?.trim()).map(a=>'<p><strong>Attacke:</strong> '+esc(a.onsetNote)+'</p>').join('')+'</article>').join('');};
 const relationshipAnalytics=relationshipOverview+moodTimeline+'</div></details>';
 h=generalHeader;
 h+=card('Kopfschmerztage und Medikamententage pro '+per,line(lab,[{c:'var(--c1)',v:B.map(b=>b.h)},{c:'var(--c2)',v:B.map(b=>b.m)},{c:'#999',label:'Historische Medikamententage',v:B.map(b=>b.mHistorical||null)},{c:'#c58b25',v:B.map(b=>b.mLegacy)},{c:'#d6a000',v:B.map(b=>b.zeroDays||null)}])+lg([['var(--c1)','Kopfschmerztage'],['var(--c2)','Medikamententage (datiert, alle Gruppen)'],['#999','Historische Medikamententage'],['#c58b25','Historische Monatswerte (gesamter Monat)'],['#d6a000','Diffus (Stärke 0 ohne Medikation)']])+'<p class="mu">Eine Attacke mit dokumentierter Einnahme zählt auch bei Stärke 0 als Kopfschmerztag. Die historische Reihe zeigt RUNALYZE-Einnahmen am dokumentierten Einnahmetag und undatierte Einnahmen am zugehörigen Attackentag. Importierte Monatssummen bilden eine eigene Reihe. Die Reihen können sich überschneiden und dürfen nicht addiert werden. Filter beziehen sich auf die zugehörige Attacke, Tagesfaktoren auf den Einnahmetag.</p>');
 h+=fold('Prophylaxe und Dauermedikation',()=>window.KSTDailyMedication.history(db.days,C.from,C.to)+(window.KSTMedicationPlans?'<h3>Plan- und Dosierungsänderungen</h3><div class="wrap"><table><tbody>'+window.KSTMedicationPlans.history(Object.fromEntries(Object.entries(db.days).filter(([date])=>date<=C.to)))+'</tbody></table></div>':''),'dailyMedicationHistory');
 h+=fold('Dokumentierte Medikamenteneinnahmen',()=>window.KSTMedication.render(window.KSTMedication.collect(C.clinicalAttacks),C.from,C.to,esc,{legacy:db.legacy||[],defer}),'medicationCounts');
 h+=card('Kopfschmerzdauer (Ø Stunden pro Attacke)',line(lab,[{c:'var(--c2)',v:B.map(b=>b.hrs.length?av(b.hrs,x=>x):null)}])+'<p class="mu">Beim historischen RUNALYZE-Import gesetzte Dauern bleiben ausgeblendet.</p>');
 h+=window.KSTPainPeriodView.render(analysisAttacks,C.from,C.to,painGroupChoice,F.range,{line,nf,fd,card});
 // Aggregated pain progression removed; individual attack curves remain available.
 const mc={},md2={};AT.forEach(a=>{const seen=new Set();for(const m of a.meds||[]){const name=window.KSTMedication.canonicalName(m.n);md2[name]=(md2[name]||0)+(m.c||1);if(!seen.has(name)){seen.add(name);mc[name]=(mc[name]||0)+1}}});
 const mi=Object.entries(mc).sort((a,b)=>md2[b[0]]-md2[a[0]]).map(([l,c])=>({l,a:c,t:c+'× ('+pc(c,AT.length)+'%)'+((md2[l]||0)>c?' · '+md2[l]+' Einn.':'')}));
 h+=card('Verwendete Schmerzmittel',hbars(mi.slice(0,5),Math.max(1,...mi.map(i=>i.a)))+(mi.length>5?'<details id="medicationFrequencyRest"><summary>Weitere Medikamente ('+(mi.length-5)+')</summary>'+defer('medication-frequency-rest',()=>hbars(mi.slice(5),Math.max(1,...mi.map(i=>i.a))))+'</details>':''));
 const ef={};analysisAttacks.forEach(a=>(a.meds||[]).forEach(m=>{const name=window.KSTMedication.canonicalName(m.n),o=ef[name]=ef[name]||{g:0,m:0,s:0,o:0};medicationEffects(m).forEach(e=>o[e||'o']++)}));
 const er=Object.entries(ef).sort((x,y)=>Object.values(y[1]).reduce((p,q)=>p+q,0)-Object.values(x[1]).reduce((p,q)=>p+q,0)).slice(0,8).map(([l,o])=>{const t=o.g+o.m+o.s+o.o;
  return '<div class="hb"><span class="hl">'+esc(l)+'</span><div class="hbw st">'+['g','m','s','o'].map(k=>o[k]?'<i class="'+k+'" style="width:'+pc(o[k],t)+'%" title="'+o[k]+'"></i>':'').join('')+'</div><b>'+(o.g+o.m+o.s?o.g+' / '+o.m+' / '+o.s:'–')+'</b></div>'}).join('');
 h+=card('Wirkung der Medikamente',er?lg([['#2e9e5b','Gut'],['#e0a020','Mittel'],['var(--c1)','Schlecht'],['var(--bd)','nicht bewertet']])+er+'<p class="mu" style="margin:8px 0 0">Zahlen: gut / mittel / schlecht. Einzelbewertungen werden je Einnahme gezählt, Gesamtbewertungen einmal je Medikament und Attacke. Importierte RUNALYZE-Historie ist hier ausgeblendet.</p>':'<p class="mu">Keine Daten für diese Auswahl.</p>');
 const share=(list,key)=>list.map(l=>{const c=analysisAttacks.filter(a=>(a[key]||[]).includes(l)).length;return{l,a:c,t:pc(c,analysisAttacks.length)+'%'}}).filter(x=>x.a).sort((x,y)=>y.a-x.a);
 h+='<details id="attackDetails" class="card kst-fold kst-stat-group"><summary><h2>Details zur Attacke</h2></summary><div class="kst-stat-group-body">';
 h+=card('Ort (Anteil der Attacken)',hbars(share(G.orte,'orte'),Math.max(1,analysisAttacks.length)));
 h+='<div class="kst-online-attack-details">'+card('Schmerzcharakter (Anteil der Attacken)',hbars(share(CHARACTERS,'characters'),Math.max(1,analysisAttacks.length)))+fold('Dokumentierte Schmerzwerte und Attackenende',()=>onlineAttackDetails(analysisAttacks),'attackProgressDetails')+'</div>';

 h+=card('Auftreten der Attacken (Anteil)',hbars(share(G.onset,'onset'),Math.max(1,analysisAttacks.length)));
 h+=card('Begleitsymptome (Anteil der Attacken)',hbars(share(G.sym,'sym'),Math.max(1,analysisAttacks.length)));
 h+=fold('Wochentag des Beginns',vbars(['Mo','Di','Mi','Do','Fr','Sa','So'],[0,1,2,3,4,5,6].map(i=>analysisAttacks.filter(a=>wdOf(a.start.slice(0,10))===i).length),'var(--c1)'),'attackWeekday');
 const knownHours=analysisAttacks.filter(a=>window.KSTUtils.hasKnownAttackHour(a,new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'})));
 h+=fold('Uhrzeit des Beginns',vbars([...Array(24).keys()].map(String),[...Array(24).keys()].map(i=>knownHours.filter(a=>+a.start.slice(11,13)===i).length),'var(--c2)')+'<p class="mu">Die historische RUNALYZE-Historie und weitere Platzhalter für unbekannte Startuhrzeiten bleiben ausgeblendet.</p>','attackHours');
 h+=fold('Notizen',notes,'attackNotes');
 h+='</div></details>';
 h+='<details id="garminParameters" class="card kst-fold kst-stat-group"><summary><h2>Garmin Parameter</h2></summary><div class="kst-stat-group-body"><div class="card">'+'<label for="garminLag">Beobachtungen zuordnen</label><select id="garminLag">'+window.KSTGarmin.lagOptions(garminLag)+'</select>'+ '<p class="mu">Gilt für die Garmin-Vergleiche und den Bereich Zusammenhänge. Die Rohdaten-Verläufe zeigen den tatsächlichen Beobachtungstag.</p></div>'+stressAnalytics;
 h+=activityTrend;
 const sleepNights=R.length>=28?comparisonRecords:window.KSTGarmin.comparisonRecords(
  Array.from({length:28},(_,i)=>({d:addD(C.to,i-27)})),C.clinicalAttacks);
 h+=window.KSTGarmin.renderSleepTiming(sleepNights,db.garminHistory||{},line,defer);
 h+=fold('Schlaf und Stress im Zusammenhang mit Attacken',garminComparison,'garminAttackDetails');
 h+=fold('Rohdaten',()=>{const values=parameterTrends();return values.sleep+values.stress+restingTrend()+'<details id="garminDailyValues" class="kst-relations"><summary>Tägliche Messwerte anzeigen</summary>'+defer('garmin-daily-values',values.renderRaw)+'</details>'},'garminRawData');
 h+='</div></details>';
 const tb=()=>B.slice().reverse().map(b=>{
  const coverage=pc(b.rec,b.n),impacts=IMPS.map((label,i)=>b.imp[i]?label+': '+b.imp[i]:null).filter(Boolean);
  return '<tr'+(coverage<80?' class="g"':'')+'><td><strong>'+blabel(b.k,u)+(b.leg?' 📥':'')+'</strong><small>'+coverage+' % erfasst</small></td>'+
   '<td>'+b.h+'</td><td>'+b.m+'</td><td>'+nf(b.pain.length?av(b.pain,x=>x):null)+'</td><td>'+nf(b.hrs.length?av(b.hrs,x=>x):null)+'</td>'+
   '<td>'+(impacts.length?esc(impacts.join(' · ')):'–')+'</td></tr>';
 }).join('');
 h+=fold('Übersicht pro '+per,()=>'<div class="wrap"><table class="kst-summary-table"><colgroup><col style="width:20%"><col style="width:10%"><col style="width:10%"><col style="width:12%"><col style="width:12%"><col style="width:36%"></colgroup><thead><tr><th>Zeitraum</th><th>KS</th><th>SM</th><th>Ausgangsstärke Ø</th><th>Dauer Ø</th><th>Auswirkungen</th></tr></thead><tbody>'+tb()+'</tbody></table></div><p class="mu" style="margin:8px 0 0">KS = Kopfschmerztage, SM = Schmerzmitteltage, Ausgangsstärke = erster erfasster Schmerzwert je Attacke, Dauer in Stunden. Grau: weniger als 80 % der Tage erfasst. 📥 = importierte Monatswerte.</p>','periodOverview');
 h+=relationshipAnalytics;
 $('#stats').innerHTML=h;
 for(const node of document.querySelectorAll?.('#stats details[id]')||[]){
  const open=foldPrefs.get(node.id);if(typeof open==='boolean')node.open=open;
  node.addEventListener('toggle',()=>{if(node.isConnected)foldPrefs.remember([[node.id,node.open]])});
 }
 analysisDetails?.bind($('#stats'));
 const lagSelect=$('#garminLag');if(lagSelect)lagSelect.onchange=()=>{garminLag=window.KSTGarmin.normalizeLag(lagSelect.value);stats();$('#garminLag')?.focus()};
 const selectBucket=event=>{
  if(event.type==='keydown'&&!['Enter',' '].includes(event.key))return;
  const grouping=event.target.closest('[data-pain-group]');
  if(grouping?.dataset?.painGroup){event.preventDefault();painGroupChoice=grouping.dataset.painGroup;stats();return;}
  const target=event.target.closest('[data-garmin-from]');if(!target)return;
  event.preventDefault();F.range='custom';$('#f-from').value=target.dataset.garminFrom;$('#f-to').value=target.dataset.garminTo;
  F.unit='w';stats();$('#sum')?.scrollIntoView({block:'start'});
 };
 $('#stats').onclick=selectBucket;$('#stats').onkeydown=selectBucket;
}
// The potentially large clinical matrix is prepared only when printing.
// It must never interrupt or blank the interactive statistics view.
function preparePrintMatrix(){
 if(window.KSTSession&&!window.KSTSession.ready)return;
 analysisDetails?.materializeAll();
 if($('#t-s').hidden&&!$('#app-content').classList.contains('kst-print-stats'))return;
 const container=$('#stats');if(!container||container.querySelector('#pdfDetails'))return;
 const printable=document.createElement('div');printable.id='pdfDetails';
 try { printable.innerHTML=printMatrix(calc().R); }
 catch(error){
  console.error('Headache: PDF-Monatsmatrix konnte nicht erzeugt werden',error);
  printable.innerHTML='<p class="mu">Monatsmatrix nicht verfügbar. Die übrigen Auswertungen bleiben erhalten.</p>';
 }
 container.appendChild(printable);
}
window.addEventListener('beforeprint',preparePrintMatrix);
window.addEventListener('afterprint',()=>document.getElementById('pdfDetails')?.remove());
$('#exp').onclick=()=>{
 const A=[...db.attacks].sort((a,b)=>a.start<b.start?-1:1).map(a=>fdt(new Date(a.start))+': Stärke '+painLabel(a.pain)+', '+a.hours+' h'+(a.orte.length+a.sym.length?', '+[].concat(a.orte,a.sym).join(', '):'')+(medStr(a)?', '+medStr(a):'')+(window.KSTClinical.text(a)?', '+window.KSTClinical.text(a):''));
 const D=Object.keys(db.days).sort().map(d=>{const e=db.days[d];return fd(d)+': Stimmung '+(moodOf(e)?nf(moodOf(e)):'–')+'/5, Stress '+nf(stressOf(e))+'/10, Müdigkeit '+e.fat+'/10'+(e.sleep?', Schlaf '+e.sleep+' h':'')+(e.dailyMedications?.length?', Prophylaxe/Dauermedikation: '+window.KSTDailyMedication.describe(e.dailyMedications):'')+(e.tag.length?', '+e.tag.join(', '):'')+((e.imp||[]).length?', '+e.imp.join(', '):'')});
 copy('ATTACKEN\n'+(A.join('\n')||'–')+'\n\nTAGE\n'+(D.join('\n')||'–'));
};

$('#downloadRejected').onclick=()=>{
 const url=URL.createObjectURL(new Blob([JSON.stringify(rejectedDrafts(),null,2)],{type:'application/json;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='headache-ungespeicherte-entwuerfe-'+ymd(new Date())+'.json';
 document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
/* JSON-Sicherung vor größeren Importen */
$('#backupJson').onclick=async()=>{
 const epoch=window.KSTSession?.epoch;
 // The startup read is intentionally partial. Never export a partial diary.
 if(!await ensureFullSnapshot()){toast('Vollständige Sicherung konnte nicht geladen werden. Bitte erneut versuchen.');return;}
 if(!sessionCurrent(epoch))return;
 const payload=JSON.stringify(db,null,2);
 const url=URL.createObjectURL(new Blob([payload],{type:'application/json;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='headache-backup-'+ymd(new Date())+'.json';
 document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
};

$('#backupAllJson').onclick=async()=>{
 const epoch=window.KSTSession?.epoch;
 const button=$('#backupAllJson');
 if(button.disabled)return;
 button.disabled=true;
 const oldLabel=button.textContent;
 button.textContent='Gesamtexport wird erstellt …';
 try {
  if(!await ensureFullSnapshot())throw Error('Vollständiger Tagebuchbestand konnte nicht geladen werden.');
  if(!sessionCurrent(epoch))return;
  const snapshot=JSON.parse(JSON.stringify(db));
  const bundle=await window.KSTCompleteBackup.collect(snapshot,()=>window.KSTEmotion.allForBackup());
  if(!sessionCurrent(epoch))return;
  window.KSTCompleteBackup.download(bundle);
  toast('Gebündelter Export erstellt. Die einzelnen Wiederherstellungswege bleiben erhalten.');
 } catch(error) {
  toast('Gesamtexport abgebrochen: '+(error?.message||'Unbekannter Fehler')+' Keine unvollständige Datei erstellt.');
 } finally {
  button.disabled=false;button.textContent=oldLabel;
 }
};

/* DMKG-Einzelhistorie v2: keine bestehenden Tageswerte oder Attacken überschreiben. */
async function importDmkgV2(j){
 if(!Array.isArray(j.attacks)||!j.days||typeof j.days!=='object'||Array.isArray(j.days)||!Array.isArray(j.notes)){
  alert('Die Importdatei hat ein unvollständiges Format.');return;
 }
 if(saves.dirty||saves.hasTimer){alert('Bitte erst die aktuellen Änderungen speichern lassen, bevor du importierst.');return;}
 const dates=Object.entries(j.days).filter(([d,e])=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&e&&Array.isArray(e.imp));
 const attacks=j.attacks.filter(a=>a&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(a.start)&&Number.isFinite(+a.pain)&&Number.isFinite(+a.hours));
 const notes=j.notes.filter(n=>n&&/^\d{4}-\d{2}-\d{2}$/.test(n.date)&&typeof n.text==='string'&&n.text.trim());
 if(!confirm('DMKG-Historie importieren?\n'+attacks.length+' Attacken, '+dates.length+' Tage, '+notes.length+' Notizen.\n\nBestehende Werte bleiben erhalten. Die Uhrzeit der alten Attacken ist NICHT bekannt; 00:00 ist nur ein technischer Platzhalter.\n\nVorher bitte über „JSON-Sicherung“ ein Backup erstellen.'))return;
 const next=JSON.parse(JSON.stringify(db)),oldIds=new Set(next.attacks.map(a=>String(a.id)));
 let addedA=0,addedD=0,updatedD=0,addedN=0;
 for(const [date,val] of dates){
  const exists=Object.prototype.hasOwnProperty.call(next.days,date);
  const e=exists?next.days[date]:{...dflt(),fat:0};
  const prev=new Set(Array.isArray(e.imp)?e.imp:[]);
  (val.imp||[]).filter(x=>typeof x==='string').forEach(x=>prev.add(x));
  e.imp=[...prev];next.days[date]=e;
  if(exists)updatedD++;else addedD++;
 }
 for(const [index,a] of attacks.entries()){
  const id='dmkg-'+a.start.slice(0,10)+'-'+String(index).padStart(3,'0');
  if(oldIds.has(id))continue;
  const char=Array.isArray(a.char)?a.char:[];
  const extra=['DMKG-Import: Startuhrzeit unbekannt (00:00 nur Platzhalter)',...char.map(x=>'Schmerzcharakter: '+x)];
  const note=[a.onsetNote||'',...extra].filter(Boolean).join('; ');
  next.attacks.push({id,start:a.start,hours:+a.hours,pain:+a.pain,
   orte:Array.isArray(a.orte)?a.orte:[],sym:Array.isArray(a.sym)?a.sym:[],
   meds:Array.isArray(a.meds)?a.meds:[],onset:Array.isArray(a.onset)?a.onset:[],onsetNote:note});
  oldIds.add(id);addedA++;
 }
 for(const n of notes){
  const e=next.days[n.date]||(next.days[n.date]={...dflt(),fat:0});
  const line=(n.kind==='vorb'?'Vorbeugende Medikation: ':'')+n.text.trim().slice(0,500);
  if(!(e.note||'').split('\n').includes(line)){
   e.note=(e.note?e.note+'\n':'')+line;addedN++;
  }
 }
 // Speichere die Kopie zuerst; bei Fehler bleibt die bisherige Ansicht unverändert.
 $('#sv').textContent='DMKG-Import wird gespeichert …';
 const response=await api('save',next);
 if(!response.ok){
  $('#sv').textContent='Import NICHT gespeichert (HTTP '+response.status+')';
  alert('Import konnte nicht gespeichert werden (HTTP '+response.status+'). Bestehende Daten wurden in dieser Ansicht nicht ersetzt.');return;
 }
 next._revision=response.j.revision??next._revision;
 db=next;normalize();fillDay(dayDraft.date);renderAttackCalendar();alist(); if(syncEnabled) syncAll(false);
 $('#sv').textContent='DMKG-Import gespeichert: '+addedA+' Attacken, '+addedD+' neue Tage, '+updatedD+' bestehende Tage abgeglichen, '+addedN+' Notizen';
 alert('DMKG-Import erfolgreich gespeichert.\n'+addedA+' neue Attacken, '+addedD+' neue Tagesdatensätze, '+addedN+' Notizen.\nDie alten Startuhrzeiten sind nicht bekannt.');
}

/* Import (z. B. aus dem DMKG-Kopfschmerzregister) */
async function importOwnBackup(source, options={}){
 if(saves.dirty||saves.hasTimer||saves.hasRequest){alert('Bitte zuerst laufende Änderungen speichern lassen.');return false}
 if(!await ensureFullSnapshot()){alert('Vollständiger Tagebuchbestand konnte nicht geladen werden. Import abgebrochen.');return false;}
 let plan;
 try{plan=window.KstBackupImport.plan(source,db)}
 catch(e){alert('JSON-Sicherung ist unvollständig oder enthält ungültige Einträge. Es wurde nichts verändert. ('+e.message+')');return false}
 const c=plan.counts,total=c.days+c.attacks+c.garminDays+c.legacyMonths;
 const summary='Neue Tage: '+c.days+'\nNeue Attacken: '+c.attacks+'\nNeue Garmin-Tage: '+c.garminDays+
  '\nNeue Importmonate: '+c.legacyMonths+'\nBereits vorhanden (unverändert): '+c.existing+
  (plan.historicalBundle ? '\nHistorische Ergänzung vor 2025: '+plan.historicalBundle.earlier+'\nNachtrag für freie Tage in 2025: '+plan.historicalBundle.supplement+'\nVom Stichtag ausgeschlossene Attacken: '+plan.outsideHistory :
   plan.historicalFrom ? '\nNur freie Tage ab '+plan.historicalFrom+' bis vor '+plan.historicalCutoff+'. Außerhalb des Zeitraums ausgelassen: '+plan.outsideHistory :
   plan.historicalCutoff ? '\nNur Attacken vor dem '+plan.historicalCutoff+'. Am Stichtag oder danach ausgelassen: '+plan.outsideHistory : '');
 if(!total){if(!options.quiet)alert('Die Sicherung enthält keine fehlenden Einträge.\n\n'+summary);return true}
 const mode=plan.emptyTarget?'Wiederherstellung in ein leeres Tagebuch':'Zusammenführen ohne Überschreiben';
 if(!options.confirmed && !confirm('JSON-Sicherung – Vorschau\n\n'+summary+'\n\nModus: '+mode+
  '\n\nVorhandene Datensätze werden niemals ersetzt oder gelöscht.\nBitte vorher eine aktuelle JSON-Sicherung erstellen.\n\nImport bestätigen?'))return false;
 $('#sv').textContent='JSON-Sicherung wird importiert …';
 const result=await api('save',plan.emptyTarget?{...plan.next,_restoreHistorical:true}:{...plan.next,_restoreMissingHistorical:true});
 if(!result.ok){
  $('#sv').textContent='Import fehlgeschlagen (HTTP '+result.status+')';
  alert('Import nicht gespeichert (HTTP '+result.status+'). '+(result.j?.message||result.j?.error||'Unbekannter Serverfehler.')+(result.j?.error==='revision_conflict'?' Bitte neu laden und den Import erneut prüfen.':''));
  return false;
 }
 plan.next._revision=result.j.revision??plan.next._revision;
 db=plan.next;normalize();fillDay(dayDraft.date);renderAttackCalendar();alist();stats();
 $('#sv').textContent='JSON-Import gespeichert: '+total+' neue Datensätze';
 if(syncEnabled)syncAll(false);
 if(!options.quiet)alert('JSON-Import erfolgreich.\n\n'+summary);
 return true;
}
/* Assisted multi-section restore. Each section retains its existing conflict-safe API.
 * This is NOT a cross-table atomic transaction: completed sections remain on failure.
 */
$('#restoreAllJson').onclick=()=>$('#restoreAllFile').click();
$('#restoreAllFile').onchange=async event=>{
 const file=event.target.files?.[0];event.target.value='';
 if(!file)return;
 const button=$('#restoreAllJson'),status=$('#restoreAllStatus');
 if(button.disabled)return;
 if(file.size>16000000){status.textContent='Gesamtsicherung zu groß (maximal 16 MB).';return;}
 button.disabled=true;
 let completed=[];
 try {
  const parsed=JSON.parse(await file.text());
  const bundle=window.KSTCompleteBackup.restoreSections(parsed);
  const c=bundle.counts;
  const note='Tage: '+c.days+', Attacken: '+c.attacks+', Garmin-Tage: '+c.garminDays+
   ', Emotionseinträge: '+c.emotions+'.';
  status.textContent='Gesamtsicherung geprüft. '+note;
  if(!confirm('Gebündelte Wiederherstellung – Vorschau\n\n'+note+
   '\n\nBestehende Einträge werden nicht überschrieben. Die einzelnen Bereiche werden nacheinander gespeichert;'+
   ' bei einem Fehler bleiben zuvor übernommene Bereiche bestehen.\n\nImport jetzt beginnen?'))return;
  if(!await importOwnBackup(bundle.diary,{quiet:true,confirmed:true})){
   status.textContent='Import beendet: Tagebuch nicht übernommen oder abgebrochen. Keine weiteren Bereiche importiert.';
   return;
  }
  completed.push('Tagebuch/Garmin');
  const owner=document.getElementById('app-content')?.dataset.pageOwner;
  if(!owner)throw new Error('Benutzersitzung konnte nicht geprüft werden.');
  const response=await api('emotions/restore',{owner,backup:bundle.emotions});
  if(!response.ok)throw new Error(response.j?.error||'Emotionen-Import fehlgeschlagen (HTTP '+response.status+').');
  // Do not report success for a malformed OCS/Legacy restore response.
  // A write may already have committed; never retry automatically.
  const counts=response.j;
  if(!Number.isSafeInteger(counts?.imported)||counts.imported<0
   ||!Number.isSafeInteger(counts?.skipped)||counts.skipped<0
   ||counts.imported+counts.skipped!==bundle.emotions.entries.length)
   throw new Error('Emotions-Importantwort unvollständig oder widersprüchlich. Bestand vor einem erneuten Import prüfen.');
  completed.push('Emotionen ('+counts.imported+' neu, '+counts.skipped+' vorhanden)');
  status.textContent='Gebündelter Import abgeschlossen. '+completed.join(' · ')+'.';
 } catch(error) {
  status.textContent='Import gestoppt: '+(error?.message||'Unbekannter Fehler')+
   '. Bereits abgeschlossene Bereiche: '+(completed.length?completed.join(' · '):'keine')+
   '. Diese bleiben gespeichert. Wiederholung überspringt identische Einträge.';
 } finally {button.disabled=false;}
};
$('#impBtn').onclick=()=>$('#impFile').click();
$('#impFile').onchange=async e=>{
 const f=e.target.files[0];e.target.value='';if(!f)return;
 // Reject oversized/untrusted files before allocating a complete JSON string.
 // The backend's full-snapshot endpoint also limits requests to 5 MB.
 if(f.size>5000000){toast('Importdatei zu groß (maximal 5 MB)');return}
 let j;try{j=JSON.parse(await f.text())}catch(x){toast('Datei nicht lesbar');return}
 if(j&&j.format==='headache-import-v2'){await importDmkgV2(j);return}
 if(window.KstBackupImport.isHistoricalBundle(j)||(j&&j.days&&!Array.isArray(j.days)&&Array.isArray(j.attacks))){
  await importOwnBackup(j);return;
 }
 if(!j||j.format!=='headache-import-v1'||!Array.isArray(j.months)||!Array.isArray(j.notes)){toast('Unbekanntes Importformat');return}
 const months=j.months.filter(m=>/^\d{4}-\d{2}$/.test(m.month)&&Array.isArray(m.imp)),notes=j.notes.filter(n=>/^\d{4}-\d{2}-\d{2}$/.test(n.date)&&typeof n.text==='string'&&n.text.trim());
 if(!confirm('Import: '+months.length+' Monatswerte und '+notes.length+' Kommentare übernehmen?\nBestehende Einträge bleiben erhalten, gleiche Monatswerte werden ersetzt.'))return;
 let nn=0;
 notes.forEach(n=>{const e=db.days[n.date]=db.days[n.date]||Object.assign(dflt(),{fat:0});const line=(n.kind==='vorb'?'Vorbeugende Medikation: ':'')+n.text.trim().slice(0,500);
  if(!(e.note||'').includes(line)){e.note=(e.note?e.note+'\n':'')+line;nn++}});
 db.legacy=(db.legacy||[]).filter(l=>!months.some(m=>m.month===l.month)).concat(months.map(m=>({month:m.month,ks:+m.ks||0,sm:+m.sm||0,pain:+m.pain||0,hrs:+m.hrs||0,rec:+m.rec||0,imp:[0,1,2,3,4].map(i=>+m.imp[i]||0)}))).sort((a,b)=>a.month<b.month?-1:1);
 persist();fillDay(dayDraft.date);stats();toast('Import: '+months.length+' Monatswerte, '+nn+' neue Kommentare ✓');
};

/* Tabs */
function applyEmotionTab(enabled){
 const button=$('#emotionTab');
 button.hidden=!enabled;
 $('#kst-quick-emotion').hidden=!enabled;
 if(!enabled&&document.querySelector('.tabs button.on')?.dataset.t==='m')tab('h');
}
let preferencesLoaded=false;
async function loadPreferences(){
 const r=await api('preferences');
 if(r.j?.error==='session_unverified')return;
 preferencesLoaded=r.ok;
 const enabled=r.ok&&r.j?.emotionTab===true;
 $('#emotionTabEnabled').checked=enabled;
 applyEmotionTab(enabled);
}
for(const [id,key,apply]of [['emotionTabEnabled','emotionTab',applyEmotionTab]]){
 $('#'+id).addEventListener('change',async event=>{
  const control=event.target,enabled=control.checked;control.disabled=true;
  try{
   const r=await api('preferences',{[key]:enabled});
   if(!r.ok){control.checked=!enabled;toast('Einstellung konnte nicht gespeichert werden');return;}
   apply(enabled);
  }catch(_){control.checked=!enabled;toast('Einstellung konnte nicht gespeichert werden');}
  finally{control.disabled=false;}
 });
}
async function tab(t){
 if(attackSaving)return;
 if(t==='m'&&$('#emotionTab').hidden)return;
 // Pages with history, imports or exports hydrate the complete snapshot first.
 if(['s','e'].includes(t)&&!fullSnapshotLoaded){
  $('#sv').textContent=window.t('headache','Historische Daten werden geladen …');
  if(!await ensureFullSnapshot())return;
 }
 document.querySelectorAll('.tabs button').forEach(b=>{
  const active=b.dataset.t===t;
  b.classList.toggle('on',active);
  b.setAttribute('aria-selected',String(active));
  b.tabIndex=active?0:-1;
 });
 ['h','a','m','s','e'].forEach(x=>{
  const panel=$('#t-'+x);
  const active=x===t;
  panel.hidden=!active;
  panel.setAttribute('aria-hidden', String(!active));
});
 if(t==='a'){
  if(!attackFormInitialized)resetA(false);attackCalendarDate=ymd(new Date());attackCalendarMonth=attackCalendarDate.slice(0,7);
  renderAttackCalendar();
  if(fullSnapshotLoaded){page=0;alist()}
  else if(!await loadAttackPage(0,{silent:true})){
   // Old route caches and transient endpoint errors must not leave users with
   // a silently incomplete list.
   if(await ensureFullSnapshot()){page=0;alist()}
  }
 }
 if(t==='a')await loadOngoing();
 if(t!=='a')hideAttackNotice();
 if(t==='s'){
  $('#stats').textContent='Auswertung wird erstellt …';
  requestAnimationFrame(()=>{
   if(!$('#t-s').hidden)try{stats()}catch(error){console.error('Headache: Auswertung fehlgeschlagen',error);$('#stats').textContent='Auswertung konnte nicht erstellt werden. Bitte erneut aufrufen.';}
  });
 }
 if(t==='m')window.KSTEmotion?.activate();
 if(t==='e'){void loadGarminStatus();void loadCalendarSync();}
 // Nextcloud scrolls #app-content instead of the window on desktop layouts.
 // Also run after async attack-page hydration so the tab header is visible.
 const contentPane=document.getElementById('app-content');
 if(contentPane)contentPane.scrollTop=0;
 window.scrollTo(0,0);
 // A late layout update must not restore the previous tab's scroll position.
 requestAnimationFrame(()=>{if(contentPane)contentPane.scrollTop=0;});
}
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>tab(b.dataset.t));
// Arrow keys move focus between visible tabs; Enter/Space activates the selected area.
document.querySelector('.tabs').addEventListener('keydown',event=>{
 const keys=['ArrowLeft','ArrowRight','Home','End'];
 if(!keys.includes(event.key)||!event.target.matches('[role="tab"]'))return;
 const available=Array.from(document.querySelectorAll('.tabs [role="tab"]')).filter(b=>!b.hidden&&!b.disabled);
 const index=available.indexOf(event.target);
 if(index<0||!available.length)return;
 const next=event.key==='Home'?0:event.key==='End'?available.length-1:
  (index+(event.key==='ArrowRight'?1:-1)+available.length)%available.length;
 event.preventDefault();
 available[next].focus();
});
async function quickAttack(){
 if(attackSaving)return;
 // Do not replace an already open attack draft.
 if($('#t-a').hidden)await tab('a');
 if($('#t-a').hidden||attackSaving)return;
 if($('#aform').hidden)openNewAttack();
 else focusAttackForm($('#attackLockNotice').hidden===false);
}
for(const jump of document.querySelectorAll('[data-kst-form-jump]')){
 const heading=document.getElementById(jump.dataset.kstFormJump);
 const end=document.getElementById(jump.dataset.kstFormEnd);
 let atStart=true;
 jump.onclick=()=>{
  if(atStart)end.scrollIntoView({block:'end'});
  else heading.scrollIntoView({block:'start'});
 };
 new IntersectionObserver(([entry])=>{
  atStart=entry.isIntersecting;
  jump.textContent=atStart?'↓':'↑';
  jump.setAttribute('aria-label',window.t('headache',
   atStart?'Im Formular nach unten scrollen':'Zum Formularanfang scrollen'));
 },{rootMargin:'-80px 0px 0px 0px'}).observe(heading);
}
$('#kst-retry-save').onclick=async()=>{
 if(window.KSTSession&&!window.KSTSession.ready)return;
 if(saves.dirty)await sendSave();
};
$('#kst-quick-attack').onclick=quickAttack;
$('#kst-quick-day').onclick=async()=>{
 if(attackSaving)return;
 await tab('h');
 if($('#t-h').hidden)return;
 const today=berlinToday();
 if(dayDraft.date!==today||pendingDaySelection)fillDay(today);
 $('#d').focus({preventScroll:true});
};
$('#kst-quick-emotion').onclick=async()=>{
 if(attackSaving||$('#emotionTab').hidden)return;
 await tab('m');
 if($('#t-m').hidden)return;
 // Keep an existing draft open when the shortcut is used again.
 const create=$('#em-new');
 if(create&&!create.hidden)create.click();
 else {
  const heading=$('#em-entry-title');
  heading.focus({preventScroll:true});
  heading.scrollIntoView({block:'start'});
 }
};
for(const button of document.querySelectorAll('[data-kst-export-url]')){
 button.onclick=async()=>{
  if(!await downloadBoundExport(button.dataset.kstExportUrl,button.dataset.filename))
   toast(window.t('headache','Export konnte nicht geladen werden'));
 };
}
const printButton=document.getElementById('printDay');
if(printButton){
 const today=ymd(new Date());
 $('#pdf-from').value=addD(today,-89);$('#pdf-to').value=today;
 printButton.addEventListener('click',()=>{
  const epoch=window.KSTSession?.epoch;
  if(!sessionCurrent(epoch))return;
  const from=$('#pdf-from').value,to=$('#pdf-to').value,current=ymd(new Date());
  if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to||to>current){
   toast('Bitte einen gültigen PDF-Zeitraum bis heute auswählen');return;
  }
  if(new Date(to+'T12:00:00')-new Date(from+'T12:00:00')>1099*86400000){
   toast('PDF-Auswertung: maximal 1.100 Tage auswählen');return;
  }
  const previousFilter={...F},previousFrom=$('#f-from').value,previousTo=$('#f-to').value;
  F={...F0,range:'custom'};$('#f-from').value=from;$('#f-to').value=to;
  // Keep Settings visible on screen. The statistics panel is exposed only in print CSS.
  const root=$('#app-content');
  const restore=()=>{
   root.classList.remove('kst-print-stats');
   F=previousFilter;$('#f-from').value=previousFrom;$('#f-to').value=previousTo;
   stats();
  };
  try{
   root.classList.add('kst-print-stats');stats();preparePrintMatrix();
   window.addEventListener('afterprint',restore,{once:true});
   // Allow the newly generated charts to finish layout before print capture.
   requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(sessionCurrent(epoch))window.print();
    else window.dispatchEvent(new Event('afterprint'));
   }));
  }catch(error){
   root.classList.remove('kst-print-stats');
   F=previousFilter;$('#f-from').value=previousFrom;$('#f-to').value=previousTo;
   console.error('Headache: PDF-Auswertung fehlgeschlagen',error);
   toast('PDF-Auswertung konnte nicht erstellt werden. Bitte erneut versuchen.');
  }
 });
}


// Direct Nextcloud CalDAV sync (opt-in). Batches avoid PHP timeout for full DMKG history.
let syncEnabled=false,syncBusy=false,syncAgain=false;
let syncStatusRequest=null;
function loadCalendarSync(){
 const epoch=window.KSTSession?.epoch;
 if(!sessionCurrent(epoch))return;
 if(syncStatusRequest&&syncStatusRequest.epoch===epoch)return syncStatusRequest.promise;
 const promise=refreshCalendarSync(epoch).finally(()=>{
  if(syncStatusRequest?.promise===promise)syncStatusRequest=null;
 });
 syncStatusRequest={epoch,promise};
 return promise;
}
async function refreshCalendarSync(epoch){
 const r=await api('calendar-sync/status');
 if(!sessionCurrent(epoch))return;
 if(!r.ok){
  $('#syncStatus').textContent=r.status
   ?'Kalender konnten nicht geladen werden (HTTP '+r.status+'). Einstellungen erneut öffnen, um den Abruf zu wiederholen.'
   :'Kalender konnten nicht geladen werden. Einstellungen erneut öffnen, um den Abruf zu wiederholen.';
  return;
 }
 const s=r.j||{};syncEnabled=!!s.enabled;
 const sel=$('#syncCalendar');sel.innerHTML='';
 const opt=document.createElement('option');opt.value='';opt.textContent='Bitte Kalender auswählen';sel.appendChild(opt);
 (s.calendars||[]).forEach(c=>{const o=document.createElement('option');o.value=c.uri;o.textContent=c.name+' ('+c.uri+')';sel.appendChild(o)});
 sel.value=s.calendar||'';sel.disabled=syncEnabled;
 $('#syncEnable').hidden=syncEnabled;$('#syncEnable').disabled=!(s.calendars||[]).length;
 $('#syncNow').hidden=!syncEnabled;$('#syncDisable').hidden=!syncEnabled;
 $('#syncStatus').textContent=syncEnabled?'Verbunden · '+(s.managedCount||0)+' Termine verwaltet.':'Noch nicht verbunden.';
}
async function syncAll(manual){
 if(!syncEnabled)return;
 if(syncBusy){syncAgain=true;return}
 syncBusy=true;
 const epoch=window.KSTSession?.epoch;
 try{
  let offset=0,created=0,updated=0,removed=0,total=0,generation=null;
  // A complete sync must finish before a fresh sync is started.
  for(let page=0;page<200;page++){
   const r=await api('calendar-sync/run',{offset,generation});
   if(!sessionCurrent(epoch))return;
   if(!r.ok||!r.j?.ok){throw new Error(r.j?.error||'HTTP '+r.status)}
   const j=r.j;created+=j.created||0;updated+=j.updated||0;removed+=j.deleted||0;
   total=j.total||0;offset=j.offset||0;generation=j.generation||generation;
   $('#syncStatus').textContent='Kalendersynchronisierung: '+offset+' / '+total+' verarbeitet …';
   if(j.done)break;
   if(page===199)throw new Error('Zu viele Datensätze');
  }
  $('#syncStatus').textContent='Kalender aktuell: '+total+' Einträge geprüft · '+created+' neu · '+updated+' geändert · '+removed+' entfernt.';
  if(manual)toast('Kalendersynchronisierung abgeschlossen ✓');
 }catch(e){$('#syncStatus').textContent='Kalenderfehler: '+e.message; if(manual)alert('Synchronisierung nicht abgeschlossen: '+e.message)}
 finally{syncBusy=false;if(syncAgain){syncAgain=false;if(sessionCurrent(epoch))syncAll(false)}}
}
$('#syncEnable').onclick=async()=>{
 const uri=$('#syncCalendar').value;
 if(!uri){alert('Bitte einen Zielkalender auswählen.');return}
 if(!confirm('Alle gespeicherten Attacken einschließlich der DMKG-Historie in den ausgewählten Nextcloud-Kalender übertragen? Tagesdaten bleiben im Tagebuch. Bereits manuell importierte ICS-Termine können doppelt erscheinen.'))return;
 const r=await api('calendar-sync/config',{enabled:true,calendar:uri});
 if(!r.ok){alert(r.j?.error||'Kalenderverbindung fehlgeschlagen');return}
 await loadCalendarSync();await syncAll(true);
};
$('#syncNow').onclick=()=>syncAll(true);
$('#syncDisable').onclick=async()=>{
 if(!confirm('Synchronisierung deaktivieren? Vorhandene Termine bleiben im Kalender erhalten.'))return;
 const r=await api('calendar-sync/config',{enabled:false});
 if(!r.ok){alert(r.j?.error||'Deaktivierung fehlgeschlagen');return}
 await loadCalendarSync();
};
window.addEventListener('kst:session-ready',()=>void loadCalendarSync());
if(!window.KSTSession||window.KSTSession.ready)void loadCalendarSync();
