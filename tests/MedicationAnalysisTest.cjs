/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx={window:{},Date,Intl};vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname+'/../js/medication-analysis.js','utf8'),ctx);
const M=ctx.window.KSTMedication;
const attack=(start,meds,pain=0)=>({start,meds,pain});
const med=(group,days,name='Test')=>({n:name,group,c:days.length,e:'',intakes:days.map(day=>({at:day+'T12:00',e:''}))});
const summarize=(attacks,from='2026-11-01',to='2026-11-30')=>M.summarize(M.collect(attacks),from,to);
const sample=[attack('2026-10-31T22:00',[
 {n:'Triptan A',group:'triptan',c:3,e:'g',intakes:[{at:'2026-10-31T23:30',e:'g'},{at:'2026-11-01T00:30',e:'s'},{at:'2026-11-01T01:30',e:''}]},
 med('nonopioid',['2026-11-01'],'Anderes Präparat'),
 {n:'Historisch',c:3,e:'m'}])];
const snapshot=JSON.stringify(sample),nov=summarize(sample),oct=summarize(sample,'2026-10-01','2026-10-31');
assert.equal(nov.all,1);assert.equal(nov.acute,1);assert.equal(nov.counts.triptan,1);assert.equal(nov.counts.nonopioid,1);
assert.equal(oct.all,1);assert.equal(oct.historical,3);assert.equal(nov.historical,0);
assert.equal(JSON.stringify(sample),snapshot,'analysis must not manufacture or mutate data');
assert.equal(nov.mixed,false,'two classes on one day never make ten days');
const dates=Array.from({length:16},(_,i)=>'2026-11-'+String(i+1).padStart(2,'0'));
const series=(group,days,name)=>days.map(day=>attack(day+'T08:00',[med(group,[day],name)]));
assert.equal(summarize(series('triptan',dates.slice(0,9))).reached.length,0);
assert.ok(summarize(series('triptan',dates.slice(0,10))).reached.includes('triptan'));
assert.equal(summarize(series('nonopioid',dates.slice(0,14))).reached.length,0);
assert.ok(summarize(series('nonopioid',dates.slice(0,15))).reached.includes('nonopioid'));
const alternating=dates.slice(0,15).map((d,i)=>attack(d+'T08:00',[med('nonopioid',[d],i%2?'Paracetamol':'Ibuprofen')]));
assert.ok(summarize(alternating).reached.includes('nonopioid'),'all nonopioids form one cumulative class');
for(const g of ['combination','opioid','ergot'])assert.ok(summarize(series(g,dates.slice(0,10))).reached.includes(g));
const mixed=[...series('triptan',dates.slice(0,5)),...series('nonopioid',dates.slice(5,10))];
assert.equal(summarize(mixed).mixed,true);assert.equal(summarize(mixed).acute,10);
assert.equal(summarize([...mixed,...series('triptan',dates.slice(5,10))]).mixed,false,'single class threshold takes precedence');
assert.equal(summarize([...series('combination',dates.slice(0,5)),...series('nonopioid',dates.slice(5,10))]).mixed,false,'8.2.6 does not include combinations');
const unknown=summarize([...series('unknown',dates),...series('other',dates)]);
assert.equal(unknown.all,16);assert.equal(unknown.acute,0);assert.equal(unknown.reached.length,0);assert.equal(unknown.counts.unknown,16);
assert.equal(summarize([attack('2026-11-01T12:00',[{n:'Ibuprofen',c:2,e:'g'}])]).all,0,'brand name never invents dates or group');
assert.equal(M.groupOf({group:'__proto__'}),'unknown');
for(const name of ['Novalgin','Novaminsulfon','Metamizol','  IBU   400 '])assert.equal(M.groupOf({n:name}),'nonopioid');
for(const name of ['constructor','__proto__','Novalgin + unbekannter Zusatz'])assert.equal(M.groupOf({n:name}),'unknown');
const oldKnown={n:'Imigran',group:'other',c:1,e:'',intakes:[{at:'2026-11-01T12:00',e:''}]};
assert.equal(M.groupOf(oldKnown),'triptan','known catalogue assignment takes precedence over previous manual input');
assert.equal(oldKnown.group,'other','read-only automatic classification never rewrites saved data');
assert.equal(M.groupOf({n:'Individuelles Präparat',group:'opioid'}),'opioid','retain explicit imported/legacy groups for unknown names');
assert.equal(summarize([attack('2026-11-01T12:00',[oldKnown])]).counts.triptan,1);
assert.equal(M.addDays('2026-03-29',1),'2026-03-30');assert.equal(M.addDays('2026-10-25',-1),'2026-10-24');
assert.equal(M.addDays('2024-02-28',1),'2024-02-29');
const ranges=M.monthRanges('2026-10-15','2026-11-16');assert.equal(ranges.length,2);assert.equal(ranges[0].from,'2026-10-01');assert.equal(ranges[0].to,'2026-10-31');assert.equal(ranges[1].to,'2026-11-16');
const esc=s=>String(s).replace(/[<>]/g,c=>c==='<'?'&lt;':'&gt;');
const html=M.render(M.collect(mixed),'2026-11-01','2026-11-16',esc);
assert.ok(html.includes('keine MÜK-Diagnose') || html.includes('keinen MÜK'));
assert.ok(html.includes('Letzte 30 Tage'));assert.ok(html.includes('Letzte 90 Tage'));
assert.ok(html.includes('Gemischte Akutmedikation'));assert.ok(html.includes('fehlende Einnahmedaten'));
assert.ok(html.includes('Medikamenten-, Schmerz- und Tagesfaktorfilter gelten'));
console.log('Medication analysis: deduplication, midnight/month boundaries, zero pain, legacy separation, groups, 9/10 and 14/15 boundaries, mixed use, unknown classes, DST, leap day and rendering passed');

const localContexts=['Pacific/Honolulu','UTC','Asia/Tokyo'];
const cp=require('node:child_process'),modulePath=require('node:path').resolve(__dirname,'../js/medication-analysis.js');
const code=`const fs=require('fs'),vm=require('vm');class FixedDate extends Date{constructor(...args){super(...(args.length?args:['2026-11-15T23:30:00Z']))}};const c={window:{},Date:FixedDate,Intl};vm.createContext(c);vm.runInContext(fs.readFileSync(${JSON.stringify(modulePath)},'utf8'),c);process.stdout.write(c.window.KSTMedication.berlinNow());`;
for(const TZ of localContexts)assert.equal(cp.execFileSync(process.execPath,['-e',code],{env:{...process.env,TZ},encoding:'utf8'}),'2026-11-16T00:30','new dose defaults to Berlin time independently of host timezone');

for(const n of ['ibu','IBU 400mg','Ibuprofen 600 mg','Aspirin Complex'])assert.equal(M.presetGroup(n),'nonopioid');
assert.equal(M.presetGroup('Ibuprofen + Codein'),'unknown','do not infer a combination from its first ingredient');
const steroids=summarize([attack('2026-11-01T12:00',[med('corticosteroid',['2026-11-01'],'Prednisolon')])]);
assert.equal(steroids.counts.corticosteroid,1);assert.equal(steroids.acute,0);assert.equal(steroids.reached.length,0,'no invented steroid threshold');

const options=M.selectionOptions(['IBU 400','IBU 600','Ibuprofen','Imigran','Sumatriptan','Metamizol','Novalgin','Novaminsulfon (Metamizol)','Eigenes Präparat','eigenes präparat']);
assert.equal(options.length,M.presets.length+1,'catalogue and saved aliases appear once');
assert.equal(new Set(options.map(p=>M.selectionKey(p.n))).size,options.length);
for(const [brand,ingredient] of [['Imigran','Sumatriptan'],['IBU 400','Ibuprofen'],['IBU 600','Ibuprofen'],['Novalgin','Metamizol'],['Novaminsulfon (Metamizol)','Metamizol']])assert.equal(M.selectionKey(brand),M.selectionKey(ingredient));
assert.notEqual(M.selectionKey('Aspirin Complex'),M.selectionKey('ASS'),'keep genuinely different preparations separate');
assert.equal(M.presetGroup(''),'unknown');

assert.equal(M.selectionKey('IBU 600'),M.selectionKey('Ibuprofen'));
assert.equal(M.selectionKey('Parazetamol Zäpchen'),M.selectionKey('Paracetamol'));
const ranked=M.rankedOptions([{meds:[{n:'IBU 400',c:2},{n:'IBU 600',c:3},{n:'Paracetamol',c:4}]}]);
assert.equal(ranked[0].n,'Ibuprofen');assert.equal(ranked[0].count,5);assert.equal(ranked[1].n,'Paracetamol');

// Historical counts retain their source date and never become dated intake days.
const history=[attack('2026-10-31T23:00',[
 {n:'IBU 400',c:2},{n:'IBU 600',c:3},{n:'Imigran',c:1},
 {n:'Eigenes',group:'opioid',c:2},{n:'Parazetamol Zäpchen',c:1},
 {n:'Unbekannt',c:1},med('nonopioid',['2026-10-31'],'Ibuprofen')]),
 attack('2026-11-01T08:00',[{n:'IBU',c:2}])];
const original=JSON.stringify(history),index=M.collect(history);
const historical=M.historicalSummary(index,'2026-10-01','2026-10-31');
assert.equal(historical.all,1);assert.equal(historical.total,10);
assert.equal(historical.counts.nonopioid,1);assert.equal(historical.doses.nonopioid,6);
assert.equal(historical.counts.triptan,1);assert.equal(historical.doses.triptan,1);
assert.equal(historical.counts.opioid,1);assert.equal(historical.doses.opioid,2);
assert.equal(historical.counts.unknown,1);assert.equal(historical.acuteDoses,9);
assert.equal(M.historicalSummary(index,'2026-11-01','2026-11-30').total,2);
assert.equal(M.summarize(index,'2026-10-01','2026-10-31').all,1);
assert.equal(M.summarize(index,'2026-10-01','2026-10-31').reached.length,0);
assert.equal(JSON.stringify(history),original);
const rendered=M.render(index,'2026-10-15','2026-11-15',esc,{legacy:[{month:'2026-10',sm:12}]});
assert.ok(rendered.includes('1 AT · 6×'));
assert.ok(rendered.includes('12 Tage laut Import'));
assert.ok(rendered.includes('Präparate/Wirkstoffgruppen nicht überliefert'));
assert.ok(rendered.includes('Zeilen nicht addieren'));
assert.ok(rendered.includes('Datiert (Tage)'));
let factory;
const lazy=M.render(index,'2026-10-01','2026-10-31',esc,{defer:(id,build)=>{assert.equal(id,'medication-months');factory=build;return '<i>Platzhalter</i>'}});
assert.ok(lazy.includes('Platzhalter'));assert.ok(!lazy.includes('<table'));
assert.ok(factory().includes('1 AT · 6×'));
console.log('Historical medication: source-day deduplication, aliases, groups, counts, month boundaries, no mutation/threshold changes, legacy separation and lazy rendering passed');
