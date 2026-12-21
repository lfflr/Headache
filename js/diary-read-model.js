/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// Read selectors only: the application keeps ownership of data, drafts and caches.
// Getters are resolved per read so replacing a snapshot cannot strand a view on old data.
(() => {
 'use strict';
 function create({getDatabase,getCurrentDay,hasFullSnapshot,getMonthMarkers,getAttackView,getPartialAttackPage,createDay}) {
  function dayEntry(date) {
   return getDatabase().days[date]||createDay();
  }
  function currentDay() {
   return getCurrentDay();
  }
  function calendarMarkers(month) {
   const markers=getMonthMarkers(month);
   const full=hasFullSnapshot();
   const view=full?getAttackView():null;
   return {
    attacks:full?view.dates:(markers?.attacks||new Set()),
    complaints:full?view.complaints:(markers?.complaints||new Set()),
    dayRecorded:date=>Object.prototype.hasOwnProperty.call(getDatabase().days,date)||Boolean(markers?.days.has(date))
   };
  }
  function attackRows() {
   if(hasFullSnapshot()) {
    const all=getAttackView().sorted;
    return {all,total:all.length};
   }
   const partial=getPartialAttackPage();
   return {all:partial.items||[],total:partial.total};
  }
  return Object.freeze({dayEntry,currentDay,calendarMarkers,attackRows});
 }
 window.KSTDiaryReadModel=Object.freeze({create});
})();
