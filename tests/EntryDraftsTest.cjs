/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const read=p=>fs.readFileSync(__dirname+'/../'+p,'utf8');
const main=read('js/main.js');
const plain=value=>JSON.parse(JSON.stringify(value));
function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}

function moduleTests(){
 const ctx={window:{}};vm.runInNewContext(read('js/entry-drafts.js'),ctx);
 const {createDay,createAttack}=ctx.window.KSTEntryDrafts;
 assert.ok(Object.isFrozen(ctx.window.KSTEntryDrafts));
 const day=createDay(),otherDay=createDay();
 assert.ok(Object.isFrozen(day));assert.equal(day.date,null);assert.equal(day.value,null);
 const source=freeze({stress:0,stressSetDaily:true,imp:['Arztbesuch'],emo:['Ruhig'],healthFlags:['Krank'],
  garmin:{sleep:6,stress:12},parts:{m:{stress:0,stressSet:true}},note:'original',extra:{keep:true}});
 const history=freeze({sleep:8,stress:0,lightSleepSeconds:0});
 day.select('2026-11-16',source,history);
 assert.equal(day.date,'2026-11-16');assert.equal(day.value.stress,0);
 assert.equal(day.value.garmin.stress,0);assert.equal(day.value.garmin.sleep,8);
 assert.equal(day.value.garmin.restingHr,null);assert.equal(day.value.garmin.lightSleepSeconds,0);
 day.value.note='draft';day.value.imp.push('Notaufnahme');day.value.parts.m.stress=9;
 assert.equal(source.note,'original');assert.equal(source.imp.length,1);assert.equal(source.parts.m.stress,0);
 const snapshot=day.snapshot();day.value.note='later';day.value.parts.m.stress=4;
 assert.deepEqual(plain(snapshot.garmin),{sleep:6,stress:12},
  'saving an unrelated day note must not persist overlaid Garmin history');
 // An intentional manual Garmin edit can still be saved independently.
 day.value.garmin.sleep=5;day.value.garmin.source='manual';
 assert.deepEqual(plain(day.snapshot().garmin),{sleep:5,stress:12},
  'only the deliberately changed Garmin field is saved in the day row');
 // Explicit Garmin imports update history, not the same fields in the day payload.
 day.applyHistory({sleep:9,stress:0,lightSleepSeconds:1800,source:'garmin-personal-api'});
 assert.equal(day.value.garmin.sleep,9,'new Garmin history appears immediately');
 assert.deepEqual(plain(day.snapshot().garmin),{sleep:6,stress:12},
  'imported readings are not duplicated into hda_days by a day snapshot');

 assert.equal(snapshot.note,'draft');assert.equal(snapshot.parts.m.stress,9,'queued copy stays detached from later edits');
 snapshot.extra.keep=false;assert.equal(day.value.extra.keep,true);
 const prior=day.value;day.select('2026-11-15',{mood:4,parts:[],stress:null});
 assert.notEqual(day.value,prior);assert.equal(day.value.mood,4);assert.equal(day.value.stress,null);
 assert.deepEqual(plain(day.value.parts),{});assert.deepEqual(plain(day.value.imp),[]);
 assert.deepEqual(plain(day.value.healthFlags),[]);assert.equal(day.value.garmin.stress,null);
 assert.equal(otherDay.value,null,'instances have separate selections');

 const attack=createAttack(),otherAttack=createAttack();
 assert.ok(Object.isFrozen(attack));assert.equal(attack.id,null);
 attack.value.meds.push({n:'synthetic',c:1,e:''});assert.equal(otherAttack.value.meds.length,0);
 const original=freeze({id:'a',orte:['Stirn'],sym:[],onset:[],meds:[{n:'synthetic',c:2,e:'g'}],
  characters:['Dumpf'],painProgress:[{at:'2026-11-16T10:30',pain:0}],endedAt:'2026-11-16T11:00'});
 attack.edit(original);attack.value.meds[0].c=3;attack.value.painProgress[0].pain=8;
 assert.equal(original.meds[0].c,2);assert.equal(original.painProgress[0].pain,0);
 assert.equal(attack.id,'a');assert.equal(attack.value.endedAt,original.endedAt);
 const edited=attack.value;attack.reset();assert.equal(attack.id,null);assert.notEqual(attack.value,edited);
 assert.deepEqual(plain(attack.value),{orte:[],sym:[],onset:[],meds:[],characters:[],painProgress:[],endedAt:null,phases:[],functionalImpact:null});
 attack.edit({id:0,orte:[],sym:[],onset:[],meds:[]});
 assert.equal(attack.id,0,'do not reinterpret IDs');assert.equal(attack.value.endedAt,null);
 assert.deepEqual(plain(attack.value.characters),[]);assert.deepEqual(plain(attack.value.painProgress),[]);
}

class Node {
 constructor(){this.value='';this.textContent='';this.innerHTML='';this.hidden=false;this.disabled=false;this.children=[];this.handlers={};this.classList={toggle(){}};}
 appendChild(node){this.children.push(node)}
 addEventListener(name,fn){this.handlers[name]=fn}
 setAttribute(name,value){this[name]=value}
 scrollIntoView(){}
 focus(){this.focused=true}
}
async function attackFormTests(){
 const nodes=new Map(),writes=[],toasts=[];
 const $=id=>{if(!nodes.has(id)){const node=new Node();node.id=id.slice(1);nodes.set(id,node);}return nodes.get(id)};
 class FixedDate extends Date {constructor(...args){super(...(args.length?args:['2026-11-16T12:00:00Z']))}static now(){return 1794830400000}}
 let hydrate=true,saveResult=true,scrolls=0;const timers=[];
 const ctx=vm.createContext({window:{t:require('./save-queue.test.cjs').translate},$,document:{createElement:()=>new Node(),querySelectorAll:()=>[...nodes.values()].filter(n=>n.id!=='newA'&&n.id!=='ongoingA'&&n.id!=='cancelAttackTop')},Date:FixedDate,
  db:{attacks:[]},fullSnapshotLoaded:true,partialAttackList:null,
  medList:()=>{},impLoad:()=>{},alist:()=>{},nf:String,attackView:()=>({sorted:ctx.db.attacks.slice().sort((a,b)=>b.start.localeCompare(a.start))}),
  toast:message=>toasts.push(message),requestAnimationFrame:fn=>fn(),setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length},clearTimeout:id=>{if(timers[id-1])timers[id-1].cancelled=true},
  berlinToday:()=> '2026-11-16',addD:(d,n)=>{const value=new Date(d+'T12:00:00Z');value.setUTCDate(value.getUTCDate()+n);return value.toISOString().slice(0,10)},
  ensureFullSnapshot:async()=>hydrate,saves:{saveEntry:async(...args)=>{writes.push({args,attacks:plain(ctx.db.attacks)});return saveResult}},persist:()=>{}});
 const run=code=>vm.runInContext(code,ctx);
 for(const file of ['helpers','clinical-details','medication-analysis','entry-drafts','attack-progress-validation'])run(read('js/'+file+'.js'));
 Object.assign(ctx,ctx.window.KSTUtils);
 run(main.slice(main.indexOf('const G='),main.indexOf('const $=')));
 run(main.slice(main.indexOf('function chips('),main.indexOf('/* Heute */')));
 run(main.slice(main.indexOf('const MEDS='),main.indexOf('let partialAttackList=')));
 run(main.slice(main.indexOf('const editable='),main.indexOf('function normalize(')));
 run(main.slice(main.indexOf('const {canEnd,progressValid}='),main.indexOf('function alist(){')));
 run(main.slice(main.indexOf("$('#pain').oninput"),main.indexOf('let impArr=[];')));
 const attack=freeze({id:'editable',start:'2026-11-16T10:00',hours:1,pain:0,onset:[],orte:['Stirn'],sym:[],
  meds:[{n:'synthetic',c:1,e:'g'}],characters:['Dumpf'],painProgress:[{at:'2026-11-16T10:30',pain:0}],endedAt:'2026-11-16T11:00',onsetNote:'unchanged',phases:[{phase:'prodrome',at:null,symptoms:['Müdigkeit']}],functionalImpact:2});
 ctx.db.attacks=[attack];
 run('resetA(false)');assert.equal($('#aform').hidden,true);
 assert.equal($('#cancelAttackTop').hidden,true);
 $('#newA').onclick();assert.equal($('#cancelAttackTop').hidden,false,'new draft can be cancelled at top');
 assert.equal($('#st').focused,true,'new attack focuses the start field');
 assert.equal($('#aTitle').textContent,'Neue Attacke');
 const beforeCancel=plain(ctx.db.attacks);$('#onsetNote').value='unsaved new draft';
 $('#cancelA').onclick();assert.equal($('#aform').hidden,true);assert.equal($('#cancelAttackTop').hidden,true);
 assert.deepEqual(plain(ctx.db.attacks),beforeCancel,'cancel does not mutate saved records');
 run('startEdit("editable")');assert.equal($('#cancelAttackTop').hidden,false,'edit exposes top cancel');
 $('#onsetNote').value='unsaved edit';$('#cancelAttackTop').onclick();
 assert.equal($('#aform').hidden,true);assert.deepEqual(plain(ctx.db.attacks),beforeCancel);

 run('resetA()');assert.equal($('#aform').hidden,false);
 run('startEdit("editable")');assert.equal($('#aform').hidden,false);
 assert.equal($('#hrsv').textContent,'1 Std. (berechnet, bearbeitbar)');
 const translate=ctx.window.t;
 ctx.window.t=(app,message,params)=>translate(app,({
  'Attacke bearbeiten':'Edit attack','Speichern':'Save','{hours} Std. (berechnet, bearbeitbar)':'Calculated: {hours} h',
 })[message]??message,params);
 run('startEdit("editable")');
 assert.equal($('#aTitle').textContent,'Edit attack');
 assert.equal($('#hrsv').textContent,'Calculated: 1 h');
 ctx.window.t=translate;
 assert.equal($('.kst-pain-progress').hidden,true,'ended attack hides pain progress');
 assert.equal($('.kst-pain-progress').open,false);
 ctx.db.attacks.push({...attack,id:'ongoing',endedAt:null});
 run('startEdit("ongoing")');
 assert.equal($('.kst-pain-progress').hidden,false,'running attack shows pain progress');
 assert.equal($('.kst-pain-progress').open,true);
 ctx.db.attacks.pop();
 run('startEdit("editable")');
 assert.match($('#medRows').innerHTML,/data-e="g" aria-pressed="true"/);
 assert.match($('#medRows').innerHTML,/data-e="m" aria-pressed="false"/);
 assert.equal(writes.length,0,'opening a form does not persist');
 assert.equal($('#pain').value,0);assert.equal($('#hrs').disabled,false);assert.equal($('#hrs').type,'number');
 run('attackDraft.value.meds[0].c=2;attackDraft.value.painProgress[0].pain=4');
 assert.equal(attack.meds[0].c,1);assert.equal(attack.painProgress[0].pain,0);
 $('#cancelA').onclick();assert.equal(run('attackDraft.id'),null);assert.equal($('#aform').hidden,true);assert.equal($('.kst-pain-progress').open,false);
 assert.equal(writes.length,0);assert.equal(ctx.db.attacks[0],attack,'cancel leaves stored attack unchanged');
 run('startEdit("editable")');assert.equal(run('attackDraft.value.meds[0].c'),1,'reopening reads stored data');
 const onsetBox=$('#c-onset');
 const fatigue=onsetBox.children.filter(b=>b.textContent==='Müdigkeit').at(-1);
 assert.ok(fatigue,'legacy phase symptom is represented in the existing section');
 fatigue.onclick();assert.equal(run('attackDraft.value.phases.length'),0,'shared chip removes the legacy observation');
 $('#cancelA').onclick();run('startEdit("editable")');
 assert.equal(run('attackDraft.value.phases[0].symptoms[0]'),'Müdigkeit','cancel restores the original clinical observation');

 // The real compact button handler uses one nullable level and preserves the saved source.
 for(const level of [1,2,3,4]){
  const box=$('#functionalImpact');box.children.slice(-4)[level-1].onclick();
  assert.equal(run('attackDraft.value.functionalImpact'),level);
 }
 $('#functionalImpact').children.slice(-4)[3].onclick();assert.equal(run('attackDraft.value.functionalImpact'),null,'second click clears the optional level');
 assert.equal(attack.functionalImpact,2,'button changes only the detached draft');
 $('#cancelA').onclick();run('startEdit("editable")');assert.equal(run('attackDraft.value.functionalImpact'),2,'cancel restores the saved level');
 $('#onsetNote').value=' edited ';$('#pain').value='0';
 await $('#addA').onclick();
 assert.equal(writes.length,1);assert.deepEqual(writes[0].args,['attacks','editable']);
 assert.equal(writes[0].attacks.length,1);assert.equal(ctx.db.attacks[0].onsetNote,'edited');
 assert.equal(ctx.db.attacks[0].pain,0);assert.equal(ctx.db.attacks[0].hours,1);
 assert.deepEqual(plain(ctx.db.attacks[0].phases),plain(attack.phases));assert.equal(ctx.db.attacks[0].functionalImpact,2,'manual save preserves clinical fields');
 assert.equal(ctx.db.attacks[0].endedAt,attack.endedAt);assert.equal(run('attackDraft.id'),null);
 run('startEdit("editable")');assert.equal($('#onsetNote').value,'edited','saved attack reopens');
 $('#cancelA').onclick();run('attackDraft.value.meds.push({n:"fresh",c:1,e:""})');
 assert.equal(ctx.db.attacks[0].meds.length,1,'new form does not retain arrays from saved attack');
 const old={...plain(attack),id:'locked',start:'2026-11-12T10:00'};ctx.db.attacks.push(old);
 run('startEdit("locked")');
 assert.equal($('#aTitle').focused,true,'read-only attack focuses its heading');
 assert.equal(run('attackDraft.id'),'locked','historical attacks remain readable');
 assert.equal($('#attackLockNotice').hidden,false);assert.equal($('#hrs').disabled,true);
 run('startEdit("editable")');ctx.db.attacks[0].start='2026-11-12T10:00';
 await $('#addA').onclick();assert.equal(writes.length,1,'save rechecks stored attack lock');
 assert.equal(run('attackDraft.id'),'editable','locking preserves the open draft');assert.ok(toasts.includes('Diese Attacke ist gesperrt'));
 run('resetA()');const recentStart=$('#st').value;$('#pain').value='0';
 hydrate=false;await $('#addA').onclick();assert.equal(writes.length,1,'failed hydration prevents a write');
 hydrate=true;await $('#addA').onclick();
 assert.equal(writes.length,2);assert.equal(ctx.db.attacks.length,3,'new attack appended once');
 assert.equal($('#newA').disabled,true,'new entry disabled during cooldown');assert.equal($('#aform').hidden,true,'successful save closes the form during cooldown too');assert.equal($('#attackSaveNotice').hidden,false);
 assert.equal($('#cancelAttackTop').hidden,true,'success closes top cancellation action');
 const oldNotice=timers.filter(t=>t.ms===12000).at(-1);assert.ok(oldNotice,'notice gets a twelve-second expiry');
 oldNotice.fn();assert.equal($('#attackSaveNotice').hidden,true,'notice expires without another edit');
 run('showAttackNotice("first")');const staleNotice=timers.at(-1);run('showAttackNotice("second")');
 staleNotice.fn();assert.equal($('#attackSaveNotice').hidden,false,'older timeout cannot hide newer confirmation');
 timers.at(-1).fn();assert.equal($('#attackSaveNotice').hidden,true);

 const afterCreate=writes.length;
 run('resetA()');$('#st').value=recentStart.slice(0,-2)+'59';
 await $('#addA').onclick();assert.equal(writes.length,afterCreate,'new attack within one hour never reaches save transport');
 assert.equal(ctx.db.attacks.length,3);assert.equal(run('attackDraft.id'),null,'refused draft is not assigned an existing ID');
 assert.ok(toasts.some(message=>message.includes('mindestens eine Stunde')));
 const added=ctx.db.attacks[2];assert.equal(added.pain,0);assert.equal(added.endedAt,null);
 assert.equal(added.painProgress.length,0);assert.notEqual(added.id,'editable');
 assert.equal($('#addA').onclick,$('#progressSave').onclick,'both buttons share the same handler');
 $('#t-a').scrollIntoView=()=>scrolls++;
 // Correct an ended attack without weakening timestamp/progress validation.
 ctx.db.attacks[0]=plain(attack);run('startEdit("editable")');
 $('#hrs').value='1.5';$('#hrs').oninput();
 await $('#progressSave').onclick();
 assert.equal(ctx.db.attacks[0].endedAt,'2026-11-16T11:30');
 assert.equal(ctx.db.attacks[0].hours,1.5);assert.equal(scrolls,1);
 run('startEdit("editable")');$('#hrs').value='0.25';$('#hrs').oninput();
 const beforeInvalid=writes.length;
 await $('#progressSave').onclick();assert.equal(writes.length,beforeInvalid,'cannot move end before pain point');
 assert.equal(scrolls,1);assert.equal(run('attackDraft.id'),'editable');
 // Server refusal keeps the form and ID, and never reports success or scrolls.
 $('#hrs').value='1.5';$('#hrs').oninput();$('#onsetNote').value='keep after refusal';saveResult=false;
 await $('#addA').onclick();assert.equal(run('attackDraft.id'),'editable');
 assert.equal($('#onsetNote').value,'keep after refusal');assert.equal(scrolls,1);
 const length=ctx.db.attacks.length;saveResult=true;await $('#progressSave').onclick();
 assert.equal(ctx.db.attacks.length,length,'retry must not duplicate the attack');assert.equal(scrolls,2);
 // Repeated clicks while awaiting an acknowledgement produce a single write.
 run('startEdit("editable")');let ack;ctx.saves.saveEntry=()=>new Promise(resolve=>ack=resolve);
 const saving=$('#addA').onclick();await Promise.resolve();
 const simultaneous=$('#progressSave').onclick();await simultaneous;
 assert.equal(run('attackSaving'),true);assert.equal($('#cancelAttackTop').disabled,true,'cannot discard an in-flight write');ack(true);await saving;assert.equal(scrolls,3);
 ctx.fullSnapshotLoaded=false;ctx.partialAttackList=Array.from({length:10},(_,i)=>({...plain(attack),id:'ended'+i}));
 ctx.partialAttackTotal=11;ctx.flushBeforeRead=async()=>true;
 const reads=[];ctx.api=async route=>{reads.push(route);return {ok:true,j:{offset:10,total:11,_revision:ctx.db._revision,items:[{...plain(attack),id:'ongoing-hidden',endedAt:null}]}}};
 await run('loadOngoing()');assert.deepEqual(reads,['attacks/page/10']);
 assert.equal(run('ongoingAttack().id'),'ongoing-hidden','unfinished attack beyond page 1 is found without full history');
 ctx.partialAttackList=[{...plain(attack),start:'2026-11-01T10:00'}];reads.length=0;
 await run('loadOngoing()');assert.equal(reads.length,0,'scanning stops outside the edit window');
 assert.equal($('#ongoingA').disabled,true);


}

(async()=>{moduleTests();await attackFormTests();console.log('EntryDraftsTest: detached day/attack state, defaults, null/zero, reset/cancel/reopen, actual attack save and lock/hydration guards passed')})().catch(error=>{console.error(error);process.exitCode=1});
