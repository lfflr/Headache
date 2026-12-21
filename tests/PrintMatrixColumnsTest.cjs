/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const main=fs.readFileSync(__dirname+'/../js/main.js','utf8');
const ctx={window:{},nf:String};vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname+'/../js/helpers.js','utf8'),ctx);
ctx.esc=ctx.window.KSTUtils.esc;ctx.medicationEffects=ctx.window.KSTUtils.medicationEffects;
vm.runInContext(main.slice(main.indexOf('const G='),main.indexOf('const $=')),ctx);
vm.runInContext(main.match(/^const isRunalyzeHistory=.*;$/m)[0],ctx);
vm.runInContext(main.slice(main.indexOf('function printMatrix('),main.indexOf('function printMatrix(')+main.slice(main.indexOf('function printMatrix(')).indexOf('\nfunction ')),ctx);
const render=()=>vm.runInContext(`printMatrix([{d:'2026-11-17',rec:true,e:{imp:['Arztbesuch'],note:'RIGHT-COMMENT'},as:[{pain:5,hours:1,orte:['Einseitig'],sym:['Übelkeit','Sehstörungen','Gefühlsstörungen','Sprachstörungen','Restbeschwerden'],onset:['Plötzlich'],meds:[{n:'TEST-MED',c:2,e:'g'}]}]}])`,ctx);
function check(html){
 const widths=[...html.matchAll(/<col style="width:(\d+)mm">/g)].map(m=>+m[1]);
 assert.equal(widths.length,26);assert.equal(widths.reduce((a,b)=>a+b,0),272);
 const headers=html.match(/<tr class="kst-matrix-labels">([\s\S]*?)<\/tr>/)[1];
 const row=html.match(/<tbody[^>]*><tr[^>]*>([\s\S]*?)<\/tr>/)[1];
 const cells=[...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m=>m[1]);
 assert.equal((headers.match(/<th(?:\s|>)/g)||[]).length,widths.length,'header matches colgroup');
 assert.equal(cells.length,widths.length,'body matches header and never overflows into extra columns');
 assert.equal(cells[0],'17','date contains only the two-digit day');
 assert.equal(cells[3],'X','location column stays aligned');assert.equal(cells[6],'X','nausea stays under its header');
 assert.ok(cells[21].includes('TEST-MED'));assert.equal(cells[22],'2');assert.equal(cells[23],'++');assert.equal(cells[24],'Plötzlich');assert.equal(cells[25],'RIGHT-COMMENT');
}
check(render());
vm.runInContext("G.sym.push('Future online-only symptom')",ctx);check(render());
vm.runInContext('G.sym=[]',ctx);check(render());
console.log('Print matrix: fixed 26-column alignment, 272mm total, correct medication/comment placement despite extended or empty online symptom catalog passed');

const compact=vm.runInContext("printMatrix([{d:'2026-11-01',rec:true,e:{},as:[]},{d:'2026-11-02',rec:false,as:[]},{d:'2026-11-03',rec:true,as:[{pain:0,hours:1,meds:[]}]}])",ctx);
assert.ok(compact.includes('<td>01</td><td>–</td>'));
assert.ok(compact.includes('class="kst-matrix-missing"><td>02</td><td>–</td>'));
assert.ok(compact.includes('<td>03</td><td>0</td>'),'real zero-pain attack is preserved');
assert.ok(!compact.includes('keine KS'));
console.log('Compact PDF: two-digit day, dash without attack, distinct missing days and real zero preserved');
