/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert=require('node:assert/strict'),{average}=require('../js/pain-progression.js');
const start='2026-11-15T10:00',a={start,pain:4,painProgress:[{at:'2026-11-15T10:10',pain:2},{at:'2026-11-15T10:50',pain:4}]},b={start,pain:8,painProgress:[{at:'2026-11-15T11:00',pain:9},{at:'2026-11-15T13:00',pain:0}]};
assert.deepEqual(average([a,b]).points,[{hour:0,count:2,mean:6},{hour:1,count:2,mean:6},{hour:3,count:1,mean:0}]);
assert.deepEqual(average([]).points,[]);
assert.equal(average([{start,pain:0}]).points[0].mean,0);
assert.equal(average([{start,pain:4,painProgress:[{at:'2026-11-15T09:00',pain:8},{at:'invalid',pain:1}]}]).points.length,1);
assert.equal(average([{start,pain:4},b]).points[1].count,1,'missing measurements do not become zeros');
console.log('PainProgressionTest: aligned hours, equal attack weighting, exact-hour boundary, missing intervals and real zero passed');
