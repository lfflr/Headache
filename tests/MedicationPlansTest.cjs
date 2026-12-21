/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const box={window:{}};for(const file of ['helpers','medication-plans'])vm.runInNewContext(fs.readFileSync(__dirname+'/../js/'+file+'.js','utf8'),box);
const P=box.window.KSTMedicationPlans;
const first={id:'plan-1',n:'Beispielpräparat',morning:'25 mg',noon:'',evening:'50 mg',frequency:'daily',weekdays:[],purpose:'prophylaxis',active:true,recordedAt:'2026-11-15T10:00:00.000Z'};
const next={...first,morning:'50 mg',recordedAt:'2026-11-16T10:00:00.000Z'};
const days={'2026-11-16':{medicationPlanChanges:[next]},'2026-11-15':{medicationPlanChanges:[first]}};
const before=JSON.stringify(days);
assert.equal(P.valid([first,next]),true);
assert.equal(P.activeAt(days,'2026-11-14').length,0);
assert.equal(P.activeAt(days,'2026-11-15')[0].morning,'25 mg');
assert.equal(P.activeAt(days,'2026-12-31')[0].morning,'50 mg','plan continues without manufacturing day records');
assert.equal(P.activeAt(days,'2026-11-15')[0].morning,'25 mg','later dose change never rewrites previous plan');
assert.ok(P.history(days).includes('Dosierung geändert'));
assert.equal(JSON.stringify(days),before,'reading plans creates no intakes or days');
const weekly={...next,frequency:'weekly',weekdays:[1,4]};
assert.equal(P.scheduled(weekly,'2026-11-16'),true);
assert.equal(P.scheduled(weekly,'2026-11-17'),false);
assert.equal(P.scheduled({...weekly,weekdays:[0]},'2026-10-25'),true,'Sunday across DST');
days['2026-11-17']={medicationPlanChanges:[{...next,active:false}]};
assert.equal(P.activeAt(days,'2026-11-17').length,0);
assert.equal(P.activeAt(days,'2026-11-16').length,1,'stopping preserves historical validity');
assert.equal(P.activeAt(JSON.parse(JSON.stringify(days)),'2026-11-16')[0].morning,'50 mg');
for(const invalid of [{...first,morning:'',evening:''},{...weekly,weekdays:[]},{...weekly,weekdays:[1,1]},{...first,active:1},{...first,extra:true}])assert.equal(P.valid([invalid]),false);
assert.ok(!P.history({'2026-11-15':{medicationPlanChanges:[{...first,n:'<script>'}]}}).includes('<script>'));
console.log('MedicationPlansTest: effective dates, weekly rhythm, dose versions, stop history, non-intakes and JSON roundtrip passed');

async function ui(){
 const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',innerHTML:'',open:false,hidden:false,disabled:false,addEventListener(type,fn){this[type]=fn}});return nodes.get(id)};
 let date='2026-11-15',day={},days={},saved=0,allowed=true;
 box.crypto={randomUUID:()=> 'new-plan'};box.window.confirm=()=>true;
 const view=P.create({$,getCurrentDay:()=>day,getAllDays:()=>days,getDate:()=>date,onChange:()=>{saved++;days[date]=JSON.parse(JSON.stringify(day))},canEdit:()=>allowed,ensureLoaded:async()=>true});
 $('#planName').value='Test';$('#plan-morning').value='25 mg';$('#plan-noon').value='';$('#plan-evening').value='';$('#planFrequency').value='daily';$('#planPurpose').value='regular';
 await $('#planSave').onclick();assert.equal(saved,1);assert.equal(days[date].medicationPlanChanges[0].morning,'25 mg');
 date='2026-11-16';day={};view.render();assert.ok($('#medicationPlanRows').innerHTML.includes('25 mg'));
 $('#medicationPlanRows').onclick({target:{closest:()=>({dataset:{planEdit:'new-plan'}})}});$('#plan-morning').value='50 mg';await $('#planSave').onclick();
 assert.equal(saved,2);assert.equal(days['2026-11-15'].medicationPlanChanges[0].morning,'25 mg');assert.ok($('#medicationPlanHistory').innerHTML.includes('Dosierung geändert'));
 $('#medicationPlanRows').onclick({target:{closest:()=>({dataset:{planStop:'new-plan'}})}});
 assert.equal(saved,3);assert.equal(P.activeAt(days,date).length,0);assert.equal(P.activeAt(days,'2026-11-15').length,1);
 allowed=false;await $('#planSave').onclick();assert.equal(saved,3,'locked day cannot change plans');
}
ui().catch(error=>{console.error(error);process.exitCode=1});
