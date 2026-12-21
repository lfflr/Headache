/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const box={window:{}};vm.runInNewContext(fs.readFileSync(__dirname+'/../js/garmin-analysis.js','utf8'),box);
const G=box.window.KSTGarmin;
const previous=date=>{const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10)};
const data={'2026-10-29':{steps:99999,moderateIntensityMinutes:999},'2026-11-27':{steps:0,moderateIntensityMinutes:0,vigorousIntensityMinutes:0},'2026-11-28':{steps:100,moderateIntensityMinutes:60,vigorousIntensityMinutes:5},'2026-11-29':{steps:200,moderateIntensityMinutes:120,vigorousIntensityMinutes:10},'2026-11-30':{steps:99999,moderateIntensityMinutes:999}};
const rows=G.activityRows([{d:'2026-11-29',ok:true},{d:'2026-11-30',ok:true}],d=>data[d],previous,'2026-11-29');
assert.equal(rows.length,1,'future rows omitted');
const v=rows[0].values;
assert.equal(v.steps.previous,100);assert.equal(v.steps.delta,100);assert.equal(v.steps.percent,100);
assert.equal(v.steps.baseline,50);assert.equal(v.steps.n,2,'measured zero participates, absent days do not');
assert.equal(v.moderateIntensityMinutes.baseline,30,'current day, future day and days older than 28 omitted');
assert.equal(v.moderateIntensityMinutes.baselinePercent,300);
assert.equal(v.vigorousIntensityMinutes.value,10,'vigorous minutes never doubled');
assert.equal(rows[0].provisional,true);
const zero=G.activityRows([{d:'2026-11-28',ok:true}],d=>data[d],previous,'2026-11-29')[0].values.steps;
assert.equal(zero.delta,100);assert.equal(zero.percent,null,'no division by zero');
const gap=G.activityRows([{d:'2026-11-29',ok:true}],d=>d==='2026-11-28'?null:data[d],previous,'2026-11-29')[0].values.steps;
assert.equal(gap.delta,null,'missing previous calendar day never replaced by older data');
for(const value of [null,undefined,'',false,{},-1,Infinity,NaN,1441])assert.equal(G.activityRead({moderateIntensityMinutes:value},'moderateIntensityMinutes'),null);
assert.equal(G.activityRead({steps:200000},'steps'),200000,'steps use count limit, not duration limit');
const html=G.renderActivityTable(rows);
assert.ok(html.includes('vorläufig'));assert.ok(html.includes('2/28 Tage'));assert.ok(html.includes('wenige Daten'));
assert.ok(!/NaN|undefined|Infinity/.test(html));
assert.ok(G.dayDetails({steps:0}).includes('Alltagsaktivität'));
const month=G.activityRows([{d:'2027-01-01',ok:true}],d=>d==='2026-12-31'?{steps:5}:null,previous,'2027-01-01')[0];
assert.equal(month.values.steps.previous,5);assert.equal(month.values.steps.value,null);
console.log('GarminActivityTest: exact calendar day, 28 preceding days, zeros, gaps, independent units, future and provisional days passed');
let reads=0,calendar=0;
const many=Array.from({length:1000},(_,i)=>({d:new Date(Date.UTC(2020,0,1+i)).toISOString().slice(0,10),ok:true}));
G.activityRows(many,()=>{reads++;return {steps:0}},date=>{calendar++;return previous(date)},'2026-11-29');
assert.ok(reads<=1028,'cached reads bounded by distinct calendar dates');
assert.ok(calendar<=1028,'calendar arithmetic cached across overlapping windows');
