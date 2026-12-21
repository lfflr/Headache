/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert=require('node:assert/strict');
const controls=require('../js/ocs-read-controls.js');
const callbacks=new Map();
const toggle={checked:true,addEventListener:(name,cb)=>callbacks.set(name,cb)};
const status={textContent:''};
const probeStatus={textContent:''};
const probe={disabled:false,addEventListener:(name,cb)=>callbacks.set('probe-'+name,cb)};
const doc={getElementById:id=>id==='ocsReadPreview'?toggle:id==='ocsReadPreviewStatus'?status:id==='ocsReadProbe'?probe:id==='ocsReadProbeStatus'?probeStatus:null};
globalThis.KST_OCS_READ_CANARY=undefined;
assert.equal(controls.bind(doc),true,'preview controls bind');
assert.equal(globalThis.KST_OCS_READ_CANARY,false,'fresh page must always start on legacy');
assert.equal(toggle.checked,false,'toggle is off after page initialization');
assert.equal(probe.disabled,true,'OCS probe disabled until explicit opt-in');
assert.match(status.textContent,/Legacy-API/);
toggle.checked=true;callbacks.get('change')();
assert.equal(globalThis.KST_OCS_READ_CANARY,true,'explicit toggle enables only OCS reads');
assert.match(status.textContent,/OCS-Lesen/);
assert.equal(probe.disabled,false,'probe available after explicit opt-in');
toggle.checked=false;callbacks.get('change')();
assert.equal(globalThis.KST_OCS_READ_CANARY,false,'toggle off restores legacy reads');
assert.equal(probe.disabled,true,'probe disabled after opt-out');
// With the server-side rollout enabled, OCS is the first GET transport.
// Disabling in Settings only affects this open page.
const serverDefault={
 getElementById:id=>id==='app-content'?{dataset:{ocsReadDefault:'yes'}}:doc.getElementById(id)
};
assert.equal(controls.bind(serverDefault),true);
assert.equal(globalThis.KST_OCS_READ_CANARY,true,'admin enabled OCS GET on reload');
assert.equal(toggle.checked,true,'visible toggle reflects admin default');
toggle.checked=false;callbacks.get('change')();
assert.equal(globalThis.KST_OCS_READ_CANARY,false,'Legacy emergency rollback for current page');
controls.bind(serverDefault);
assert.equal(globalThis.KST_OCS_READ_CANARY,true,'reload restores admin default, not session override');
toggle.checked=false;callbacks.get('change')();
delete globalThis.KST_OCS_READ_CANARY;

(async()=>{
 globalThis.KSTOcsTransport={request:async(path)=>({ok:path==='preferences',status:200})};
 toggle.checked=true;callbacks.get('change')();
 await callbacks.get('probe-click')();
 assert.match(probeStatus.textContent,/erfolgreich \(HTTP 200\)/,'successful GET is reported without data');
 globalThis.KSTOcsTransport={request:async()=>({ok:false,status:403})};
 await callbacks.get('probe-click')();
 assert.match(probeStatus.textContent,/fehlgeschlagen \(HTTP 403\)/,'OCS errors are reported without fallback');
 toggle.checked=false;callbacks.get('change')();
 delete globalThis.KSTOcsTransport;
 delete globalThis.KST_OCS_READ_CANARY;
 console.log('OcsReadProbeTest: GET-only success/failure while explicitly enabled passed');
})().catch(e=>{console.error(e);process.exitCode=1});

console.log('OcsReadControlsTest: defaults legacy, explicit opt-in and opt-out passed');
