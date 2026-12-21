/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// Run with: node tests/FactorAnalysisTest.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const helpers = fs.readFileSync(path.join(__dirname,'../js/helpers.js'),'utf8');
const main = fs.readFileSync(path.join(__dirname,'../js/main.js'),'utf8');
const sandbox = { window: {} };
vm.runInNewContext(helpers,sandbox);
const rows = sandbox.window.KSTUtils.factorComparisonRows;
assert.equal(typeof rows,'function');

const withAttack = [{emo:['Angespannt'],tag:['Viel Bildschirm']},{emo:['Angespannt','Aufgeregt'],tag:[]},{emo:['Froh'],tag:['Konflikt']}];
const withoutAttack = [{emo:['Froh'],tag:['Viel Bildschirm']},{emo:['Froh'],tag:[]}];
const emotions = rows(['Angespannt','Aufgeregt','Froh'],withAttack,withoutAttack,e=>e.emo);
const tense = emotions.find(r=>r.l==='Angespannt');
assert.equal(tense.countA,2);
assert.equal(tense.countB,0);
assert.equal(tense.a,66.7);
assert.equal(tense.b,0);
assert.equal(tense.delta,66.7);
assert.ok(tense.t.includes('+66.7 PP'));
const happy = emotions.find(r=>r.l==='Froh');
assert.equal(happy.a,33.3);
assert.equal(happy.b,100);
assert.equal(happy.delta,-66.7);

const factors = rows(['Viel Bildschirm','Konflikt','Wetterwechsel'],withAttack,withoutAttack,e=>e.tag);
assert.equal(factors.length,2,'not recorded tags omitted');
assert.equal(factors.find(r=>r.l==='Viel Bildschirm').a,33.3);
assert.equal(factors.find(r=>r.l==='Viel Bildschirm').b,50);
assert.deepEqual(Array.from(rows(['Angespannt'],[],[],e=>e.emo)),[],'no recorded day means no graph');
assert.ok(!main.includes("card('Gefühle im Vergleich'"),'legacy comparison chart removed');
assert.ok(!main.includes('<h2>Tagesfaktoren im Vergleich</h2>'),'legacy factor chart removed');
assert.ok(main.includes("categoryTable('Emotionen',G.emo"),'new category comparison retained');
assert.ok(main.includes("categoryTable('Tagesfaktoren',G.tag"),'new factor comparison retained');
console.log('FactorAnalysisTest: 12 checks passed');

// Print matrix regression: full width fits A4 landscape and triggers wrap inside the last cell.
const printCss = fs.readFileSync(path.join(__dirname,'../css/style.css'),'utf8');
const matrixWidths = main.match(/const widths=\[8,8,10,\.\.\.Array\(short\.length\)\.fill\(5\),\.\.\.Array\(5\)\.fill\(6\),34,18,16,32,(\d+)\]/);
assert.ok(matrixWidths,'monthly print matrix widths declared');
assert.equal(8+8+10+13*5+5*6+34+18+16+Number(matrixWidths[1])+32,272,'print columns must fit 272mm');
assert.ok(main.includes('class="kst-matrix-onset"'),'trigger cells have a dedicated class');
assert.ok(printCss.includes('td.kst-matrix-onset'),'trigger print CSS exists');
assert.ok(printCss.includes('overflow-wrap:anywhere!important'),'long trigger words may wrap');
assert.ok(main.includes('<th>Mögliche Auslöser</th><th>Allgemein</th>'),'PDF headings use desired order');
assert.ok(main.includes("'<td class=\"kst-matrix-onset\">'+esc(causes.join(', '))+'</td><td>'+esc(text.slice(0,140))+'</td></tr>'"),'PDF cells match heading order');
console.log('PrintMatrix: 7 static regression checks passed');
