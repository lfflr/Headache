/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';

// Exercise the extracted view together with the real fillDay/upd/lock functions.
// This is a synthetic DOM test, not a Nextcloud browser acceptance test.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const read=p=>fs.readFileSync(__dirname+'/../'+p,'utf8');
const main=read('js/main.js');

class Node {
 constructor(){this.children=[];this.attributes={};this.value='';this.hidden=false;this.disabled=false;this.className='';this._html='';this.textContent='';this.handlers={};}
 set value(value){this._value=String(value);}
 get value(){return this._value;}
 set innerHTML(value){this._html=value;this.children=[];}
 get innerHTML(){return this._html;}
 appendChild(child){this.children.push(child);}
 setAttribute(name,value){this.attributes[name]=value;}
 addEventListener(name,fn){this.handlers[name]=fn;}
 click(){if(!this.disabled)this.onclick?.();}
 get classList(){return {contains:name=>this.className.split(' ').includes(name),toggle:name=>{
  const names=new Set(this.className.split(' ').filter(Boolean));
  if(names.has(name))names.delete(name);else names.add(name);
  this.className=[...names].join(' ');
 }};}
}
const nodes=new Map();
const $=id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id);};
const calls=[];
const context=vm.createContext({window:{t:require('./save-queue.test.cjs').translate},$,document:{createElement:()=>new Node(),
 querySelectorAll:selector=>[...new Set(selector.split(',').flatMap(s=>$(s.trim().split(' ')[0]).children))]},
 db:{days:{},attacks:[],garminHistory:{}},fullSnapshotLoaded:true,ensureFullSnapshot:async()=>true,
 loadedDayKeys:new Set(),pendingDaySelection:null,calendarMonth:null,
 persist:(...args)=>calls.push(args),renderCalendar:()=>{},readStatusDone:()=>{},
 attackView:()=>{throw Error('day rendering must not read the attack index');},
 berlinToday:()=> '2026-11-15',addD:(date,n)=>{
  const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);
 },toast:()=>{}});
const run=code=>vm.runInContext(code,context);
for(const file of ['helpers','garmin-analysis','entry-drafts','diary-read-model','daily-medication','day-view'])run(read('js/'+file+'.js'));
Object.assign(context,context.window.KSTUtils);
run(main.match(/^const dayDraft=.*;$/m)[0]);
run(main.match(/^const daySaveStates=.*;$/m)[0]);
run(main.slice(main.indexOf('const G='),main.indexOf('const $=')));
run(main.slice(main.indexOf('const dflt='),main.indexOf('function copy(')));
run(main.slice(main.indexOf('function chips('),main.indexOf('/* Heute */')));
run(main.slice(main.indexOf('function renderDaySave('),main.indexOf('// Read the active draft')));
// Create the view before nf initializes, just as main.js does during startup.
run(main.slice(main.indexOf('// Read the active draft'),main.indexOf('function renderCalendar(')));
run(main.match(/^const nf=.*;$/m)[0]);

const first='2026-11-15',second='2026-11-14';
context.db.days[first]={wellbeing:'Normal',mood:3,healthFlags:['Krank'],sleep:7.5,
 emo:['Ruhig'],tag:['Rad'],imp:['Arztbesuch'],stress:0,stressSetDaily:true,parts:{},
 garmin:{sleep:6,stress:12,restingHr:60},mo:'<script>literal</script>',mi:'Mittag',ab:'Abend',note:'Notiz'};
context.db.garminHistory[first]={sleep:8,stress:0,lightSleepSeconds:0};
const initial=JSON.stringify(context.db);
run("fillDay('2026-11-15')");
assert.equal(JSON.stringify(context.db),initial,'rendering must not change stored records');
assert.equal(calls.length,0,'reading a day must not enqueue a save');
assert.equal($('#d').value,first);
const dayStatus=$('#daySaveStatus');
assert.equal(dayStatus.textContent,'','loading a day does not confirm a save');
run("daySaveStates.set('2026-11-15','pending');renderDaySave()");
assert.equal(dayStatus.textContent,'Ungespeicherte Änderungen');
run("daySaveStates.set('2026-11-15','saving');renderDaySave()");
assert.equal(dayStatus.textContent,'Speichert …');
run("daySaveStates.set('2026-11-15','saved');renderDaySave()");
assert.equal(dayStatus.textContent,'✓ Gespeichert');
run("pendingDaySelection='2026-11-14';renderDaySave()");
assert.equal(dayStatus.textContent,'','do not show the old day confirmation while switching days');
run("pendingDaySelection=null;daySaveStates.set('2026-11-15','failed');renderDaySave()");
assert.match(dayStatus.textContent,/Nicht gespeichert/);
run("daySaveStates.set('2026-11-15','locked');renderDaySave()");
assert.match(dayStatus.textContent,/Tag ist gesperrt/);
assert.equal($('#sleep').value,'7.5');
assert.equal($('#mo').value,'<script>literal</script>','free text remains an input value');
assert.equal($('#garminSleep').value,'8','history values retain existing display precedence');
assert.equal($('#garminStress').value,'0','zero remains distinct from missing');
assert.equal($('#moods').children.length,5);
assert.deepEqual($('#moods').children.map(n=>n.attributes['aria-pressed']),['false','false','true','false','false']);
assert.equal($('#wellbeingFlags').children[0].attributes['aria-pressed'],'true');
assert.equal($('#strv').textContent,'0 / 10');
assert.match($('#garminCompare').textContent,/Garmin 0\/100/);
assert.equal($('#garminDayDetails').hidden,false,'zero-duration detail counts as recorded');
assert.ok($('#c-emo').children.find(n=>n.textContent==='Ruhig').classList.contains('on'));
assert.equal($('#c-emo').children.find(n=>n.textContent==='Ruhig').attributes['aria-pressed'],'true');
assert.equal($('#c-emo').children.find(n=>n.textContent==='Froh').attributes['aria-pressed'],'false');
assert.ok($('#c-tag').children.find(n=>n.textContent==='Rad').classList.contains('on'));

$('#moods').children[0].click();
assert.equal(context.db.days[first].wellbeing,'Top');
assert.equal(context.db.days[first].mood,5);
assert.equal($('#moods').children[0].attributes['aria-pressed'],'true');
assert.deepEqual(calls.pop(),['days',first]);
assert.deepEqual([...context.db.days[first].imp],['Arztbesuch'],'existing impact entries survive a form edit');
$('#wellbeingFlags').children[1].click();
assert.deepEqual([...run('dayDraft.value.healthFlags')],['Krank','Verletzt']);
$('#wellbeingFlags').children[1].click();
assert.deepEqual([...run('dayDraft.value.healthFlags')],['Krank']);
$('#c-emo').children.find(n=>n.textContent==='Froh').click();
assert.ok(context.db.days[first].emo.includes('Froh'));
assert.equal($('#c-emo').children.find(n=>n.textContent==='Froh').attributes['aria-pressed'],'true');
$('#c-tag').children.find(n=>n.textContent==='Rad').click();
assert.ok(!context.db.days[first].tag.includes('Rad'));
assert.equal($('#c-tag').children.find(n=>n.textContent==='Rad').attributes['aria-pressed'],'false');
assert.equal(context.db.days[first].garmin.stress,12,'ordinary form edits preserve original day Garmin fields instead of copying history');
assert.equal(context.db.garminHistory[first].stress,0,'read-only history overlay and real zero remain unchanged');

context.db.days[second]={mood:4,stress:0,parts:{m:{stress:0,stressSet:true},n:{stress:7}},
 emo:[],tag:[],mo:'',mi:'',ab:'',note:''};
const firstSaved=JSON.stringify(context.db.days[first]);
calls.length=0;
run("fillDay('2026-11-14')");
assert.equal(calls.length,0,'date navigation remains read-only');
assert.equal($('#moods').children[1].attributes['aria-pressed'],'true','legacy numeric mood still selects Gut');
assert.equal($('#sleep').value,'');
assert.equal($('#garminSleep').value,'');
assert.equal($('#garminDayDetails').hidden,true,'missing details hide the previous display');
assert.equal($('#strv').textContent,'3,5 / 10','historical slots retain the existing mean');
assert.equal($('#dailyStress').value,'4');
$('#moods').children[4].click();
assert.equal(context.db.days[second].mood,1);
assert.equal(JSON.stringify(context.db.days[first]),firstSaved,'events after navigation affect only the selected day');
assert.deepEqual(calls.pop(),['days',second]);
$('#dailyStress').handlers.input({target:{value:'0'}});
assert.equal(context.db.days[second].stressSetDaily,true);
assert.equal($('#strv').textContent,'0 / 10','explicit daily zero overrides historical mean');

const empty='2026-11-13';
calls.length=0;
run("fillDay('2026-11-13')");
assert.equal(calls.length,0);
assert.equal(context.db.days[empty],undefined,'merely opening an empty day must not create a record');
assert.equal($('#strv').textContent,'– / 10','missing stress must not look like an entered zero');
assert.ok($('#moods').children.every(n=>n.attributes['aria-pressed']==='false'));

$('#dailyMedicationName').value='Tagtest';$('#dailyMedicationDose').value='eigene Angabe';$('#dailyMedicationPurpose').value='regular';
$('#dailyMedicationAdd').click();
assert.equal(context.db.days[empty].dailyMedications[0].n,'Tagtest','real day updater persists the intake');
assert.deepEqual(calls.pop(),['days',empty]);
// Restore the empty-day fixture before the independent lazy-navigation cases.
delete context.db.days[empty];
const old='2026-11-11';
run("fillDay('2026-11-11')");
assert.equal($('#dayLockNotice').hidden,false);
assert.ok($('#moods').children.every(n=>n.disabled),'newly rendered controls remain locked');
assert.ok($('#wellbeingFlags').children.every(n=>n.disabled));
assert.ok($('#c-emo').children.every(n=>n.disabled));
assert.equal($('#sleep').disabled,true);
assert.equal($('#dailyMedicationAdd').disabled,true);
assert.equal($('#dailyMedicationPurpose').disabled,true);
$('#dailyMedicationAdd').click();
$('#moods').children[0].click();
assert.equal(context.db.days[old],undefined);
assert.equal(calls.length,0);
run("fillDay('2026-11-15')");
assert.equal($('#dayLockNotice').hidden,true);
assert.ok($('#moods').children.every(n=>!n.disabled),'returning to an editable day unlocks the new controls');
assert.equal($('#sleep').disabled,false);
assert.equal(calls.length,0);

// Imported activity appears in the settings panel and changes with day selection.
context.db.garminHistory[first]={steps:12345,moderateIntensityMinutes:20,vigorousIntensityMinutes:0};
run("fillDay('2026-11-15')");
assert.ok($('#garminImportedDetails').innerHTML.includes('12345'));
assert.ok($('#garminImportedDetails').innerHTML.includes('Intensiv (min)'));
run("fillDay('2026-11-14')");
assert.ok(!$('#garminImportedDetails').innerHTML.includes('12345'),'no stale values after date switch');
run("fillDay('2026-11-15')");
const controller=read('lib/Controller/PageController.php');
const scripts=[...controller.matchAll(/Util::addScript\(\$this->appName, '([^']+)'\)/g)].map(m=>m[1]);
assert.ok(scripts.indexOf('day-view')<scripts.indexOf('main'));
assert.ok(scripts.indexOf('garmin-analysis')<scripts.indexOf('day-view'));
assert.equal(scripts.filter(n=>n==='day-view').length,1);
assert.equal(Object.isFrozen(context.window.KSTDayView),true);
async function pendingSelectionTests(){
 const pending=new Map();
 context.fullSnapshotLoaded=false;context.loadedDayKeys=new Set([first]);
 context.loadDayOnDemand=date=>new Promise(resolve=>pending.set(date,()=>{context.loadedDayKeys.add(date);resolve(true)}));
 context.loadMonthMarkers=async()=>true;
 calls.length=0;
 run("fillDay('2026-11-14');fillDay('2026-11-13')");
 assert.equal(run('dayDraft.date'),first,'pending reads do not replace the displayed draft');
 $('#note').value='edit while another day loads';run('upd()');
 assert.deepEqual(calls.pop(),['days',first],'changes while loading stay assigned to displayed day');
 assert.equal(context.db.days[first].note,'edit while another day loads');
 const savedCopy=context.db.days[first];run("dayDraft.value.note='later local value'");
 assert.equal(savedCopy.note,'edit while another day loads','queued day copy is detached from live draft');
 pending.get('2026-11-13')();await new Promise(setImmediate);
 assert.equal(run('dayDraft.date'),'2026-11-13');
 assert.equal(context.db.days['2026-11-13'],undefined,'loading empty day still creates no record');
 pending.get('2026-11-14')();await new Promise(setImmediate);
 assert.equal(run('dayDraft.date'),'2026-11-13','late old response cannot replace newer selection');
 calls.length=0;
 $('#note').value='keep rejected local input';context.berlinToday=()=> '2026-11-20';run('upd()');
 assert.equal(calls.length,0,'cutoff is rechecked before writing');
 assert.equal(context.db.days['2026-11-13'],undefined);
 assert.equal($('#note').value,'keep rejected local input','newly locked input remains in the open form');
 assert.equal($('#note').disabled,true);
 console.log('DayViewTest: live drafts, saves, day locks, pending selection edits and late-response isolation passed');
}
pendingSelectionTests().catch(error=>{console.error(error);process.exitCode=1});
