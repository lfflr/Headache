/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// Existing 48-hour end and pain measurement validation rules, without UI state.
(function(root){
 'use strict';
 function canEnd(a,now=Date.now()) {const age=now-new Date(a.start).getTime();return !a.endedAt&&Number.isFinite(age)&&age>=0&&age<=48*3600000;}
 function progressValid(a){const start=new Date(a.start).getTime(),end=a.endedAt?new Date(a.endedAt).getTime():Date.now()+300000;
  return Number.isFinite(start)&&Number.isFinite(end)&&(!a.endedAt||(end>start&&end-start<=48*3600000))&&(a.painProgress||[]).every(p=>Number.isInteger(p.pain)&&p.pain>=0&&p.pain<=10&&new Date(p.at).getTime()>=start&&new Date(p.at).getTime()<=end);}
 function hasCloseAttack(start,attacks){const at=new Date(start).getTime();
  return attacks.some(a=>Math.abs(new Date(a.start).getTime()-at)<3600000);}
 const api=Object.freeze({canEnd,progressValid,hasCloseAttack});
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 else root.KSTAttackProgressValidation=api;
})(typeof window!=='undefined'?window:globalThis);
