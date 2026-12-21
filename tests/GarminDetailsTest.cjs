/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const box={window:{}};vm.runInNewContext(fs.readFileSync(__dirname+'/../js/garmin-analysis.js','utf8'),box);
const G=box.window.KSTGarmin;
const stress=(rest,low,medium,high)=>Object.fromEntries(G.stressFields.map((k,i)=>[k,[rest,low,medium,high][i]]));
const sleep=(light,deep,rem,awake)=>Object.fromEntries(G.sleepFields.map((k,i)=>[k,[light,deep,rem,awake][i]]));
assert.equal(G.read({remSleepSeconds:0},'remSleepSeconds'),0);
for(const v of [null,undefined,'', ' ',false,true,{},NaN,Infinity,-1,86401])assert.equal(G.read({remSleepSeconds:v},'remSleepSeconds'),null,String(v));
assert.equal(G.duration(3610),'1 h 00 min');assert.equal(G.duration(3599),'1 h 00 min');
assert.equal(G.distribution(stress(86400,1,0,0),G.stressFields),null);
assert.equal(G.distribution(stress(0,0,null,0),G.stressFields),null);
const days={
 '2026-11-01':{...stress(3600,0,0,0),...sleep(18000,3600,3600,0)},
 '2026-11-02':{...stress(0,0,0,7200),...sleep(14400,1800,1800,3600)},
 '2026-11-03':{...stress(0,0,0,0),...sleep(18000,null,3600,1200)},
 '2026-11-04':stress(36000,0,0,0)
};
const records=[
 {d:'2026-11-01',rec:true,ok:true,bucket:'Nov',as:[{pain:4},{pain:9}]},
 {d:'2026-11-02',rec:true,ok:true,bucket:'Nov',as:[{pain:0}]},
 {d:'2026-11-03',rec:true,ok:true,bucket:'Nov',as:[]},
 {d:'2026-11-04',rec:false,ok:true,bucket:'Nov',as:[]},
 {d:'2026-11-05',rec:true,ok:false,bucket:'Nov',as:[{pain:3}]}
];
const prev=d=>'2026-11-'+String(Number(d.slice(-2))-1).padStart(2,'0');
const c=G.cohorts(records,d=>days[d],prev);
assert.equal(c.withAttack.n,1,'multiple attacks count once');
assert.equal(c.withoutAttack.n,2,'Garmin-only dates never imply no attacks');
assert.equal(c.withoutAttack.stressN,1,'zero total stress measurement has no percentages');
assert.equal(c.withoutAttack.metrics[0].n,2,'each metric has its own valid-value count');
assert.equal(c.withoutAttack.metrics[1].n,1,'missing deep sleep omitted');
assert.equal(c.withAttack.metrics[3].mean,0,'zero wake time is valid');
assert.equal(c.withAttack.totalSleep,25200,'awake excluded from total sleep');
const shifted=G.cohorts(records,d=>days[d],prev,1);
assert.equal(shifted.withAttack.metrics[0].n,0,'missing previous day not filled from current date');
assert.equal(shifted.withoutAttack.metrics[0].mean,16200);
const all=G.summarize([{g:days['2026-11-01']},{g:days['2026-11-02']}]);
assert.equal(all.shares[0],50,'equal measured-day weights despite different wear durations');
assert.equal(all.shares[3],50);
const html=G.render(records,[{k:'Nov',label:'<Nov>'}],d=>days[d],prev);
assert.ok(html.includes('&lt;Nov&gt;'));
assert.ok(!html.includes('NaN'));assert.ok(!html.includes('undefined'));assert.ok(!html.includes('[object'));
assert.ok(html.includes('n=1'));
assert.ok(html.includes('data-garmin-from="2026-11-01"'));
assert.ok(html.includes('garminLag'));
assert.ok(html.includes('4 h 30 min'),'same complete-night cohort for light sleep');
assert.ok(G.dayDetails({}).includes('Noch keine'));
const missing=G.render([{d:'2026-11-01',rec:true,ok:true,bucket:'Nov',as:[]}],[{k:'Nov',label:'Nov'}],()=>null,prev);
assert.ok(missing.includes('Keine vollständigen'));assert.ok(missing.includes('n=0'));
console.log('GarminDetailsTest: durations, gaps, equal-day weighting, phase cohorts, attack filters, lag, availability and safe rendering passed');

const combined=G.renderParameterTrends(records,[{k:'Nov',label:'Nov'}],d=>({...days[d],sleep:9}),()=>8);
assert.equal((combined.sleep.match(/class="kst-sleep-total-line"/g)||[]).length,2,'Garmin and own duration lines share stacked phase SVG');
assert.ok(combined.sleep.includes('Schlafdauer und Schlafphasen im Verlauf'));
assert.ok(combined.sleep.includes('9,0 h'),'total duration is independent of phase availability');
assert.ok(combined.sleep.includes('4 h 30 min'),'phase segments retain complete-night denominator');
assert.ok(combined.stress.includes('Stressverteilung im Verlauf'));
const noValues=G.renderParameterTrends(records,[{k:'Nov',label:'Nov'}],()=>null);
assert.ok(!noValues.sleep.includes('NaN'));
assert.ok(noValues.sleep.includes('Keine vollständigen'));
assert.ok(!combined.raw.includes('undefined'));
console.log('GarminDetailsTest: combined duration/phase chart, independent denominators and missing raw values passed');
