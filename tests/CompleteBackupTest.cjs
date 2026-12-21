/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
const assert=require('node:assert/strict');
const backup=require('../js/complete-backup.js');
(async()=>{
 const diary={days:{'2026-01-02':{}},attacks:[],legacy:[],garminHistory:{}};
 const row={id:'a'.repeat(32),ts:'2026-01-02T10:00:00Z',emotions:[{name:'Ruhe',pct:20}],davor:'',situation:'',gedanken:'',verhalten:''};
 const file=await backup.collect(diary,async()=>[row]);
 assert.deepEqual(Object.keys(file).sort(),['diary','emotions','exportedAt','note','schema']);
 const result=backup.restoreSections(JSON.parse(JSON.stringify(file)));
 assert.deepEqual(result.diary,diary);
 assert.deepEqual(result.emotions.entries,[row]);
 assert.deepEqual(result.counts,{days:1,attacks:0,garminDays:0,emotions:1});
 assert.throws(()=>backup.restoreSections({...file,schema:'foreign'}));
 assert.throws(()=>backup.restoreSections({...file,emotions:[row,row]}));
 await assert.rejects(backup.collect(diary,async()=>{throw Error('offline')}));
})().catch(error=>{console.error(error);process.exitCode=1});
