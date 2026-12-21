/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx={window:{}};vm.createContext(ctx);
for(const file of ['helpers','clinical-details','entry-drafts','backup-import','attack-detail-renderers'])vm.runInContext(fs.readFileSync(__dirname+'/../js/'+file+'.js','utf8'),ctx);
const C=ctx.window.KSTClinical,esc=ctx.window.KSTUtils.esc,plain=v=>JSON.parse(JSON.stringify(v));
assert.equal(C.text({}),'');
const source={id:'clinical',start:'2026-11-15T10:00',hours:1,pain:4,orte:[],sym:['Konzentrationsstörungen'],onset:['Plötzlich'],meds:[],phases:[
 {phase:'prodrome',at:null,symptoms:['Müdigkeit','Nackenbeschwerden']},
 {phase:'aura',at:'2026-11-15T09:30',symptoms:['Sehstörungen']},
 {phase:'postdrome',at:null,symptoms:['Konzentrationsprobleme','Erschöpfung','Restbeschwerden']}
],functionalImpact:2};
const original=JSON.stringify(source),draft=ctx.window.KSTEntryDrafts.createAttack();draft.edit(source);
assert.deepEqual(plain(C.selection(draft.value,'onset')),['Plötzlich','Müdigkeit','Nackenbeschwerden']);
assert.deepEqual(plain(C.selection(draft.value,'sym')),['Konzentrationsstörungen','Sehstörungen','Müdigkeit/Erschöpfung','Restbeschwerden']);
assert.equal(JSON.stringify(source),original,'display never rewrites historical data');
C.applySelection(draft.value,'onset',C.selection(draft.value,'onset'));
C.applySelection(draft.value,'sym',C.selection(draft.value,'sym'));
assert.deepEqual(plain(draft.value.phases),source.phases,'unchanged phase symptoms and timestamps stay exact');
assert.deepEqual(plain(draft.value.sym),source.sym,'no duplicate copies into existing fields');
C.applySelection(draft.value,'sym',['Konzentrationsstörungen','Restbeschwerden','Sprachstörungen']);
assert.deepEqual(plain(draft.value.phases[1]),{phase:'aura',at:'2026-11-15T09:30',symptoms:[]},'removing an observation keeps its historical timestamp');
assert.deepEqual(plain(draft.value.phases[2].symptoms),['Konzentrationsprobleme','Restbeschwerden']);
assert.deepEqual(plain(draft.value.sym),['Konzentrationsstörungen','Sprachstörungen']);
C.applySelection(draft.value,'onset',['Plötzlich','Stimmungsschwankungen']);
assert.ok(!draft.value.phases.some(p=>p.phase==='prodrome'),'last symptom without time removes the empty phase');
assert.deepEqual(plain(draft.value.onset),['Plötzlich','Stimmungsschwankungen']);
assert.equal(JSON.stringify(source),original,'editing remains a detached draft');
draft.reset();assert.equal(draft.value.functionalImpact,null);assert.equal(draft.value.phases.length,0);
C.applySelection(draft.value,'sym',['Sehstörungen','Sehstörungen','Konzentrationsstörungen']);
assert.deepEqual(plain(draft.value.sym),['Sehstörungen','Konzentrationsstörungen']);assert.equal(draft.value.phases.length,0,'new observations do not invent a clinical phase');
C.applySelection(draft.value,'sym',[]);assert.equal(draft.value.sym.length,0);
for(const level of [null,1,2,3,4]){
 const attack={...source,functionalImpact:level};
 const plan=ctx.window.KstBackupImport.plan({days:{},attacks:[attack]},{days:{},attacks:[]});
 assert.deepEqual(plain(plan.next.attacks[0].phases),source.phases);assert.equal(plan.next.attacks[0].functionalImpact,level);
}
const views=ctx.window.KSTAttackDetailViews.create({esc,fdt:ctx.window.KSTUtils.fdt,nf:String,average:()=>({points:[]})});
assert.ok(views.onlineAttackDetails([source]).includes('Vorphase'),'historical phases remain readable');
assert.ok(C.summary({phases:[{phase:'aura',at:null,symptoms:['<script>']}],functionalImpact:1},esc).includes('&lt;script&gt;'));
const template=fs.readFileSync(__dirname+'/../templates/main.php','utf8');
assert.ok(!template.includes('id="clinicalDetails"'));assert.ok(!template.includes('id="clinicalRows"'));
assert.ok(template.includes('type="hidden" id="impD"'),'date follows attack start without another visible date field');
assert.ok(template.indexOf('id="functionalImpact"')>template.indexOf('id="impcard"'));
assert.ok(!template.includes('<select id="functionalImpact"'));
assert.ok(template.includes("p($l->t('Beeinträchtigungen'))"));
assert.ok(template.indexOf('id="functionalImpact"')<template.indexOf('id="c-imp"'));
console.log('Clinical integration: shared selection, legacy aliases and timestamps, no duplicate storage, deselection, detached cancellation, all impact levels and JSON roundtrip passed');
