/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {canEnd,progressValid}=require('../js/attack-progress-validation.js');
const context={canEnd,progressValid};
const now=new Date('2026-11-15T12:00').getTime();
assert.equal(context.canEnd({start:'2026-11-13T12:00'},now),true);
assert.equal(context.canEnd({start:'2026-11-13T11:59'},now),false);
assert.equal(context.canEnd({start:'2026-11-15T12:01'},now),false);
assert.equal(context.canEnd({start:'2026-11-15T10:00',endedAt:'2026-11-15T11:00'},now),false);
assert.equal(context.progressValid({start:'2026-11-14T10:00',endedAt:'2026-11-14T12:00',painProgress:[{at:'2026-11-14T11:00',pain:0}]}),true);
assert.equal(context.progressValid({start:'2026-11-14T10:00',endedAt:'2026-11-14T12:00',painProgress:[{at:'2026-11-14T12:01',pain:5}]}),false);
assert.equal(context.progressValid({start:'2026-11-14T10:00',painProgress:[{at:'2026-11-14T09:59',pain:5}]}),false);
console.log('AttackProgressTest: exact 48h boundary, future/ended visibility, zero pain and timestamp bounds passed');
const {hasCloseAttack}=require('../js/attack-progress-validation.js');
const prior=[{id:'a',start:'2026-11-15T23:30'}];
for(const start of ['2026-11-15T23:30','2026-11-16T00:29','2026-11-15T22:31'])assert.equal(hasCloseAttack(start,prior),true,start);
for(const start of ['2026-11-16T00:30','2026-11-15T22:30'])assert.equal(hasCloseAttack(start,prior),false,start);
console.log('Attack spacing: duplicate, 59/60 minute boundaries, reverse entry and midnight passed');
