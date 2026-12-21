/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');

const template = fs.readFileSync(__dirname + '/../templates/main.php', 'utf8');
const script = fs.readFileSync(__dirname + '/../js/main.js', 'utf8');

// Removing obsolete diagnostics must not leave event listeners that stop app startup.
for (const id of ['runalyze', 'rd', 'rout', 'storageCheck', 'storageStatus']) {
  assert.doesNotMatch(template, new RegExp('id="' + id + '"'));
}
assert.doesNotMatch(script, /#storageCheck|#storageStatus|#rd|#rout|\brz\(\)/);
for (const id of ['backupJson', 'impBtn', 'garminConnect', 'syncCalendar', 'emotionTabEnabled']) {
  assert.match(template, new RegExp('id="' + id + '"'));
}
assert.match(script, /Bearbeiten nur bis drei Tage zurück/);
assert.match(script, /contentPane\.scrollTop=0/);
assert.match(template, /p\(\$l->t\('Headache · Version %s', \[\$_\['appVersion'\]\]\)\)/,
 'version uses the deployed appVersion parameter and escaped output');
assert.doesNotMatch(template, /Version 2\.4\.0/);
assert.match(script, /Garmin history is changed independently of day forms\. Queue the batch explicitly\./);
assert.match(script, /persist\(\);saves\.cancelTimer\(\);const stored=await sendSave\(true\);/);
assert.doesNotThrow(() => new Function(script));
console.log('SettingsUiTest: legacy UI removed without dangling handlers');
