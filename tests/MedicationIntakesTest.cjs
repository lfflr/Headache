/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=__dirname+'/../',main=fs.readFileSync(root+'js/main.js','utf8');
const nodes=new Map(),$=key=>{if(!nodes.has(key))nodes.set(key,{value:'',innerHTML:'',children:[],appendChild(n){this.children.push(n)},addEventListener(n,fn){this[n]=fn}});return nodes.get(key)};
const ctx={window:{},db:{attacks:[]},$,Date,MEDS:[],EFF:{g:'Gut',m:'Mittel',s:'Schlecht'},confirm:()=>true,document:{createElement:()=>({setAttribute(name,value){this[name]=value}})},toast:()=>{}};
const chipBox=$('#c-med');Object.defineProperty(chipBox,'innerHTML',{get(){return this._html||''},set(value){this._html=value;this.children=[]}});
vm.createContext(ctx);for(const f of ['helpers','medication-analysis','medication-dose-suggestion','entry-drafts'])vm.runInContext(fs.readFileSync(root+'js/'+f+'.js','utf8'),ctx);
Object.assign(ctx,ctx.window.KSTUtils);ctx.attackDraft=ctx.window.KSTEntryDrafts.createAttack();
vm.runInContext(main.slice(main.indexOf('function medicationNow(){'),main.indexOf('let attackSaving=')),ctx);
const legacy={n:'Alt',c:2,e:'g'};ctx.attackDraft.edit({id:'a',orte:[],sym:[],onset:[],meds:[legacy]});ctx.drawMeds();
assert.equal(ctx.attackDraft.value.meds[0].intakes,undefined,'no manufactured historical timestamps');
const click=dataset=>$('#medRows').onclick({target:{closest:()=>({dataset})}});
click({mi:'0',addIntake:'1'});let m=ctx.attackDraft.value.meds[0];assert.equal(m.c,3);assert.equal(m.intakes.length,1);assert.equal(m.e,'g');assert.equal(m.intakes[0].e,'');
$('#medRows').change({target:{dataset:{mi:'0',intake:'0',doseTime:'1'},value:'2026-11-15T23:30'}});
click({mi:'0',intake:'0',doseEffect:'s'});
click({mi:'0',addIntake:'1'});m.intakes[1].at='2026-11-16T00:30';m.intakes[1].e='g';
assert.deepEqual(Array.from(ctx.medicationEffects(m)),['g','s','g']);
assert.equal(legacy.c,2);assert.equal(legacy.intakes,undefined,'draft stays detached');
ctx.confirm=()=>false;click({mi:'0',intake:'0',removeIntake:'1'});assert.equal(m.c,4);assert.equal(m.intakes.length,2,'cancelled removal retains time and effect');
ctx.confirm=()=>true;click({mi:'0',intake:'0',removeIntake:'1'});assert.equal(m.c,3);assert.equal(m.intakes[0].at,'2026-11-16T00:30');assert.equal(m.e,'g');
const roundtrip=JSON.parse(JSON.stringify(ctx.attackDraft.value));assert.equal(roundtrip.meds[0].intakes[0].e,'g');
ctx.confirm=()=>false;click({mi:'0',d:'-1'});assert.equal(m.c,3,'legacy decrement needs confirmation');
const fresh=ctx.newMedication('Neu');assert.equal(fresh.c,1);assert.equal(fresh.e,'');assert.equal(fresh.intakes.length,1);assert.match(fresh.intakes[0].at,/^\d{4}-\d\d-\d\dT\d\d:\d\d$/);
for(const [name,group] of [['IBU 400','nonopioid'],['IBU 600','nonopioid'],['Imigran','triptan'],['Paracetamol','nonopioid'],['Novaminsulfon (Metamizol)','nonopioid'],['Domperidon','other'],['Aspirin Complex','nonopioid'],['IBU 400 unbekannte Kombination','unknown']]){
 assert.equal(ctx.newMedication(name).group,group,'reviewed default only for exact new catalogue selection: '+name);
 assert.equal(ctx.window.KSTMedication.groupOf({n:name,c:1,e:''}),group,'reviewed names are classified for existing entries without mutating them');
}
assert.equal(legacy.group,undefined,'new catalogue defaults do not backfill saved data');
assert.ok(ctx.window.KSTMedication.presets.some(p=>p.n==='Metamizol'));
console.log('Medication intakes: independent effects, legacy preservation, midnight, draft isolation, confirmed removal and JSON passed');

assert.ok($('#medRows').innerHTML.includes('data-med-group'),'unknown names have an editable group selector');
assert.ok($('#medRows').innerHTML.includes('aria-label="Wirkstoffgruppe Alt"'),'manual button group remains labelled');
click({mi:'0',medGroupChoice:'triptan'});
assert.equal(m.group,'triptan','manual selection for unknown names is retained');

click({mi:'0',intake:'0',doseEffect:'g'});assert.equal(m.intakes[0].e,'','repeat click clears a dose rating to unassessed');
click({mi:'0',intake:'0',doseEffect:'m'});assert.equal(m.intakes[0].e,'m');assert.equal(m.e,'g','dose rating never overwrites historical total');
ctx.confirm=()=>false;click({mi:'0',lessIntake:'1'});assert.equal(m.c,3);assert.equal(m.intakes.length,1);
ctx.confirm=()=>true;click({mi:'0',lessIntake:'1'});assert.equal(m.c,2);assert.equal(m.intakes.length,0);assert.equal(m.e,'g');
assert.ok($('#medRows').innerHTML.includes('data-less-intake="1"'));
assert.ok($('#medRows').innerHTML.includes('data-add-intake="1"'));
ctx.attackDraft.edit({id:'timed',orte:[],sym:[],onset:[],meds:[fresh]});ctx.drawMeds();
assert.ok($('#medRows').innerHTML.includes('role="group"'));
assert.ok($('#medRows').innerHTML.includes('data-dose-effect="g"'));
assert.ok(!/<select[^>]*data-dose-effect/.test($('#medRows').innerHTML),'dose effects are direct buttons');
click({mi:'0',lessIntake:'1'});assert.equal(ctx.attackDraft.value.meds.length,0,'last remaining dose removed only after confirmation');

ctx.attackDraft.edit({id:'known',orte:[],sym:[],onset:[],meds:[ctx.newMedication('IBU 400')]});ctx.drawMeds();
assert.ok(!$('#medRows').innerHTML.includes('data-med-group'),'known medicine group stays automatic and read only');
click({mi:'0',medGroupChoice:'opioid'});
assert.equal(ctx.attackDraft.value.meds[0].group,'nonopioid','unknown-only manual handler cannot override known classification');

ctx.confirm=()=>true;
ctx.MEDS=['IBU 400','IBU 600','Ibuprofen','Imigran','Sumatriptan','Novalgin','Metamizol'];
const originalAliases={id:'aliases',orte:[],sym:[],onset:[],meds:[{n:'IBU 400',c:1,e:'g'},{n:'IBU 600',c:1,e:'s'},{n:'Imigran',c:1,e:''},{n:'Sumatriptan',c:1,e:'m'},{n:'Novalgin',c:1,e:''}]};
ctx.attackDraft.edit(originalAliases);const aliasSnapshot=JSON.stringify(ctx.attackDraft.value);ctx.drawMeds();
assert.equal(chipBox.children.filter(b=>b.textContent==='Ibuprofen (IBU)').length,1);
assert.equal(chipBox.children.filter(b=>b.textContent==='Sumatriptan (Imigran)').length,1);
assert.equal(chipBox.children.filter(b=>b.textContent.startsWith('Metamizol')).length,1);
assert.ok(!chipBox.children.some(b=>b.textContent==='IBU 400'||b.textContent==='IBU 600'||b.textContent==='Imigran'||b.textContent==='Novalgin'));
chipBox.children.find(b=>b.textContent==='Sumatriptan (Imigran)').onclick();
assert.equal(JSON.stringify(ctx.attackDraft.value),aliasSnapshot,'clicking an already-selected ingredient never merges or deletes historical doses');
assert.equal(originalAliases.meds[0].e,'g');
$('#medFree').value='Imigran';ctx.addFree();assert.equal(ctx.attackDraft.value.meds.length,5,'adding an unqualified alias cannot duplicate an ingredient');
$('#medFree').value='Ibuprofen 800 mg';ctx.addFree();assert.equal(ctx.attackDraft.value.meds.length,6,'explicit strength in free text must not be silently discarded');

ctx.attackDraft.edit({id:'dose',orte:[],sym:[],onset:[],meds:[{n:'Ibuprofen',c:2,e:'',intakes:[{at:'2026-11-15T10:00',e:'',dose:'400 mg',route:'oral'},{at:'2026-11-15T15:00',e:'',dose:'600 mg',route:'oral'}]}]});ctx.drawMeds();
$('#medRows').change({target:{dataset:{mi:'0',intake:'1',doseAmount:'1'},value:'800 mg'}});
assert.equal(ctx.attackDraft.value.meds[0].intakes[0].dose,'400 mg','editing another intake preserves prior dose');
assert.equal(ctx.attackDraft.value.meds[0].intakes[1].dose,'800 mg');
assert.ok($('#medRows').innerHTML.includes('data-dose-route'));
