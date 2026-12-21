/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// Share only in-flight reads. Completed data and revision checks stay with the caller.
(() => {
 'use strict';
 function create() {
  const pending=new Map();
  function run(key,load) {
   if(pending.has(key))return pending.get(key);
   // The existing async loader starts immediately and returns a promise.
   const task=load().finally(()=>pending.delete(key));
   pending.set(key,task);
   return task;
  }
  return Object.freeze({run});
 }
 window.KSTReadTaskCoordinator=Object.freeze({create});
})();
