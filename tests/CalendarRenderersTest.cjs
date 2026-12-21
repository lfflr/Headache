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
class Node {
 constructor(){this.children=[];this.attributes={};this.className='';this.textContent='';this.hidden=false;}
 replaceChildren(){this.children=[];}
 appendChild(child){this.children.push(child);}
 setAttribute(name,value){this.attributes[name]=value;}
 get classList(){return {add:name=>{this.className+=' '+name;},contains:name=>this.className.split(' ').includes(name)};}
}
const nodes=new Map(['#cal-grid','#cal-grid-a','#cal-month','#cal-month-a','#t-a','#sv'].map(id=>[id,new Node()]));
const $=id=>nodes.get(id)||null;
const ctx=vm.createContext({window:{},$,document:{createElement:()=>new Node()}});
ctx.window.t=require('./save-queue.test.cjs').translate;
vm.runInContext(read('js/helpers.js'),ctx);
vm.runInContext(read('js/calendar-renderers.js'),ctx);
vm.runInContext(read('js/diary-read-model.js'),ctx);
Object.assign(ctx,ctx.window.KSTUtils);
const dayClicks=[],attackClicks=[];
const view=ctx.window.KSTCalendarViews.create({$,document:ctx.document,p2:ctx.p2,fd:ctx.fd,
 onDaySelect:date=>dayClicks.push(date),onAttackSelect:date=>attackClicks.push(date)});
const attacks=new Set(['2026-11-02','2026-11-04']);
const complaints=new Set(['2026-11-03','2026-11-04']);
const opts={month:'2026-11',today:'2026-11-15',selected:'2026-11-02',
 dayRecorded:date=>date==='2026-11-01',attacks,complaints};
view.renderDay(opts);
const buttons=grid=>$(grid).children.filter(e=>e.type==='button');
const dayButton=n=>buttons('#cal-grid')[n-1];
assert.equal($('#cal-grid').children.length,36,'November 2026 starts on Sunday: six Monday-first spacers');
assert.ok($('#cal-grid').children.slice(0,6).every(e=>e.attributes['aria-hidden']==='true'));
assert.equal(buttons('#cal-grid').length,30);
assert.equal($('#cal-month').textContent,'November 2026');
assert.ok(dayButton(1).classList.contains('kst-clear-day'),'recorded day alone is not a headache day');
assert.match(dayButton(1).attributes['aria-label'],/Tageseintrag vorhanden/);
assert.ok(dayButton(2).classList.contains('kst-headache-day'));
assert.equal(dayButton(2).attributes['aria-pressed'],'true');
assert.ok(dayButton(3).classList.contains('kst-complaint-day'));
assert.ok(!dayButton(5).classList.contains('kst-clear-day'),'empty days are not recorded clear days');
assert.match(dayButton(5).attributes['aria-label'],/kein gespeicherter Eintrag/);
assert.ok(dayButton(4).classList.contains('kst-headache-day'),'headache takes precedence over a diffuse complaint');
assert.ok(!dayButton(4).classList.contains('kst-complaint-day'));
assert.equal(dayButton(15).attributes['aria-current'],'date');
assert.match(dayButton(15).attributes['aria-label'],/heute/);
assert.deepEqual(dayClicks,[],'rendering does not select or edit a day');
dayButton(3).onclick();
assert.deepEqual(dayClicks,['2026-11-03']);
assert.deepEqual(attackClicks,[]);
assert.deepEqual([...attacks],['2026-11-02','2026-11-04'],'marker inputs remain unchanged');

const dayGrid=$('#cal-grid').children;
view.renderAttack({...opts,selected:'2026-11-15'});
assert.equal($('#cal-grid').children,dayGrid,'attack rendering does not rebuild the day calendar');
assert.equal(buttons('#cal-grid-a').length,30);
assert.ok(buttons('#cal-grid-a')[0].attributes['aria-label'].includes('Tageseintrag vorhanden'));
assert.ok(buttons('#cal-grid-a')[0].classList.contains('kst-clear-day'),'saved clear day is green on Attacke too');
assert.ok(!buttons('#cal-grid-a')[4].classList.contains('kst-clear-day'),'missing attack-calendar entry is not a clear day');
assert.match(buttons('#cal-grid-a')[4].attributes['aria-label'],/kein gespeicherter Eintrag/);
assert.ok(buttons('#cal-grid-a')[3].classList.contains('kst-headache-day'));
assert.ok(!buttons('#cal-grid-a')[3].classList.contains('kst-complaint-day'),'red takes precedence over yellow on both calendars');
view.renderAttack({...opts,selected:'2026-11-05'});
assert.ok(buttons('#cal-grid-a')[4].classList.contains('selected'));
assert.ok(!buttons('#cal-grid-a')[4].classList.contains('kst-clear-day'),'selection never manufactures a saved clear day');
view.renderAttack({...opts,selected:'2026-11-15'});
assert.equal(buttons('#cal-grid-a')[14].attributes['aria-pressed'],'true');
assert.ok(buttons('#cal-grid-a')[2].classList.contains('kst-complaint-day'));
buttons('#cal-grid-a')[1].onclick();
assert.deepEqual(attackClicks,['2026-11-02']);
assert.equal(dayClicks.length,1,'calendar selection callbacks stay separate');

for(const [month,count,offset] of [['2024-02',29,3],['2025-02',28,5],['2026-06',30,0],['2026-12',31,1]]){
 view.renderDay({...opts,month});
 assert.equal(buttons('#cal-grid').length,count,month+' day count');
 assert.equal($('#cal-grid').children.length,count+offset,month+' Monday-first offset');
}
const oldGrid=$('#cal-grid').children;
view.renderDay({...opts,month:'invalid'});
assert.equal($('#cal-grid').children,oldGrid,'invalid month leaves the current display alone');
const detached=nodes.get('#cal-grid-a');nodes.delete('#cal-grid-a');
assert.doesNotThrow(()=>view.renderAttack(opts),'missing hidden calendar is tolerated');
nodes.set('#cal-grid-a',detached);

// Execute the real main.js adapters and navigation functions against synthetic caches.
class FixedDate extends Date {constructor(...args){super(...(args.length?args:['2026-11-15T12:00:00Z']));}}
Object.assign(ctx,{Date:FixedDate,db:{days:{'2026-11-06':{}},attacks:[]},
 calendarMonth:'2026-11',attackCalendarMonth:'2026-11',attackCalendarDate:null,
 fullSnapshotLoaded:false,pendingDaySelection:'2026-11-14',monthNavigationToken:0,
 monthMarkerCache:new Map([['2026-11',{days:new Set(['2026-11-01']),attacks,complaints}]]),
 fillDay:date=>dayClicks.push(date),selectAttackCalendarDate:date=>attackClicks.push(date),
 attackView:()=>({dates:new Set(['2026-11-07']),complaints:new Set(['2026-11-08'])}),
 readStatusDone:()=>{},toast:message=>{throw Error(message);}});
vm.runInContext(read('js/entry-drafts.js'),ctx);
vm.runInContext(main.match(/^const dayDraft=.*;$/m)[0],ctx);
vm.runInContext("dayDraft.select('2026-11-15',{})",ctx);
vm.runInContext(main.slice(main.indexOf('const dflt='),main.indexOf('function copy(')),ctx);
$('#t-a').hidden=true;
vm.runInContext(main.slice(main.indexOf('function renderCalendar(){'),main.indexOf('function moveCalendar(delta){')),ctx);
vm.runInContext(main.slice(main.indexOf('function renderAttackCalendar(){'),main.indexOf('async function selectAttackCalendarDate(date){')),ctx);
vm.runInContext(main.slice(main.indexOf('function moveCalendar(delta){'),main.indexOf("$('#cal-prev').onclick")),ctx);
vm.runInContext(main.slice(main.indexOf('async function moveAttackCalendar(delta){'),main.indexOf("$('#cal-prev-a').onclick")),ctx);
const run=s=>vm.runInContext(s,ctx);
run('renderCalendar()');
assert.ok(dayButton(2).classList.contains('kst-headache-day'),'partial view uses month markers');
assert.match(dayButton(1).attributes['aria-label'],/Tageseintrag vorhanden/);
assert.match(dayButton(6).attributes['aria-label'],/Tageseintrag vorhanden/,'locally loaded days supplement month markers');
ctx.fullSnapshotLoaded=true;
run('renderCalendar()');
assert.ok(dayButton(7).classList.contains('kst-headache-day'),'full view uses derived attack index');
assert.ok(!dayButton(2).classList.contains('kst-headache-day'),'stale partial markers do not override full data');
assert.ok(!dayButton(2).classList.contains('kst-clear-day'),'missing full entry stays unfilled');
assert.ok(dayButton(8).classList.contains('kst-complaint-day'));
run('renderAttackCalendar()');
assert.equal(buttons('#cal-grid-a')[14].attributes['aria-pressed'],'true','unset attack selection falls back to today');

async function navigation(){
 ctx.fullSnapshotLoaded=false;
 const pending=new Map(),reads=[];
 ctx.loadMonthMarkers=month=>{reads.push(month);return new Promise(resolve=>pending.set(month,resolve));};
 run('moveCalendar(-1);moveCalendar(1)');
 assert.equal(ctx.pendingDaySelection,null,'month navigation cancels an obsolete day selection');
 assert.deepEqual(reads,['2026-10','2026-12']);
 pending.get('2026-12')(true);await Promise.resolve();await Promise.resolve();
 assert.equal(ctx.calendarMonth,'2026-12');
 assert.equal($('#cal-month').textContent,'Dezember 2026');
 pending.get('2026-10')(true);await Promise.resolve();await Promise.resolve();
 assert.equal(ctx.calendarMonth,'2026-12','late response may not replace the latest selected month');
 ctx.monthMarkerCache.set('2027-01',{days:new Set(),attacks:new Set(),complaints:new Set()});
 run('moveCalendar(1)');
 assert.equal(ctx.calendarMonth,'2027-01','year boundary preserved');
 assert.equal(reads.length,2,'cached month does not start another fetch');
 ctx.loadMonthMarkers=async()=>false;
 await run('moveAttackCalendar(1)');
 assert.equal(ctx.attackCalendarMonth,'2026-11','failed load does not switch attack month');
 ctx.loadMonthMarkers=async month=>{reads.push(month);return true;};
 await run('moveAttackCalendar(1)');
 assert.equal(ctx.attackCalendarMonth,'2026-12');
 assert.equal($('#cal-month-a').textContent,'Dezember 2026');
 assert.equal(ctx.calendarMonth,'2027-01','attack navigation stays independent');
 const controller=read('lib/Controller/PageController.php');
 assert.ok(controller.indexOf("'calendar-renderers'")<controller.indexOf("'main'"));
 console.log('CalendarRenderersTest: month layout, leap years, markers, selection, independent calendars, cache adapters and navigation races passed');
}
navigation().catch(error=>{console.error(error);process.exitCode=1;});
