/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,{value:'',innerHTML:'',textContent:''});return nodes.get(id)};
const ctx={window:{}};vm.createContext(ctx);
for(const file of ['helpers','daily-medication','backup-import','medication-analysis'])vm.runInContext(fs.readFileSync(__dirname+'/../js/'+file+'.js','utf8'),ctx);
const M=ctx.window.KSTDailyMedication;let day={},saved=0,allowed=true,confirmed=false;
const view=M.create({$,getCurrentDay:()=>day,onChange:()=>saved++,canEdit:()=>allowed,confirm:()=>confirmed});
view.fill();assert.equal(saved,0);assert.equal(day.dailyMedications,undefined,'opening never invents an intake');
$('#dailyMedicationName').value='Beispiel';$('#dailyMedicationDose').value='eigene Dosis';$('#dailyMedicationPurpose').value='prophylaxis';
$('#dailyMedicationAdd').onclick();assert.equal(saved,1);assert.equal(day.dailyMedications.length,1);assert.equal(day.dailyMedications[0].purpose,'prophylaxis');
assert.equal(Object.hasOwn(day.dailyMedications[0],'at'),false,'no manufactured timestamp');
const first=day;day={};view.fill();assert.equal(day.dailyMedications,undefined,'date changes never copy previous intakes');
allowed=false;$('#dailyMedicationName').value='Nicht speichern';$('#dailyMedicationAdd').onclick();assert.equal(day.dailyMedications,undefined);assert.equal(saved,1,'locked day cannot add');
day=first;allowed=true;const event={target:{closest:()=>({dataset:{dailyRemove:'0'}})}};
$('#dailyMedicationRows').onclick(event);assert.equal(day.dailyMedications.length,1,'cancelled removal preserved');
const exported=JSON.parse(JSON.stringify({days:{'2026-11-16':day},attacks:[]}));
const plan=ctx.window.KstBackupImport.plan(exported,{days:{},attacks:[]});
assert.deepEqual(JSON.parse(JSON.stringify(plan.next.days['2026-11-16'].dailyMedications)),exported.days['2026-11-16'].dailyMedications);
assert.ok(M.history(exported.days,'2026-11-01','2026-11-30').includes('eigene Dosis'));
assert.ok(!M.history(exported.days,'2026-10-01','2026-10-31').includes('eigene Dosis'));
assert.ok(!M.history({'2026-11-16':{dailyMedications:[{n:'<script>',dose:'<b>',purpose:'regular'}]}},'2026-11-01','2026-11-30').includes('<script>'));
assert.equal(ctx.window.KSTMedication.summarize(ctx.window.KSTMedication.collect(exported.attacks),'2026-11-01','2026-11-30').acute,0,'daily prophylaxis never enters acute medication accounting');
confirmed=true;$('#dailyMedicationRows').onclick(event);assert.equal(day.dailyMedications.length,0);assert.equal(saved,2);
assert.equal(M.valid([{n:'Test',dose:'',purpose:'regular'}]),true);
for(const bad of [null,[{n:'',dose:'',purpose:'regular'}],[{n:'Test',dose:'',purpose:'acute'}]])assert.equal(M.valid(bad),false);
console.log('Daily medication: actual intake, no invented times, date isolation, locks, cancellation, JSON, escaping and separate accounting passed');
