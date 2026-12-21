/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// Execute the actual statistics renderer with a minimal DOM and synthetic records.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const main = fs.readFileSync(__dirname+'/../js/main.js','utf8');
const nodes = new Map();
const $ = id => { if (!nodes.has(id)) nodes.set(id,{value:'',innerHTML:'',hidden:false,addEventListener(){},focus(){},scrollIntoView(){}}); return nodes.get(id); };
const sandbox = {window:{},console,$,document:{querySelector:$},MEDS:[],db:{days:{},attacks:[],legacy:[],garminHistory:{}},
 G:{emo:['Ruhig','Erholt','Gestresst','Froh','Ängstlich','Traurig','Gereizt','Überfordert','Angespannt','Aufgeregt'],tag:['Viel Bildschirm'],imp:[],sym:[],orte:[],onset:[]},
 WELLBEING:['Top','Gut','Normal','Müde','Erschöpft']};
vm.createContext(sandbox);
vm.runInContext(main.match(/^const CHARACTERS=.*;$/m)[0],sandbox);
for(const name of ['countsAsAttack','zeroPain']) vm.runInContext(main.match(new RegExp('^const '+name+'=.*;$','m'))[0],sandbox);
vm.runInContext(fs.readFileSync(__dirname+'/../js/pain-progression.js','utf8'),sandbox);
vm.runInContext(fs.readFileSync(__dirname+'/../js/pain-period-analysis.js','utf8'),sandbox);
vm.runInContext(fs.readFileSync(__dirname+'/../js/pain-period-view.js','utf8'),sandbox);
vm.runInContext(fs.readFileSync(__dirname+'/../js/helpers.js','utf8'),sandbox);
vm.runInContext(fs.readFileSync(__dirname+'/../js/clinical-details.js','utf8'),sandbox);
vm.runInContext(fs.readFileSync(__dirname+'/../js/medication-analysis.js','utf8'),sandbox);
vm.runInContext(fs.readFileSync(__dirname+'/../js/daily-medication.js','utf8'),sandbox);
vm.runInContext(fs.readFileSync(__dirname+'/../js/garmin-analysis.js','utf8'),sandbox);
vm.runInContext(fs.readFileSync(__dirname+'/../js/attack-detail-renderers.js','utf8'),sandbox);
vm.runInContext(fs.readFileSync(__dirname+'/../js/chart-renderers.js','utf8'),sandbox);
// Match production imports exactly; injecting every helper hid a missing binding.
vm.runInContext(main.match(/^const \{esc,p2,ymd,fd,fdt,num,fmt,av,[^\n]+\}=window\.KSTUtils;$/m)[0],sandbox);
vm.runInContext(main.slice(main.indexOf('function enteredPartStress('),main.indexOf('function updatePartMean(')),sandbox);
for(let i=0;i<12;i++) {
 const d=new Date();d.setDate(d.getDate()-i);const key=d.toISOString().slice(0,10);
 sandbox.db.days[key]={mood:3,wellbeing:'Normal',emo:[sandbox.G.emo[i%10]],tag:[],imp:[],parts:{},stress:i%2?0:4,stressSetDaily:i%2===0,sleep:7,fat:3};
 sandbox.db.garminHistory[key]={restingHr:60+i,stress:i%3?30:null,lightSleepSeconds:14400,deepSleepSeconds:3600,remSleepSeconds:7200,awakeSleepSeconds:0,restStressDuration:36000,lowStressDuration:7200,mediumStressDuration:3600,highStressDuration:7200};
 if(i%2===0)sandbox.db.attacks.push({id:String(i),start:key+'T12:00',pain:5,hours:1,meds:i===0?[{n:'Testmedikation',c:1,e:'g'}]:[],sym:[],orte:[],onset:[]});
}
vm.runInContext(main.slice(main.indexOf("const MON=['Jan'"),main.indexOf('// The potentially large clinical matrix')),sandbox);
vm.runInContext('stats()',sandbox);

assert.ok(!$('#stats').innerHTML.includes('Erschöpfung (0–10)'),'retired fatigue scale is absent');
assert.ok(!$('#stats').innerHTML.includes('Subjektiver Stress und Erschöpfung'),'retired fatigue series is absent');
assert.ok($('#stats').innerHTML.includes('Stimmung (1–5)'),'replacement five-point mood scale remains');
assert.ok($('#stats').innerHTML.includes('Ø Ausgangsstärke'),'summary labels the initial pain correctly');
assert.ok($('#stats').innerHTML.includes('Ausgangsstärke Ø'),'period table labels initial pain correctly');
assert.ok($('#stats').innerHTML.includes('Zeitgewichtete Schätzung zwischen tatsächlichen Messpunkten'),'new combined chart explains time-weighting');
assert.ok($('#stats').innerHTML.includes('id="pdfStrength"'),'PDF print selector remains stable');
assert.ok(!$('#stats').innerHTML.includes('<h2>Kopfschmerzstärke (Ø Ausgangsstärke, 0–10)</h2>'));
assert.ok($('#stats').innerHTML.includes('id="medicationOverusePrevention"'));

assert.ok($('#stats').innerHTML.includes('Schmerzstärke im Zeitverlauf'),'new period chart is rendered');
assert.ok($('#stats').innerHTML.includes('data-pain-group="week"'),'period grouping controls are present');
// The ordinary duration chart and the new pain chart must display the same start.
vm.runInContext("F={...F0,range:'custom',unit:'w'};$('#f-from').value='2026-11-04';$('#f-to').value='2026-11-19';stats()",sandbox);
assert.equal(vm.runInContext("calc().B[0].k",sandbox),'2026-11-02','calendar-week aggregation remains Monday aligned');
assert.equal(vm.runInContext("calc().from",sandbox),'2026-11-04');
assert.ok($('#stats').innerHTML.includes('04.11.'),'shared first date displayed in analysis charts');
assert.ok($('#stats').innerHTML.includes('data-period-from="2026-11-04"'),'pain chart uses the same period start');
vm.runInContext("F={...F0};stats()",sandbox);
assert.ok($('#stats').innerHTML.includes('zeitlich auswertbar'),'coverage is visible');
const html=$('#stats').innerHTML;
const ordered=['Kopfschmerztage und Medikamententage pro','Kopfschmerzdauer (Ø Stunden pro Attacke)','Schmerzstärke im Zeitverlauf','Verwendete Schmerzmittel','Wirkung der Medikamente','Details zur Attacke','Garmin Parameter','Übersicht pro ','Zusammenhänge mit Attackentagen'];
for(let i=1;i<ordered.length;i++)assert.ok(html.indexOf(ordered[i-1])<html.indexOf(ordered[i]),ordered[i]+' in requested order');
assert.ok(!html.includes('Kalenderansicht (letzte 26 Wochen)'));
assert.ok(!html.includes('Diffus (Stärke 0) pro '));
assert.ok(html.includes('Diffus (Stärke 0 ohne Medikation)'));
assert.ok(html.includes('Schlafdauer und Schlafphasen im Verlauf'));
assert.ok(html.includes('<h2>Schlafkonsistenz</h2>'));
// The RUNALYZE filter suppresses only marked imports, including their timed medication.
const historicalDate=Object.keys(sandbox.db.days)[0];
const historicalAttack={id:'ra-1234567890abcdef1',start:historicalDate+'T02:00',hours:2,pain:null,sym:[],
 onsetNote:'Historische Daten · RUNALYZE vor 2025 | Originalnotiz',meds:[{n:'Archivmittel',c:1,intakes:[{at:historicalDate+'T09:00',e:''}]}]};
sandbox.db.attacks.push(historicalAttack);
sandbox.db.attacks.push({...historicalAttack,id:'native-history-note'});
assert.equal(vm.runInContext('calc().attacks.length',sandbox),8);
vm.runInContext('F.hideRunalyzeHistory=true;stats()',sandbox);
assert.equal(vm.runInContext('calc().attacks.length',sandbox),7);
assert.equal(vm.runInContext("calc().R.flatMap(r=>r.as).some(a=>a.id==='ra-1234567890abcdef1')",sandbox),false);
assert.equal(sandbox.db.attacks.length,8,'filter does not change stored data');
assert.match($('#stats').innerHTML,/RUNALYZE-Historie ausgeblendet/);
sandbox.db.attacks.splice(-2);
vm.runInContext('F={...F0};stats()',sandbox);
assert.equal(vm.runInContext("countsAsAttack({pain:0,meds:[{n:'Imigran',c:1}]})",sandbox),true);
assert.equal(vm.runInContext("zeroPain({pain:0,meds:[{n:'Imigran',c:1}]})",sandbox),false);
assert.equal(vm.runInContext("zeroPain({pain:0,meds:[]})",sandbox),true);
sandbox.db.attacks.push({...historicalAttack,pain:0,meds:[{n:'Archiv-Effekt',c:1,e:'g'}]});
vm.runInContext('stats()',sandbox);
assert.match($('#stats').innerHTML.split('id="pdfMedications"')[1].split('id="pdfEffects"')[0],/Archiv-Effekt/);
const effectsCard=$('#stats').innerHTML.split('id="pdfEffects"')[1].split('</div>')[0];
assert.doesNotMatch(effectsCard,/Archiv-Effekt/);
sandbox.db.attacks.pop();
const mixedDate=Object.keys(sandbox.db.days).at(-1);
const baseHistory=vm.runInContext('calc().B.map(b=>[b.h,b.hrs.length,b.pain.length,b.m,b.zeroDays])',sandbox);
sandbox.db.days[mixedDate].note='Belegter Tagebucheintrag';
const runalyzeHistoryDate=new Date();
runalyzeHistoryDate.setDate(runalyzeHistoryDate.getDate()-20);
const runalyzeDay=runalyzeHistoryDate.toISOString().slice(0,10);
sandbox.db.attacks.push({...historicalAttack,start:runalyzeDay+'T02:00',pain:8,hours:20,
 onsetNote:'RUNALYZE. Historischer Altimport',meds:[{n:'Archiv-Effekt',c:1,e:'g',intakes:[{at:runalyzeDay+'T09:00',e:'g'}]}],
 sym:['Archivmerkmal']});
sandbox.db.attacks.push({id:'explicit-zero-mixed',start:runalyzeDay+'T20:00',pain:0,hours:1,meds:[],sym:[]});
sandbox.G.sym.push('Archivmerkmal');
const onlyArchived = vm.runInContext('calc().B.map(b=>[b.h,b.hrs.length,b.pain.length,b.m,b.zeroDays])',sandbox);
for (const column of [1,2,3,4]) assert.equal(onlyArchived.reduce((n,b)=>n+b[column],0),baseHistory.reduce((n,b)=>n+b[column],0));
assert.equal(onlyArchived.reduce((n,b)=>n+b[0],0),baseHistory.reduce((n,b)=>n+b[0],0)+1);
vm.runInContext('stats()',sandbox);
assert.match($('#stats').innerHTML.split('id="pdfMedications"')[1].split('id="pdfEffects"')[0],/Archiv-Effekt/);
assert.ok(!$('#stats').innerHTML.includes('Archivmerkmal</span>'));
assert.equal(vm.runInContext("zeroPain({pain:0,painProgress:[{pain:4}]})",sandbox),false);
sandbox.G.sym.pop();
sandbox.db.attacks.splice(-2);
delete sandbox.db.days[mixedDate].note;
vm.runInContext('stats()',sandbox);
const previousSleepHistory=sandbox.db.garminHistory;
const previousAttacks=sandbox.db.attacks;
const sleepTimingHtml=vm.runInContext(`
 db.garminHistory={
 '2026-10-24':{sleepStartAt:Date.parse('2026-10-23T21:55:00Z')/1000,sleepEndAt:Date.parse('2026-10-24T05:00:00Z')/1000},
 '2026-10-26':{sleepStartAt:Date.parse('2026-10-25T23:05:00Z')/1000,sleepEndAt:Date.parse('2026-10-26T06:00:00Z')/1000}
 };
 db.attacks=[{id:'sleep-range',start:'2026-10-24T23:00',hours:2,pain:4,meds:[],sym:[],orte:[],onset:[]}];
 F={...F0,range:'custom'};$('#f-from').value='2026-09-24';$('#f-to').value='2026-10-26';
 stats();
 $('#stats').innerHTML.split('<h2>Schlafkonsistenz</h2>')[1].split('</details>')[0]
`,sandbox);
assert.match(sleepTimingHtml,/2026-09-24 bis 2026-10-26 · 2 von 33 Nächten/);
assert.match(sleepTimingHtml,/<th scope="row">2026-09-24<\/th>/);
assert.match(sleepTimingHtml,/<th scope="row">2026-10-24<\/th><td>23:55<\/td><td>07:00<\/td><td>Ja<\/td>/);
assert.match(sleepTimingHtml,/<th scope="row">2026-10-25<\/th><td>–<\/td><td>–<\/td><td>Ja<\/td>/);
assert.match(sleepTimingHtml,/<th scope="row">2026-10-26<\/th><td>00:05<\/td><td>07:00<\/td><td>–<\/td>/);
assert.equal((sleepTimingHtml.match(/class="kst-attack-band"/g)||[]).length,2);
const narrowerTiming=vm.runInContext(`
 $('#f-from').value='2026-10-25';$('#f-to').value='2026-10-25';stats();
 $('#stats').innerHTML.split('<h2>Schlafkonsistenz</h2>')[1].split('</details>')[0]
`,sandbox);
assert.match(narrowerTiming,/2026-09-28 bis 2026-10-25 · 1 von 28 Nächten/);
assert.match(narrowerTiming,/<th scope="row">2026-10-24<\/th><td>23:55<\/td><td>07:00<\/td><td>Ja<\/td>/);
assert.match(narrowerTiming,/<th scope="row">2026-10-25<\/th><td>–<\/td><td>–<\/td><td>Ja<\/td>/);
assert.doesNotMatch(narrowerTiming,/<th scope="row">2026-10-26<\/th>/);
assert.equal((narrowerTiming.match(/class="kst-attack-band"/g)||[]).length,2);
sandbox.db.garminHistory=previousSleepHistory;
sandbox.db.attacks=previousAttacks;
vm.runInContext("F={...F0};stats()",sandbox);
assert.ok(!/<p[^>]*id="sum"[^>]*>[^<]* · pro /.test(html));
for(const id of ['attackDetails','garminParameters','attackRelationships','attackWeekday','attackHours','attackNotes','garminAttackDetails','garminRawData','periodOverview'])assert.match(html,new RegExp('<details[^>]*id="'+id+'"[^>]*>'));
assert.equal((html.match(/id="garminLag"/g)||[]).length,1,'one shared lag control');
assert.equal(vm.runInContext('calc().u',sandbox),'w');
assert.ok($('#stats').innerHTML.includes('Fünf Stufen des Tagesbefindens'));
assert.ok($('#stats').innerHTML.includes('Ø Garmin-Stress (0–100)'));
assert.ok($('#stats').innerHTML.includes('Zusammenhänge mit Attackentagen'));
assert.ok($('#stats').innerHTML.includes('Alle erfassten Tage'));
assert.ok($('#stats').innerHTML.includes('6 mit und 6 ohne dokumentierten Schmerz'));
assert.equal((html.match(/id="garminLag"/g)||[]).length,1,'one shared lag control');
assert.ok(!html.includes('Subjektiver Stress'),'no independent own-stress chart');
assert.equal(vm.runInContext('calc().u',sandbox),'w','90-day default uses weekly points');
assert.ok(vm.runInContext('calc().B.length>=13&&calc().B.length<=14',sandbox),'90-day range aggregated into weeks');
assert.ok($('#stats').innerHTML.includes('n=6 / 6 Tage'));
assert.ok($('#stats').innerHTML.includes('Datenabdeckung'));
assert.ok($('#stats').innerHTML.includes('Stressverteilung im Verlauf'));
assert.ok($('#stats').innerHTML.includes('Schlafdauer und Schlafphasen im Verlauf'));
assert.ok($('#stats').innerHTML.includes('Stressanteil: Erholung'));
$('#garminLag').value='1';$('#garminLag').onchange();
assert.ok($('#stats').innerHTML.includes('Zuordnung: Vortag'));
vm.runInContext('F.min=10;stats()',sandbox);
assert.ok($('#stats').innerHTML.includes('Mit Attacke (0 Tage)'));
assert.ok($('#stats').innerHTML.includes('Ohne dokumentierten Schmerz (6 Tage)'));
$('#stats').onclick({type:'click',target:{closest:()=>({dataset:{garminFrom:'2026-11-01',garminTo:'2026-11-07'}})},preventDefault(){}});
assert.equal($('#f-from').value,'2026-11-01');
assert.equal($('#f-to').value,'2026-11-07');
assert.equal($('#f-unit').value,'w');
assert.ok(html.indexOf('Übersicht pro ')<html.indexOf('Zusammenhänge mit Attackentagen'),'relationships follow general statistics');
assert.ok(html.trim().endsWith('</details>'),'new workspace is last in stats');
assert.ok(!html.includes('Gefühle im Vergleich'));
assert.ok(!html.includes('Tagesfaktoren im Vergleich'));
assert.ok(!html.includes('factorShowNumbers'));
assert.ok(html.includes('Emotionen und Tagesfaktoren: Attackenanteile'));
console.log('AnalysisViewTest: new relationships at end; legacy comparisons absent');



// Deterministic paired-day sample: missing is not zero; Garmin-only days do not confirm no attack.
vm.runInContext(`
db.days={};db.attacks=[];db.garminHistory={};
const today=ymd(new Date()),dates=Array.from({length:6},(_,i)=>addD(today,-i));
for(const [i,mood,stress,set] of [[0,3,0,true],[1,5,6,true],[2,1,8,true],[4,3,0,false],[5,5,10,true]]){
 db.days[dates[i]]={mood,stress,stressSetDaily:set,parts:{},emo:['Ruhig'],tag:[],imp:[],sleep:7};
}
for(const [i,stress] of [[0,0],[1,null],[2,80],[3,99],[4,40],[5,100]])db.garminHistory[dates[i]]={stress,restingHr:60,sleep:7};
db.attacks=[{id:'a',start:today+'T12:00',pain:5,hours:1,meds:[],sym:[],orte:[],onset:[]},
{id:'b',start:today+'T13:00',pain:7,hours:1,meds:[],sym:[],orte:[],onset:[]}];
F={...F0,range:'custom',unit:'w'};garminLag=0;$('#f-from').value=dates[4];$('#f-to').value=today;stats();
`,sandbox);
assert.ok($('#stats').innerHTML.includes('2 / 4 erfasste Tage mit beiden Werten (50 %)'),'pairing includes explicitly entered zero and excludes missing own ratings');
assert.ok($('#stats').innerHTML.includes('4 verglichene Tage · 1 mit und 3 ohne dokumentierten Schmerz'),'multiple attacks once; Garmin-only day excluded');
assert.match($('#stats').innerHTML,/<th scope="row">Alle erfassten Tage<\/th><td>40<\/td><td>4<\/td><td>2<\/td>/,'paired means use identical samples');
vm.runInContext('garminLag=1;stats()',sandbox);
assert.ok($('#stats').innerHTML.includes('1 / 4 erfasste Tage mit beiden Werten (25 %)'),'previous-day matching excludes source outside chosen range');
assert.match($('#stats').innerHTML,/<th scope="row">Stimmung \(1–5\)<\/th><td>5 <small>/,'mood uses selected previous day');
assert.equal(vm.runInContext("moodOf({wellbeing:'Top',mood:1,parts:{m:{mood:2}}})",sandbox),5,'current five-stage wellbeing takes precedence over historical time slots');
assert.ok(!$('#stats').innerHTML.includes('NaN'));
console.log('AnalysisViewTest: paired-day stress, explicit zeros, lag boundaries, weekly aggregation and current mood passed');

vm.runInContext('garminLag=0;stats()',sandbox);
assert.ok($('#stats').innerHTML.includes('3 / 4 erfasste Tage mit Garmin-Stress und Tagesbefinden (75 %)'),'mood/stress comparison has its own paired-day sample, independent of own-stress entry');
const dualAxis=vm.runInContext("line(['a','b'],[{c:'#000',axis:'right',v:[1,5]}],100,[],true)",sandbox);
assert.match(dualAxis,/<circle[^>]*cy="16"/,'exhausted (1) is at top of right axis');
assert.match(dualAxis,/<circle[^>]*cy="146"/,'top (5) is at bottom of right axis');
assert.ok(dualAxis.includes('1 Erschöpft'));assert.ok(dualAxis.includes('5 Top'));
assert.ok(!dualAxis.includes('NaN'));
console.log('AnalysisViewTest: independent stress/mood pairing and original five-stage right axis passed');

vm.runInContext(`db.attacks.push({id:'zero1',start:dates[1]+'T08:00',pain:0,hours:1,meds:[],sym:[],orte:[],onset:[]},{id:'zero2',start:dates[1]+'T09:00',pain:0,hours:1,meds:[],sym:[],orte:[],onset:[]});stats()`,sandbox);
assert.equal(vm.runInContext('calc().B.reduce((sum,b)=>sum+b.zeroDays,0)',sandbox),1,'two strength-zero events on one day count as one complaint day');
assert.equal(vm.runInContext('calc().B.reduce((sum,b)=>sum+b.zero,0)',sandbox),2,'event count remains available');
console.log('AnalysisViewTest: requested ordering, folded details and unique zero-strength days passed');

vm.runInContext(`db.garminHistory[today]={...db.garminHistory[today],steps:1000,moderateIntensityMinutes:40,vigorousIntensityMinutes:10};
db.garminHistory[dates[1]]={...db.garminHistory[dates[1]],steps:2000,moderateIntensityMinutes:20,vigorousIntensityMinutes:5};
garminLag=0;stats()`,sandbox);
assert.match($('#stats').innerHTML,/<th scope="row">Schritte<\/th><td>1000 <small>/,'activity participates in actual same-day group renderer');
assert.ok($('#stats').innerHTML.includes('Tageswerte, Vortagsvergleich und Datenabdeckung'));
vm.runInContext('garminLag=1;stats()',sandbox);
assert.match($('#stats').innerHTML,/<th scope="row">Schritte<\/th><td>2000 <small>/,'activity follows shared previous-day selection');
assert.ok(!$('#stats').innerHTML.includes('NaN'));

const yellowSeries=vm.runInContext("calc().B.map(b=>b.zeroDays||null)",sandbox);
assert.ok(yellowSeries.some(v=>v===1));
assert.ok(yellowSeries.every(v=>v===null||v>0),'no displayed yellow zero samples');
const extendedDay=vm.runInContext("printMatrix([{d:today,rec:true,e:{imp:[],note:''},as:[{pain:4,hours:20,meds:[],orte:[],sym:[],onset:[]},{pain:7,hours:7.5,meds:[],orte:[],sym:[],onset:[]}]}])",sandbox);
assert.ok(extendedDay.includes('>27,5</td>'),'daily sum of separate test attacks is not capped at 24 hours');

// Intake dates are independent of the attack's start date and pain classification.
vm.runInContext(`
db.days={};db.garminHistory={};db.legacy=[];
db.attacks=[{id:'cross-day',start:'2026-11-14T22:00',pain:0,hours:1,orte:[],sym:[],onset:[],meds:[
 {n:'A',c:2,e:'',group:'triptan',intakes:[{at:'2026-11-15T00:30',e:''},{at:'2026-11-15T11:30',e:'g'}]},
 {n:'Legacy',c:2,e:'m'}]}];
F={...F0,range:'custom'};$('#f-from').value='2026-11-15';$('#f-to').value='2026-11-15';stats();
`,sandbox);
assert.equal(vm.runInContext('calc().B.reduce((n,b)=>n+b.m,0)',sandbox),1,'intake from previous-day zero-pain attack counted once');
assert.equal(vm.runInContext('calc().B.reduce((n,b)=>n+b.mHistorical,0)',sandbox),0,'legacy dates remain unknown and separate');
assert.ok($('#stats').innerHTML.includes('Medikamententage (datiert)'));
assert.ok($('#stats').innerHTML.includes('Medikamenteneinnahmen und MÜK-Prävention'));
vm.runInContext("$('#f-from').value='2026-11-14';stats()",sandbox);
assert.equal(vm.runInContext('calc().B.reduce((n,b)=>n+b.mHistorical,0)',sandbox),1,'historical count shown by reference day separately');
const recordedAttacks=sandbox.db.attacks.slice();
sandbox.db.attacks.push(
 {...historicalAttack,start:'2026-11-14T22:00',meds:[
  {n:'Archivtest',c:2,intakes:[{at:'2026-11-15T00:30'},{at:'2026-11-15T11:30'}]},
  {n:'Archivtest undatiert',c:2}
 ]},
 {...historicalAttack,id:'ra-1234567890abcdef2',start:'2026-11-15T08:00',meds:[{n:'Weitere Archivmedikation',c:1}]}
);
vm.runInContext("$('#f-from').value='2026-11-15';stats()",sandbox);
assert.equal(vm.runInContext('calc().B[0].mHistorical',sandbox),1,'dated archive intakes use intake day and unique days across attacks');
assert.equal(vm.runInContext('calc().B[0].m',sandbox),1,'archive stays outside the dated regular series');
assert.match($('#stats').innerHTML,/<title>15[.]11[.] · Historische Medikamententage: 1<[/]title>/);
vm.runInContext("$('#f-from').value='2026-11-14';stats()",sandbox);
assert.equal(vm.runInContext('calc().B[0].mHistorical',sandbox),2,'undated archive medication uses attack day and deduplicates regular undated medication');
vm.runInContext('F.hideRunalyzeHistory=true;stats()',sandbox);
assert.equal(vm.runInContext('calc().B[0].mHistorical',sandbox),1,'hiding RUNALYZE preserves regular undated medication');
sandbox.db.attacks=recordedAttacks;
vm.runInContext('F.hideRunalyzeHistory=false;stats()',sandbox);
console.log('Medication integration: actual intake day, source attack outside selection, deduplication and historical separation passed');

// Exercise the production Settings -> render -> matrix -> print -> restore path.
const classes=new Set(),windowEvents=new Map();let printCalls=0;
$('#app-content').classList={add:v=>classes.add(v),remove:v=>classes.delete(v),contains:v=>classes.has(v)};
$('#stats').children=[];$('#stats').querySelector=selector=>$('#stats').children.find(n=>selector==='#'+n.id)||null;
$('#stats').appendChild=node=>$('#stats').children.push(node);
sandbox.document.createElement=()=>({id:'',innerHTML:'',remove(){const index=$('#stats').children.indexOf(this);if(index>=0)$('#stats').children.splice(index,1)}});
sandbox.document.getElementById=id=>id==='pdfDetails'?$('#stats').querySelector('#pdfDetails') : $('#'+id);
sandbox.window.addEventListener=(name,fn)=>{if(!windowEvents.has(name))windowEvents.set(name,[]);windowEvents.get(name).push(fn)};
sandbox.window.print=()=>printCalls++;
sandbox.requestAnimationFrame=fn=>fn();sandbox.toast=message=>{throw Error(message)};
$('#printDay').addEventListener=(name,fn)=>{$('#printDay')[name]=fn};
vm.runInContext(main.slice(main.indexOf('function sessionCurrent('),main.indexOf('let startupTask=')),sandbox);
vm.runInContext(main.slice(main.indexOf('function preparePrintMatrix(){'),main.indexOf("$('#exp').onclick")),sandbox);
vm.runInContext(main.slice(main.indexOf("const printButton=document.getElementById('printDay');"),main.indexOf('// Direct Nextcloud CalDAV sync')),sandbox);
$('#pdf-from').value='2026-11-14';$('#pdf-to').value='2026-11-15';
const filtersBefore=vm.runInContext('JSON.stringify([F,$("#f-from").value,$("#f-to").value])',sandbox);
$('#printDay').click();
assert.equal(printCalls,1,'Settings PDF reaches browser print with real medication data');
assert.equal(classes.has('kst-print-stats'),true);
assert.ok($('#stats').querySelector('#pdfDetails').innerHTML.includes('Tagesübersicht'));
assert.ok($('#stats').querySelector('#pdfDetails').innerHTML.includes('Legacy'));
for(const fn of windowEvents.get('afterprint'))fn();
assert.equal(classes.has('kst-print-stats'),false);
assert.equal(vm.runInContext('JSON.stringify([F,$("#f-from").value,$("#f-to").value])',sandbox),filtersBefore,'printing restores the selected analysis period');
assert.equal($('#stats').querySelector('#pdfDetails'),null);
console.log('PDF path: production helper bindings, medication matrix, browser print and filter restoration passed');

const medicationModule=sandbox.window.KSTMedication,toasts=[];
sandbox.window.KSTMedication={...medicationModule,render(){throw Error('synthetic renderer failure')}};
sandbox.toast=message=>toasts.push(message);sandbox.console={error(){}};
$('#printDay').click();
assert.equal(classes.has('kst-print-stats'),false,'failed PDF does not strand the app in print mode');
assert.equal(vm.runInContext('JSON.stringify([F,$("#f-from").value,$("#f-to").value])',sandbox),filtersBefore,'failed PDF restores filters');
assert.equal(printCalls,1,'no blank print dialog after render failure');assert.equal(toasts.length,1);
sandbox.window.KSTMedication=medicationModule;

// Large step values require enough margin; edge labels must stay inside the SVG.
const stepChart=vm.runInContext("line(['a','b'],[{c:'#000',v:[12345,23456]}])",sandbox);
assert.ok(Number(stepChart.match(/<line x1="([0-9]+)"/)[1])>34,'step axis reserves wider margin');
assert.match(stepChart, /class="lb v" text-anchor="start"/);
assert.match(stepChart, /class="lb v" text-anchor="end"/);

// Monthly historical totals remain separate even alongside actual attacks.
vm.runInContext(`db.days={};db.garminHistory={};db.attacks=[{id:'hist',start:'2026-10-02T12:00',pain:5,hours:1,meds:[{n:'Ibuprofen',c:2}],sym:[],orte:[],onset:[]}];
db.legacy=[{month:'2026-10',ks:8,sm:12,pain:4,hrs:2,rec:90,imp:[]}];F={...F0,range:'custom',unit:'m'};$('#f-from').value='2026-10-01';$('#f-to').value='2026-10-31';stats()`,sandbox);
assert.equal(vm.runInContext('calc().B[0].mLegacy',sandbox),12);
assert.equal(vm.runInContext('calc().B[0].mHistorical',sandbox),1,'two undated doses on one attack day count once');
assert.equal(vm.runInContext('calc().B[0].m',sandbox),0,'historical totals never become dated medication days');
assert.ok(!$('#stats').innerHTML.includes('<h2>Historische Medikamententage</h2>'));
assert.ok($('#stats').innerHTML.includes('Historische Monatswerte (gesamter Monat)'));
assert.ok($('#stats').innerHTML.includes('Intensitätsminuten: moderat und intensiv'));
assert.ok($('#stats').innerHTML.includes('Moderat (min)'));
assert.ok($('#stats').innerHTML.includes('Intensiv (min)'));
vm.runInContext('F.unit="w";stats()',sandbox);
assert.ok(vm.runInContext('calc().B.every(b=>b.mLegacy===null)',sandbox),'monthly totals never split into weekly values');
assert.ok(!$('#stats').innerHTML.includes('<h2>Historische Medikamententage</h2>'),'redundant history section removed in week mode');

const activityBars=vm.runInContext("groupedBars(['a','b'],[{label:'Moderat',c:'#000',v:[0,null]},{label:'Intensiv',c:'#111',v:[20,40]}],{label:'Referenz',c:'#222',v:[10,null]})",sandbox);
assert.equal((activityBars.match(/class="kst-activity-bar"/g)||[]).length,3,'missing values do not become zero bars');
assert.equal((activityBars.match(/class="kst-zero-marker"/g)||[]).length,1,'real zero remains visible');
assert.ok(activityBars.includes('Referenz: 10'));
assert.ok(!/NaN|undefined|Infinity/.test(activityBars));
assert.equal(($('#stats').innerHTML.match(/kst-grouped-bars/g)||[]).length,2,'activity uses separate intensity and step column charts');


// Regression: the pain-period KPIs must use the central date selection, not
// a cached or unfiltered array of attacks. Distinct periods have distinct means.
vm.runInContext(`
 db.days={};db.garminHistory={};db.legacy=[];
 const testZone=new Intl.DateTimeFormat('en-US',{timeZone:'Europe/Berlin',timeZoneName:'shortOffset'});
 const offset=(day,hour)=>testZone.formatToParts(new Date(day+'T'+hour+':00:00Z')).find(p=>p.type==='timeZoneName').value;
 const regularDay=day=>offset(day,'00')===offset(day,'12')?day:addD(day,-1);
 const todayPain=ymd(new Date()),recentPainDay=regularDay(addD(todayPain,-2)),oldPainDay=regularDay(addD(todayPain,-45));
 db.attacks=[
  {id:'recent-pain',start:recentPainDay+'T09:00',pain:8,hours:2,painProgress:[{at:recentPainDay+'T10:00',pain:10}],meds:[],sym:[],orte:[],onset:[]},
  {id:'old-pain',start:oldPainDay+'T09:00',pain:2,hours:2,painProgress:[{at:oldPainDay+'T10:00',pain:4}],meds:[],sym:[],orte:[],onset:[]}
 ];
 F={...F0,range:'7'};painGroupChoice='auto';stats();
`,sandbox);
let painPanel=$('#stats').innerHTML.split(/id="kst-pain-period"[^>]*>/)[1];
assert.ok(painPanel,'period panel must exist for seven days');
assert.match(painPanel,/\<b\>8\<\/b\>\<span\>Ø Ausgangsstärke/,'seven-day strength is 8 from recent attack only');
assert.match(painPanel,/\<b\>9\<\/b\>\<span\>Ø zeitgewichtet/,'seven-day weighted value is 9');
assert.match(painPanel,/\<b\>1\<\/b\>\<span\>Attacken/,'seven-day group contains one attack');
vm.runInContext("F.range='90';stats()",sandbox);
painPanel=$('#stats').innerHTML.split(/id="kst-pain-period"[^>]*>/)[1];
assert.match(painPanel,/\<b\>5\<\/b\>\<span\>Ø Ausgangsstärke/,'ninety-day strength is mean of two attacks');
assert.match(painPanel,/\<b\>6\<\/b\>\<span\>Ø zeitgewichtet/,'ninety-day weighted mean is 6');
assert.match(painPanel,/\<b\>2\<\/b\>\<span\>Attacken/,'ninety-day group contains both attacks');
vm.runInContext("F.range='custom';$('#f-from').value=recentPainDay;$('#f-to').value=recentPainDay;stats()",sandbox);
painPanel=$('#stats').innerHTML.split(/id="kst-pain-period"[^>]*>/)[1];
assert.match(painPanel,/\<b\>8\<\/b\>\<span\>Ø Ausgangsstärke/,'custom date range reselects recent attack');
console.log('Pain period central-filter regression: 7/90/custom windows change all derived values');
