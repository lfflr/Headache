/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const template=fs.readFileSync(__dirname+'/../templates/main.php','utf8');
const sleep=template.indexOf('for="sleep"'),prophylaxis=template.indexOf('id="dailyMedicationDetails"'),mood=template.indexOf("Stimmung & Emotionen");
assert.ok(sleep>=0&&sleep<prophylaxis&&prophylaxis<mood,'daily medication belongs between sleep and mood');
assert.equal((template.match(/id="dailyMedicationDetails"/g)||[]).length,1);
assert.ok(!template.includes('list="meds"')&&!template.includes('id="meds"'),'medicine names have no browser dropdown');
const main=fs.readFileSync(__dirname+'/../js/main.js','utf8');
assert.ok(main.includes('data-med-group-choice'),'manual medication groups use clickable choices');
console.log('Medication UI: day order and removal of medication dropdowns passed');
