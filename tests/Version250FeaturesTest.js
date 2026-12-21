/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const client=read('js/main.js'),api=read('lib/Controller/ApiController.php');
const emotion=read('js/emotion.js'),template=read('templates/main.php'),css=read('css/emotion.css');
assert.match(client,/Spannungsgefühl/);
assert.match(client,/Angespannt','Aufgeregt/);
assert.match(api,/'pain' => AttackInputValidator::pain\(\$entry\['pain'\] \?\? null\)/);
assert.match(client,/as\.some\(countsAsAttack\)/);
assert.match(client,/Diffus/);
assert.match(client,/b\.zero\+=clinical\.filter\(zeroPain\)\.length/);
assert.match(client,/Diffus \(Stärke 0 ohne Medikation\)/);
assert.match(client,/v:B\.map\(b=>b\.zeroDays\|\|null\)/);
assert.match(client,/min:0,med:/);
assert.match(read('js/calendar-renderers.js'),/kst-complaint-day/);
assert.match(read('lib/Service/NormalizedStore.php'),/complaints/);
assert.match(read('lib/Service/NormalizedStore.php'),/addSelect\('payload'\)/);
assert.match(api,/'complaints' => \$markers\['complaints'\]/);
assert.match(read('css/style.css'),/kst-cal-legend\.complaint/);
assert.match(template,/id="em-pdf-from" type="date"/);
assert.match(template,/id="em-pdf-to" type="date"/);
assert.match(emotion,/allForExport\(from\?'all':el\('em-period'\)\.value\)/);
assert.match(emotion,/timeZone:'Europe\/Berlin'/);
assert.match(css,/@page \{size:A4 landscape/);
assert.match(css,/break-inside:avoid/);
assert.match(template,/id="em-stats-detail"/);
assert.match(emotion,/if\(from\)app\.classList\.add\('kst-print-custom-range'\)/);
assert.match(emotion,/classList\.remove\('kst-print-emotion','kst-print-custom-range'\)/);
assert.match(css,/kst-print-custom-range #em-stats-detail \{display:none!important;\}/);
assert.match(template,/id="printFilteredStats"/);
assert.match(client,/\$\('#printFilteredStats'\)\.onclick=\(\)=>\{/);
assert.match(client,/if\(\$\('#t-s'\)\.hidden\|\|!sessionCurrent\(epoch\)\)return;\s*preparePrintMatrix\(\)/);
assert.match(client,/if\(\$\('#t-s'\)\.hidden&&!\$\('#app-content'\)\.classList\.contains\('kst-print-stats'\)\)return;/);
assert.match(template,/class="kst-emotion-pdf-dates"/);
assert.match(css,/kst-emotion-pdf-dates \{display:grid;grid-template-columns:max-content minmax\(0,1fr\) max-content minmax\(0,1fr\)/);
assert.match(css,/kst-emotion-pdf-dates input\[type=date\] \{box-sizing:border-box;width:100%;min-width:0;/);
assert.doesNotMatch(css,/kst-emotion-pdf-dates \{[^}]*overflow-x:auto/);
assert.match(emotion,/printing\?\['Datum','Vorher','Situation','Gedanken','Verhalten','Gefühle'\]/);
assert.match(emotion,/if\(!printing\)\{/);
assert.match(emotion,/classList\.add\('kst-print-emotion'\);renderHistory\(\)/);
assert.doesNotMatch(css, /#t-m:not\(\[hidden\]\)\s*\{[^}]*display:block/);
assert.match(css,/kst-emotion-table \{width:100%;min-width:0;/);
assert.match(css,/@media\(max-width:900px\)/);
assert.match(css,/kst-emotion-table td::before \{content:attr\(data-label\)/);
assert.match(emotion,/dateCell\.dataset\.label='Datum'/);
assert.match(emotion,/feelings\.dataset\.label='Gefühle'/);
assert.match(css,/kst-print-emotion \.kst-emotion-table td::before \{content:none!important;\}/);
console.log('Version250FeaturesTest: symptom, zero pain and emotion PDF contracts OK');
