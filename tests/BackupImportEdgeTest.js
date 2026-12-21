/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

'use strict';
const assert = require('node:assert/strict');
const {plan} = require('../js/backup-import.js');

const empty = () => ({days: {}, attacks: [], garminHistory: {}, legacy: [], _revision: 0});
const backup = () => ({days: {}, attacks: [], garminHistory: {}, legacy: []});
const invalid = (data, expected) => assert.throws(() => plan(data, empty()), new RegExp(expected));

for (const date of ['2026-02-30', '2025-02-29', '2026-13-01', '0000-01-01', '2026-04-31']) {
  const data = backup(); data.days[date] = {};
  invalid(data, 'invalid_backup_days');
}
for (const date of ['2026-02-30', '2026-00-01']) {
  const data = backup(); data.garminHistory[date] = {};
  invalid(data, 'invalid_backup_days');
}
for (const month of ['2026-00', '2026-13', '0000-01']) {
  const data = backup(); data.legacy = [{month}];
  invalid(data, 'invalid_backup_months');
}
for (const start of ['2026-02-30T12:00', '2026-11-11T24:00', '2026-11-11T12:60', '2025-02-29T10:00']) {
  const data = backup(); data.attacks = [{id: 'qa1', start, hours: 1}];
  invalid(data, 'invalid_backup_attacks');
}
{
  const data = backup(); data.attacks = [{id: 'qa1', start: '2026-11-11T14:00', hours: 1}];
  data.days['2024-02-29'] = {};
  const first = plan(data, empty());
  assert.equal(first.counts.attacks, 1);
  assert.equal(first.counts.days, 1);
  const repeated = plan(data, first.next);
  assert.equal(repeated.counts.attacks, 0);
  assert.equal(repeated.counts.days, 0);
  assert.equal(repeated.counts.existing, 2);
}
console.log('BackupImportEdgeTest: OK');
