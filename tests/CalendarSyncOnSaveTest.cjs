/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// Regression: CalDAV reconciliation runs only after a successful attack write.
// Execute: node tests/CalendarSyncOnSaveTest.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const {translate} = require('./save-queue.test.cjs');

const source = fs.readFileSync(path.join(__dirname, '../js/main.js'), 'utf8');
const start = source.indexOf('const daySaveStates=');
const end = source.indexOf("window.addEventListener('kst:before-suspend'", start);
assert.ok(start >= 0 && end > start, 'Save queue must exist');
const code = source.slice(start, end);
const calendarStart = source.indexOf('// Direct Nextcloud CalDAV sync');
assert.ok(calendarStart >= 0, 'Calendar setup must exist');

async function checkCalendarStartup() {
  const session = {ready: false, epoch: 0};
  const listeners = new Map(), nodes = new Map(), requests = [];
  const $ = id => {
    if (!nodes.has(id)) nodes.set(id, {appendChild() {}});
    return nodes.get(id);
  };
  const context = vm.createContext({
    $, document: {createElement: () => ({})},
    window: {KSTSession: session, addEventListener: (event, listener) => listeners.set(event, listener)},
    sessionCurrent: epoch => session.ready && session.epoch === epoch,
    api: route => {
      assert.equal(route, 'calendar-sync/status');
      return new Promise(resolve => requests.push(resolve));
    },
  });
  vm.runInContext(source.slice(calendarStart), context);
  const load = () => vm.runInContext('loadCalendarSync()', context);
  const result = calendar => ({ok:true,j:{
    enabled:true, calendar, calendars:[{uri:calendar,name:'Testkalender'}], managedCount:2,
  }});
  assert.equal(requests.length, 0, 'no calendar request before session verification');
  session.ready = true;
  listeners.get('kst:session-ready')();
  const first = load();
  assert.equal(requests.length, 1, 'opening settings reuses the pending request');
  session.epoch++;
  listeners.get('kst:session-ready')();
  const latest = load();
  assert.equal(requests.length, 2, 'session recovery starts a new calendar request');
  requests[1](result('current'));
  await latest;
  requests[0](result('stale'));
  await first;
  assert.equal($('#syncCalendar').value, 'current');
  assert.match($('#syncStatus').textContent, /2 Termine verwaltet/);
  assert.equal(vm.runInContext('syncEnabled', context), true, 'restores automatic synchronization');
}

function create({ fail = false, enabled = true } = {}) {
  const calls = [];
  let syncCount = 0;
  const state = {
    window:{t:translate},
    api: async (route, payload) => {
      calls.push({ route, payload });
      return fail ? { ok: false, status: 409, j: { error: 'attack_locked' } } :
        { ok: true, j: { revision: calls.length } };
    },
    setTimeout: () => 1, clearTimeout: () => {}, toast: () => {},
    $: () => ({ textContent: '' }), Date, Map, dayDraft:{date:null},
    syncEnabled: enabled,
    syncAll: () => { syncCount++; },
  };
  const ctx = vm.createContext(state);
  for(const file of ['read-task-coordinator','save-coordinator'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/'+file+'.js'),'utf8'),ctx);
  vm.runInContext(
    "let db={days:{'2026-11-11':{note:'ok'}},attacks:[{id:'a',start:'2026-11-11T10:00:00',pain:3}],_revision:0};\n" +
    code + "\nfunction sessionCurrent(){return true;}\nglobalThis.apiForTest={persist,sendSave,deleteAttack:()=>{db.attacks=[]},editAttack:()=>{db.attacks[0].pain=7}};",
    ctx,
  );
  return { ...ctx.apiForTest, calls, syncCount: () => syncCount };
}

(async () => {
  await checkCalendarStartup();
  const created = create();
  created.persist('attacks', 'a');
  assert.equal(await created.sendSave(), true);
  assert.equal(created.syncCount(), 1, 'create triggers one sync');

  const edited = create();
  edited.editAttack();
  edited.persist('attacks', 'a');
  assert.equal(await edited.sendSave(), true);
  assert.equal(edited.syncCount(), 1, 'edit triggers one sync');

  const deleted = create();
  deleted.deleteAttack();
  deleted.persist('attacks', 'a');
  assert.equal(await deleted.sendSave(), true);
  assert.equal(deleted.calls[0].payload.value, null, 'deletion uses a null value');
  assert.equal(deleted.syncCount(), 1, 'delete triggers one sync');

  const day = create();
  day.persist('days', '2026-11-11');
  assert.equal(await day.sendSave(), true);
  assert.equal(day.syncCount(), 0, 'pure day update skips sync');

  const blocked = create({ fail: true });
  blocked.persist('attacks', 'a');
  assert.equal(await blocked.sendSave(), false);
  assert.equal(blocked.syncCount(), 0, 'failed/locked attack write skips sync');

  const disabled = create({ enabled: false });
  disabled.persist('attacks', 'a');
  assert.equal(await disabled.sendSave(), true);
  assert.equal(disabled.syncCount(), 0, 'disabled CalDAV skips sync');

  const batch = create();
  batch.persist('attacks', 'a');
  batch.persist('days', '2026-11-11');
  assert.equal(await batch.sendSave(), false, 'first write leaves second queued');
  assert.equal(batch.syncCount(), 0, 'do not sync while another write is pending');
  assert.equal(await batch.sendSave(), true);
  assert.equal(batch.syncCount(), 1, 'single sync after whole queue committed');

  console.log('CalendarSyncOnSave: startup, session recovery and 7 save scenarios passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
