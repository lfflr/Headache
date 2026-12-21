/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert=require('node:assert/strict');
const model=require('../js/pain-period-analysis.js');
const view=require('../js/pain-period-view.js');
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' differs from '+b);
const a={start:'2026-11-02T10:00',pain:3,painProgress:[
 {at:'2026-11-02T11:00',pain:7},{at:'2026-11-02T12:00',pain:9},{at:'2026-11-02T14:00',pain:5}]};
const result=model.analyseAttack(a);
assert.equal(result.initial,3);assert.equal(result.peak,9);close(result.weighted,6.75);
assert.equal(result.hours,4);
assert.equal(model.analyseAttack({start:'2026-11-02T10:00',pain:0}).weighted,null);
assert.equal(model.analyseAttack({start:'2026-11-02T10:00',pain:0}).peak,0);
assert.equal(model.analyseAttack({start:'2026-11-02T10:00',pain:4,painProgress:[{at:'2026-11-02T11:00',pain:0}]}).weighted,2);
assert.equal(model.analyseAttack({start:'2026-11-02T10:00',pain:4,painProgress:[{at:'2026-11-02T09:00',pain:2}]}),null);
assert.equal(model.analyseAttack({start:'2026-11-02T10:00',pain:4,painProgress:[{at:'2026-11-02T11:00',pain:3},{at:'2026-11-02T11:00',pain:5}]}),null);
assert.equal(model.analyseAttack({start:'2026-11-02T10:00',pain:4,painProgress:[{at:'2026-11-03T01:00',pain:6}]}).weighted,5);
assert.equal(model.analyseAttack({start:'2026-03-29T00:30',pain:4,painProgress:[{at:'2026-03-29T04:00',pain:8}]}).weighted,null,'DST transition must not invent elapsed time');
const b={start:'2026-11-03T10:00',pain:9,painProgress:[{at:'2026-11-03T11:00',pain:1}]};
const c={start:'2026-11-04T10:00',pain:2};
const many=[a,b,c];
const period=model.analyse(many,'2026-11-01','2026-11-07','week');
assert.equal(period.attacks,3);assert.equal(period.weightedAttacks,2);
close(period.initial,(3+9+2)/3);close(period.weighted,(6.75+5)/2);
assert.equal(period.highest,9);
assert.equal(model.analyse(many,'2026-11-02','2026-11-02','day').attacks,1);
assert.equal(model.analyse(many,'2026-11-03','2026-11-03','day').attacks,1);
assert.equal(model.analyse(many,'2026-10-01','2026-11-30','month').rows.length,1);
assert.equal(model.timeline(model.analyse(many,'2026-11-02','2026-11-07','day')).length,6);
assert.equal(model.timeline(model.analyse(many,'2026-11-02','2026-11-07','day'))[4].weighted,null);
// Partial calendar weeks exclude out-of-period attacks but label their first point with the selected start date.
const wed={start:'2026-11-04T11:00',pain:6,painProgress:[{at:'2026-11-04T12:00',pain:8}]};
const another={start:'2026-11-11T11:00',pain:4,painProgress:[{at:'2026-11-11T12:00',pain:6}]};
const filtered=model.analyse([wed,another,{start:'2026-11-02T09:00',pain:10}],
 '2026-11-04','2026-11-12','week');
assert.deepEqual(filtered.rows.map(r=>r.key),['2026-11-02','2026-11-09']);
assert.equal(filtered.attacks,2);
assert.equal(model.timeline(filtered)[0].key,'2026-11-02');
const weekHtml=view.render([wed,another],'2026-11-04','2026-11-12','week','custom',{
 line:(labels,series)=>JSON.stringify({labels,series}),
 nf:v=>String(v),fd:v=>v,card:(title,body)=>'<section><h2>'+title+'</h2>'+body+'</section>'
});
assert.ok(weekHtml.includes('04.11.'),'first weekly chart point matches selected start day');
assert.ok(!weekHtml.includes('02.11.'),'first displayed axis tick must not predate selected range');
const monthlyHtml=view.render([wed,another],'2026-11-04','2026-12-02','month','custom',{
 line:(labels,series)=>JSON.stringify({labels,series}),
 nf:v=>String(v),fd:v=>v,card:(title,body)=>'<section><h2>'+title+'</h2>'+body+'</section>'
});
assert.ok(monthlyHtml.includes('04.11.'),'partial first month shows selected day');
assert.equal(model.analyse([wed,another], '2026-11-04','2026-11-12','week').rows.length,2,'calendar Monday bins remain aligned with other charts');
const html=view.render(many,'2026-11-01','2026-11-07','day','7',{
 line:(labels,series)=>JSON.stringify({labels,series}),
 nf:v=>String(v),fd:v=>v,card:(title,body)=>'<section><h2>'+title+'</h2>'+body+'</section>'
});
for(const needle of ['data-pain-group="day"','Ø zeitgewichtet','Höchster Messwert','3</b>','2 zeitlich auswertbar']){
 assert.ok(html.includes(needle),'missing '+needle);
}
const chartStart=html.indexOf('\"series\"');
assert.ok(chartStart>=0,'pain renderer provides three series to chart');
assert.ok(html.includes('\"pointsOnly\":true'),'sparse time-weighted values are points only');
assert.ok(html.includes('\"dash\":\"5 4\"'),'peak curve uses dashed styling');
assert.ok(html.includes('\"valueLabels\":false'),'overlapping numeric labels are disabled');
assert.ok(!html.includes('data-pain-range'),'date range is controlled by the shared analysis filter');
assert.ok(html.includes('"weighted"')===false,'series are values without a hidden fallback');
console.log('PainPeriodAnalysisTest passed: weighted means, peaks, nulls, DST, bucketing, render controls');
