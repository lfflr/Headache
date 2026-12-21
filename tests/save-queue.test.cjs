/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// Lightweight regression test: node tests/save-queue.test.cjs
// No Nextcloud instance, Docker, or GitHub Actions required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../js/main.js'), 'utf8');
const beginning = source.indexOf('const daySaveStates=');
const end = source.indexOf("window.addEventListener('kst:before-suspend'", beginning);
assert.ok(beginning >= 0 && end > beginning, 'save queue code must be present');
const queueCode = source.slice(beginning, end);

// Nextcloud's translation boundary in standalone tests, retaining German fallback.
const translate = (_app, text, parameters = {}) => text.replace(/\{(\w+)\}/g,
  (match, key) => Object.hasOwn(parameters, key) ? String(parameters[key]) : match);

function setup({ holdFirst = false, conflict = false, fullSnapshotLoaded = false, lockFirst = null, lockHeld = false } = {}) {
  const calls = [];
  const sv = { textContent: '' };
  const notice={hidden:true};
  const handlers={};
  const downloadButton={};
  let downloadedBlob;
  const anchor={click(){this.clicked=true},remove(){}};
  const toasts = [];
  let releaseFirst;
  const state = {
    calls,
    api: (endpoint, payload) => {
      if(endpoint==='load')return Promise.resolve({ok:true,j:{days:{'2026-11-09':{note:'server original'}},attacks:[],_revision:2}});
      // Snapshot serialized request bodies at invocation (as fetch does).
      calls.push({ endpoint, payload: payload===undefined?undefined:JSON.parse(JSON.stringify(payload)) });
      if (holdFirst && calls.length === 1) {
        return new Promise(resolve => { releaseFirst = () => resolve(lockHeld?{ok:false,status:409,j:{error:'day_locked'}}:{ ok: true, j: { revision: 1 } }); });
      }
      if (lockFirst && calls.length === 1) return Promise.resolve({ ok: false, status: 409, j: { error: lockFirst } });
      if (conflict) return Promise.resolve({ ok: false, status: 409, j: {} });
      return Promise.resolve({ ok: true, j: { revision: calls.length } });
    },
    setTimeout: () => 1,
    clearTimeout: () => {},
    document: {hidden:false,addEventListener:(name,handler)=>{handlers[name]=handler},createElement:()=>anchor,body:{appendChild:()=>{}}},
    Blob,
    URL:{createObjectURL:blob=>{downloadedBlob=blob;return "blob:test-draft"},revokeObjectURL:()=>{}},
    ymd:()=>"2026-11-14",
    window: {t:translate,addEventListener:(name,handler)=>{handlers[name]=handler}},
    normalize:()=>{},
    Date,
    dayDraft: {date:null},
    renderDaySave: () => {},
    Map,
    Set,
    syncEnabled: false,
    calendarSyncPending: false,
    syncAll: () => {},
    toast: message => toasts.push(message),
    $: selector => selector==='#rejectedNotice'?notice:selector==='#downloadRejected'?downloadButton:sv,
  };
  const context = vm.createContext(state);
  for(const file of ['read-task-coordinator','save-coordinator'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/'+file+'.js'),'utf8'),context);
  vm.runInContext(
    "let db={days:{'2026-11-09':{note:'A'},'2026-11-10':{note:'B'}},attacks:[],_revision:0};\n" +
    source.slice(source.indexOf("$('#downloadRejected').onclick"),source.indexOf("/* JSON-Sicherung vor größeren Importen */")) + queueCode + source.slice(end,source.indexOf("async function start(){")) +
    "\nfunction sessionCurrent(){return true;}\nfullSnapshotLoaded="+JSON.stringify(fullSnapshotLoaded)+";\n" +
    "\nglobalThis.queue={persist,sendSave,ensureFullSnapshot,readStatusDone,rejectedDrafts,getCoordinator:()=>saves,getDatabase:()=>db,getPending:()=>saves.pendingCount,getDirty:()=>saves.dirty,getRejected:()=>saves.rejectedCount,flushBeforeRead,getRevision:()=>db._revision,addAttack:a=>db.attacks.push(a),edit:(day,value)=>{db.days[day].note=value}};",
    context,
  );
  return { ...state, setApi:fn=>{state.api=fn}, sv, notice, handlers, download:async()=>{downloadButton.onclick();return {payload:JSON.parse(await downloadedBlob.text()),filename:anchor.download,clicked:anchor.clicked}}, toasts, queue: context.queue, release: () => releaseFirst?.() };
}

async function main() {
  {
    const { queue, calls } = setup();
    queue.persist('days', '2026-11-09');
    queue.persist('days', '2026-11-10');
    assert.equal(await queue.sendSave(), false, 'first save leaves second entry pending');
    assert.equal(await queue.sendSave(), true);
    assert.deepEqual(calls.map(x => x.endpoint), ['save-entry', 'save-entry']);
    assert.deepEqual(calls.map(x => x.payload._revision), [0, 1]);
    assert.equal(queue.getPending(), 0);
    assert.equal(queue.getDirty(), false);
  }
  {
    const { queue, calls, release } = setup({ holdFirst: true });
    queue.persist('days', '2026-11-09');
    const first = queue.sendSave();
    queue.edit('2026-11-09', 'new text');
    queue.persist('days', '2026-11-09');
    release();
    await first;
    await queue.sendSave();
    assert.equal(calls[0].payload.value.note, 'A');
    assert.equal(calls[1].payload.value.note, 'new text');
    assert.equal(queue.getPending(), 0);
  }
  {
    const { queue, calls } = setup({ fullSnapshotLoaded: true });
    queue.persist('days', '2026-11-09');
    queue.persist(); // Explicit legacy import intentionally uses a full snapshot.
    assert.equal(await queue.sendSave(), true);
    assert.deepEqual(calls.map(x => x.endpoint), ['save']);
  }
  {
    const { queue, calls } = setup();
    queue.persist();
    assert.equal(await queue.sendSave(), false, 'partial data must not be sent as a full snapshot');
    assert.equal(calls.length, 0);
    assert.equal(queue.getDirty(), true);
  }
  {
    const { queue } = setup({ conflict: true });
    queue.persist('days', '2026-11-09');
    assert.equal(await queue.sendSave(), false);
    assert.equal(queue.getPending(), 1, 'failed saves must keep pending changes');
  }
  for (const lockedError of ['day_locked', 'attack_locked']) {
    // A refused (locked) entry must not block newer edits behind it.
    const { queue, calls, sv, toasts } = setup({ lockFirst: lockedError });
    queue.persist('days', '2026-11-09');
    queue.persist('days', '2026-11-10');
    assert.equal(await queue.sendSave(), false, 'locked entry is reported as not saved');
    assert.match(sv.textContent, /gesperrt/);
    assert.ok(toasts.some(message => /gesperrt/.test(message)));
    assert.equal(queue.getPending(), 1, 'locked entry is parked, newer entry stays queued');
    assert.equal(queue.getRejected(), 1);
    assert.equal(queue.getDirty(), true);
    assert.equal(await queue.sendSave(), true, 'newer entry is saved despite the locked one');
    assert.deepEqual(calls.map(x => x.payload.id), ['2026-11-09', '2026-11-10']);
    assert.equal(queue.getPending(), 0);
    assert.equal(queue.getDirty(), false);
    assert.match(sv.textContent, /Gespeichert .*gesperrte Eingaben wurden nicht gespeichert/);
  }
  {
    // A single locked entry leaves nothing dirty, so reading further data is not blocked.
    const { queue } = setup({ lockFirst: 'day_locked' });
    queue.persist('days', '2026-11-09');
    assert.equal(await queue.sendSave(), false);
    assert.equal(queue.getPending(), 0);
    assert.equal(queue.getDirty(), false);
    assert.equal(await queue.flushBeforeRead(), true, 'queue is drained after a locked entry');
  }
  {
    const {queue,notice,handlers}=setup({lockFirst:'day_locked'});
    queue.edit('2026-11-09','unsaved draft');queue.persist('days','2026-11-09');
    await queue.sendSave();
    queue.edit('2026-11-09','later mutation');
    assert.equal(await queue.ensureFullSnapshot(),true);
    queue.readStatusDone();
    assert.equal(queue.rejectedDrafts().entries[0].value.note,'unsaved draft','detached draft survives replacement by historical server data');
    assert.equal(notice.hidden,false,'draft warning survives ordinary status updates');
    let prevented=false;const event={preventDefault:()=>{prevented=true}};
    handlers.beforeunload(event);assert.equal(prevented,true);assert.equal(event.returnValue,'');
  }
  {
    const {queue}=setup({lockFirst:'attack_locked'});
    queue.addAttack({id:'attack-1',start:'2026-11-09T12:00',pain:7,note:'attack draft'});
    queue.persist('attacks','attack-1');await queue.sendSave();
    await queue.ensureFullSnapshot();
    const draft=queue.rejectedDrafts().entries[0];
    assert.equal(draft.section,'attacks');assert.equal(draft.value.note,'attack draft');
    assert.equal(draft.value.pain,7,'attack payload survives replacement by server snapshot');
  }
  {
    const {queue,release}=setup({holdFirst:true,lockHeld:true});
    queue.persist('days','2026-11-09');const saving=queue.sendSave();
    queue.edit('2026-11-09','typed while saving');queue.persist('days','2026-11-09');
    release();await saving;
    assert.equal(queue.rejectedDrafts().entries[0].value.note,'typed while saving');
    queue.persist('days','2026-11-10');await queue.sendSave();
    assert.equal(queue.getDirty(),false,'later valid changes can still be saved');
  }
  {
    const {queue,download}=setup({lockFirst:'day_locked'});
    queue.edit('2026-11-09','synthetic downloadable draft');queue.persist('days','2026-11-09');
    await queue.sendSave();await queue.ensureFullSnapshot();
    const file=await download();
    assert.equal(file.payload.format,'headache-unsaved-drafts');
    assert.equal(file.payload.entries[0].value.note,'synthetic downloadable draft');
    assert.match(file.filename,/ungespeicherte-entwuerfe-2026-11-14\.json$/);
    assert.equal(file.clicked,true,'production download handler triggers a downloadable JSON blob');
  }
  process.stdout.write('save queue: 12 tests passed\n');
}

if(require.main===module)main().catch(error => { console.error(error); process.exitCode = 1; });
module.exports={setup,translate};
