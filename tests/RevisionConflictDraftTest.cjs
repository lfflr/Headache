/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert=require('node:assert/strict');
const {setup}=require('./save-queue.test.cjs');
async function main(){
 const f=setup({conflict:true}),q=f.queue;
 q.edit('2026-11-09','conflicting day');q.persist('days','2026-11-09');
 q.edit('2026-11-10','second pending day');q.persist('days','2026-11-10');
 assert.equal(await q.sendSave(),false);
 assert.equal(q.getPending(),2,'conflicts keep all pending changes for retry');
 assert.equal(f.notice.hidden,false,'download warning is reachable without Settings');
 const file=await f.download();
 assert.equal(file.payload.entries.length,2,'all pending changes are included');
 assert.equal(file.payload.entries[0].value.note,'conflicting day');
 assert.equal(file.payload.entries[1].value.note,'second pending day');
 q.edit('2026-11-09','later edit');
 assert.equal(file.payload.entries[0].value.note,'conflicting day','export is detached');
 let prevented=false;f.handlers.beforeunload({preventDefault(){prevented=true}});
 assert.equal(prevented,true,'conflicted draft protects against accidental leaving');
 f.setApi(async()=>({ok:true,j:{revision:1}}));
 await q.sendSave();await q.sendSave();
 assert.equal(q.getRejected(),0,'successful retry clears draft copies');
 assert.equal(f.notice.hidden,true);
 const full=setup({conflict:true,fullSnapshotLoaded:true});
 full.queue.persist();assert.equal(await full.queue.sendSave(),false);
 const snapshot=await full.download();
 assert.equal(snapshot.payload.entries[0].section,'snapshot');
 assert.equal(snapshot.payload.entries[0].value.days['2026-11-09'].note,'A');
 full.setApi(async()=>({ok:true,j:{revision:2}}));
 assert.equal(await full.queue.sendSave(),true);
 assert.equal(full.queue.getRejected(),0,'full acknowledgement clears snapshot draft');
 console.log('RevisionConflictDraftTest: reachable download, all pending entries, detached snapshot, unload protection and retry cleanup passed');
}
main().catch(e=>{console.error(e);process.exitCode=1});
