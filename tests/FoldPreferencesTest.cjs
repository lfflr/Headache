/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const box={window:{}};
vm.runInNewContext(fs.readFileSync(__dirname+'/../js/helpers.js','utf8'),box);
const create=box.window.KSTUtils.createFoldPreferences;
const saved=new Map();
const storage={getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value)};
let prefs=create(storage,'account-a',['main','nested']);
prefs.remember([['main',true],['nested',false],['health-data','secret']]);
assert.deepEqual(JSON.parse(saved.get('account-a')),{main:true,nested:false});
prefs=create(storage,'account-a',['main','nested']);
assert.equal(prefs.get('main'),true);assert.equal(prefs.get('nested'),false);
prefs.remember([['main',false],['nested',true]]);
assert.equal(create(storage,'account-a',['main','nested']).get('main'),false,'closing survives reload too');
assert.equal(create(storage,'account-b',['main','nested']).get('main'),undefined,'separate account key');
saved.set('invalid','not json');assert.equal(create(storage,'invalid',['main']).get('main'),undefined);
saved.set('invalid',JSON.stringify({main:'true',nested:true,unknown:true}));
assert.equal(create(storage,'invalid',['main']).get('main'),undefined,'invalid types ignored');
const blocked=create({getItem(){throw Error('blocked')},setItem(){throw Error('full')}},'key',['main']);
blocked.remember([['main',true]]);assert.equal(blocked.get('main'),true,'storage errors retain in-memory state');
const absent=create(null,'key',['main']);absent.remember([['main',false]]);assert.equal(absent.get('main'),false);
console.log('FoldPreferencesTest: durable open/closed state, account separation, allowlist, corrupt/blocked/full storage passed');
