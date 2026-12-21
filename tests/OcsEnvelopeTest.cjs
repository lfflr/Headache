/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert=require('node:assert/strict');
const adapter=require('../js/ocs-envelope.js');
const data={days:{'2026-11-18':{note:'private'}},garminHistory:{'2026-11-18':{steps:0}},_revision:3};
const wrap=(meta,d=data)=>({ocs:{meta,data:d}});
assert.deepEqual(adapter.unwrap(wrap({status:'ok',statuscode:200}),200),data);
assert.deepEqual(adapter.unwrap(wrap({status:'ok',statuscode:100}),200),data);
for(const body of [{},null,{ocs:{data:{}}},{ocs:{meta:{status:'ok',statuscode:200}}}])
 assert.throws(()=>adapter.unwrap(body,200),/Ungültige/);
assert.throws(()=>adapter.unwrap(wrap({status:'failure',statuscode:997,message:'Nur angemeldet'}),403),/Nur angemeldet/);
assert.throws(()=>adapter.unwrap(wrap({status:'ok',statuscode:200}),409),/OCS-Anfrage fehlgeschlagen/);
assert.throws(()=>adapter.unwrap(wrap({status:'failure',statuscode:403}),200),/OCS-Anfrage fehlgeschlagen/);
console.log('OcsEnvelopeTest: V2 status variants, preserved data, invalid envelopes and errors passed');
