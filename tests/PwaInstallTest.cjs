/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/../js/pwa-install.js','utf8');
function setup(standalone=false){
 const listeners={},button={hidden:true,disabled:false,addEventListener:(key,fn)=>listeners[key]=fn};
 const installed={},manual={};
 const panel={querySelector:key=>key==='[data-pwa-installed]'?installed:manual};
 const document={readyState:'complete',getElementById:id=>id==='kst-pwa-install'?panel:button};
 const window={matchMedia:()=>({matches:false}),addEventListener:(key,fn)=>listeners[key]=fn};
 vm.runInNewContext(source,{document,window,navigator:{standalone}});
 return {listeners,button,installed,manual};
}
(async()=>{
 const a=setup();
 assert.equal(a.manual.hidden,false);
 assert.equal(a.button.hidden,true);
 let prevented=false,prompted=false;
 a.listeners.beforeinstallprompt({preventDefault(){prevented=true},async prompt(){prompted=true},userChoice:Promise.resolve({outcome:'dismissed'})});
 assert.equal(prevented,true);
 assert.equal(a.button.hidden,false);
 await a.listeners.click();
 assert.equal(prompted,true);
 assert.equal(a.button.hidden,true);
 assert.equal(a.manual.hidden,false);
 assert.equal(setup(true).installed.hidden,false);
 assert.equal(setup(true).manual.hidden,true);
 console.log('PwaInstallTest: manual fallback, prompt, dismissal and iOS standalone');
})().catch(error=>{console.error(error);process.exitCode=1});
