/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const main=fs.readFileSync(__dirname+'/../js/main.js','utf8'),css=fs.readFileSync(__dirname+'/../css/style.css','utf8');
const ctx={window:{},nf:v=>String(v)};vm.createContext(ctx);vm.runInContext(fs.readFileSync(__dirname+'/../js/helpers.js','utf8'),ctx);Object.assign(ctx,ctx.window.KSTUtils);
vm.runInContext(fs.readFileSync(__dirname+'/../js/clinical-details.js','utf8'),ctx);
vm.runInContext(fs.readFileSync(__dirname+'/../js/attack-detail-renderers.js','utf8'),ctx);
vm.runInContext('var onlineAttackDetails=window.KSTAttackDetailViews.create({esc,fdt,nf,average:()=>({points:[]})}).onlineAttackDetails;',ctx);
const a={start:'2026-11-14T23:00',pain:2,hours:2.25,characters:['Stechend'],painProgress:[{at:'2026-11-15T00:00',pain:0}],endedAt:'2026-11-15T01:15'};
const html=ctx.onlineAttackDetails([a,{...a,characters:['<script>bad</script>'],endedAt:null}, {start:'2026-11-14T10:00',pain:4,hours:1}]);
for(const s of ['Stechend','15.11.2026 00:00','0/10','2.25 (berechnet)','2.25 (erfasst)','Nicht markiert','2 von 3','1 mit ausdrücklich','&lt;script&gt;bad'])assert.ok(html.includes(s),s);
assert.ok(!html.includes('<script>bad'));
assert.match(ctx.onlineAttackDetails([]),/Noch keine neuen Attackendetails/);
const progressView=ctx.window.KSTAttackDetailViews.create({esc:ctx.esc,fdt:ctx.fdt,nf:ctx.nf,average:()=>({points:[]})}).progressView;
const progressHtml=progressView({start:'2026-11-15T10:00',pain:5,painProgress:[{at:'2026-11-15T11:00',pain:0},{at:'2026-11-15T12:00',pain:8}]});
assert.ok(progressHtml.includes('Schmerzverlauf (3 Werte)'));
assert.ok(progressHtml.includes('15.11.2026 11:00: 0/10'));
assert.ok(progressHtml.includes('15.11.2026 12:00: 8/10'));
assert.match(progressHtml,/<polyline points=/);
assert.equal(progressView({start:'2026-11-15T10:00',pain:4}),'');

assert.ok(main.indexOf('kst-online-attack-details',main.indexOf('id="attackDetails"'))>main.indexOf('id="attackDetails"'));
assert.match(css,/@media print\{#app-content\.kst-app #stats \.kst-online-attack-details\{display:none!important\}\}/);
assert.ok(!main.includes('printAttackDetails('),'PDF extension removed');assert.ok(!css.includes('kst-attack-matrix'),'PDF styles removed');
console.log('OnlineAttackDetailsTest: end provenance, dates, zero/missing values, escaping, online placement and print exclusion passed');
