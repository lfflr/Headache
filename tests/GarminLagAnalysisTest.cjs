/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const box={window:{}};vm.runInNewContext(fs.readFileSync(__dirname+'/../js/garmin-analysis.js','utf8'),box);
const G=box.window.KSTGarmin;
const previous=date=>{const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10)};
assert.equal(G.sourceDate('2027-01-01',previous,2),'2026-12-30');
assert.equal(G.sourceDate('2028-03-01',previous,2),'2028-02-28');
assert.equal(G.sourceDate('2026-03-30',previous,2),'2026-03-28');
assert.equal(G.normalizeLag(99),0);
const data={'2026-12-30':{lightSleepSeconds:0},'2026-12-31':{lightSleepSeconds:3600},'2027-01-01':{lightSleepSeconds:7200}};
const records=[{d:'2027-01-01',ok:true,rec:true,as:[{pain:4},{pain:7}]},{d:'2027-01-02',ok:true,rec:true,as:[]},{d:'2027-01-03',ok:true,rec:false,as:[]}];
for(const [lag,expected] of [[0,7200],[1,3600],[2,0]]){
 const c=G.cohorts(records,d=>data[d],previous,lag);
 assert.equal(c.withAttack.n,1);
 assert.equal(c.withAttack.metrics[0].mean,expected);
 assert.equal(c.withoutAttack.n,1);
}
const missing=G.cohorts(records,()=>null,previous,2);
assert.equal(missing.withAttack.metrics[0].n,0);
assert.equal(missing.withAttack.metrics[0].mean,null);
const stats=G.spread([0,3600,7200]);
assert.equal(stats.mean,3600);assert.equal(stats.sd,3600);assert.equal(stats.min,0);assert.equal(stats.max,7200);
assert.equal(G.spread([]).min,null);assert.equal(G.spread([0]).sd,null);
const html=G.renderComparison(records,d=>data[d],previous,2);
assert.ok(html.includes('value="2" selected'));
assert.ok(html.includes('100 % Datenabdeckung'));
assert.ok(html.includes('Kleine Stichprobe'));
assert.ok(html.includes('früheren Kalendertagen'));
assert.ok(G.renderComparison(records,d=>data[d],previous,0).includes('nach Attackenbeginn'));
assert.ok(!/NaN|undefined|Infinity/.test(html));
console.log('GarminLagAnalysisTest: 0/1/2 lags, year/leap/DST boundaries, missingness, zero, spread and temporal wording passed');

// Excluded attacks and overnight pain must never become control days.
const days=Array.from({length:7},(_,i)=>({d:'2026-11-'+(10+i),ok:true,rec:true,e:{},as:[]}));
days[0].as=[{pain:5}];
days[5].e=null; // Garmin-only day.
const compared=G.comparisonRecords(days,[
 {start:'2026-11-10T23:00',hours:3,pain:5},
 {start:'2026-11-12T23:00',endedAt:'2026-11-13T00:00',hours:99,pain:4},
 {start:'2026-11-14T22:00',hours:0,pain:4}, // Unknown end is not extended indefinitely.
 {start:'2026-11-16T12:00',hours:24,pain:0}
]);
assert.deepEqual(Array.from(compared,r=>r.comparisonExcluded),[false,true,true,false,true,true,false]);
assert.equal(compared[4].unknownEnd,true);
const safe=G.cohorts(compared,()=>({lightSleepSeconds:0}),previous,0);
assert.equal(safe.withAttack.n,1);
assert.equal(safe.withoutAttack.n,2);
assert.equal(safe.excluded,4);
const outside=G.comparisonRecords(days,[{start:'2026-11-09T23:00',hours:26,pain:3}]);
assert.equal(outside[1].comparisonExcluded,true,'attack starting outside selected period still overlaps');
const dst=G.comparisonRecords([
 {d:'2026-10-25',e:{},as:[]},{d:'2026-10-26',e:{},as:[]}
],[{start:'2026-10-25T23:30',hours:1,pain:3}]);
assert.equal(dst[1].comparisonExcluded,true,'civil midnight survives DST boundary');
console.log('GarminLagAnalysisTest: filtered, overnight, midnight, unknown-end, Garmin-only and out-of-range control days passed');
