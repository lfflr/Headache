/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const box={window:{},console};vm.runInNewContext(fs.readFileSync(__dirname+'/../js/analysis-details.js','utf8'),box);
const create=box.window.KSTAnalysisDetails.create;
const details=()=>({open:false,handlers:[],parentElement:null,addEventListener(_,fn){this.handlers.push(fn)},toggle(){for(const fn of this.handlers)fn()}});
const a=details(),b=details();
const one={dataset:{kstLazy:'one'},innerHTML:'',closest(){return a}};
const two={dataset:{kstLazy:'two'},innerHTML:'',closest(){return b}};
const root={querySelectorAll(){return [one,two]}};
let calls=0;const first=create();first.defer('one',()=>{calls++;return 'first filter'});first.defer('two',()=>{calls++;return 'print details'});
first.bind(root);assert.equal(calls,0,'closed details do no rendering');
a.open=true;a.toggle();assert.equal(calls,1);assert.equal(one.innerHTML,'first filter');
a.open=false;a.toggle();a.open=true;a.toggle();assert.equal(calls,1,'reopening reuses this generation');
first.materializeAll();assert.equal(calls,2,'printing renders remaining factories once');
first.materializeAll();assert.equal(calls,2);
const c=details(),three={dataset:{kstLazy:'one'},innerHTML:'',closest(){return c}},newRoot={querySelectorAll(){return [three]}};
const second=create();second.defer('one',()=>{calls++;return 'second filter'});second.bind(newRoot);assert.equal(calls,2);
c.open=true;c.toggle();assert.equal(three.innerHTML,'second filter','new filters get a fresh factory registry');
console.log('AnalysisDetailsTest: no closed-section rendering, once per generation, filters and complete print materialization passed');
