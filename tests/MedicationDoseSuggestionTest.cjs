/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const dose=require('../js/medication-dose-suggestion.js');
const key=name=>{
 const n=String(name||'').trim().toLowerCase();
 return ['ibu','ibuprofen','imigran','sumatriptan'].includes(n)
  ?(['ibu','ibuprofen'].includes(n)?'ibuprofen':'sumatriptan'):n;
};
const attacks=[
 {start:'2026-11-10T11:00',meds:[{n:'Ibuprofen',intakes:[
  {at:'2026-11-10T11:30',dose:'400 mg',route:'oral'},
  {at:'2026-11-10T13:30',dose:'600 mg',route:'rectal'}]}]},
 {start:'2026-11-12T09:00',meds:[{n:'IBU',intakes:[
  {at:'2026-11-12T10:00',dose:' 200 mg ',route:'nasal'},
  {at:'2026-11-12T12:00',dose:'',route:'injection'}]}]},
 {start:'2026-11-08T09:00',meds:[{n:'Sumatriptan',intakes:[
  {at:'2026-11-08T09:20',dose:'50 mg',route:'oral'}]}]},
];
assert.equal(dose.lastDose(attacks,'Ibuprofen',key),'200 mg');
assert.equal(dose.lastDose([...attacks].reverse(),'ibu',key),'200 mg');
assert.equal(dose.lastDose(attacks,'Imigran',key),'50 mg');
assert.equal(dose.lastDose(attacks,'Metamizol',key),'');
assert.deepEqual(dose.lastIntake(attacks,'IBU',key),{dose:'200 mg',route:'injection'});
assert.deepEqual(dose.lastIntake(attacks,'Imigran',key),{dose:'50 mg',route:'oral'});
assert.deepEqual(dose.lastIntake(attacks,'Metamizol',key),{dose:'',route:''});
assert.deepEqual(dose.lastIntake([{meds:[{n:'IBU',intakes:[{at:'2026-11-13T10:00',dose:'100 mg',route:'invalid'},{at:'2026-11-12T10:00',route:'nasal'}]}]}],'IBU',key),{dose:'100 mg',route:'nasal'});
assert.deepEqual(dose.lastIntake([{meds:[{n:'IBU',intakes:[{at:'2099-11-13T10:00',dose:'900 mg',route:'rectal'}]}]}],'IBU',key),{dose:'',route:''});

assert.equal(dose.lastDose([{meds:[{n:'ibu',intakes:[{at:'2099-01-01T12:00',dose:'900 mg'}]}]},...attacks],'ibu',key),'200 mg');
assert.equal(dose.lastDose([], 'ibu',key),'');
assert.equal(dose.lastDose([{meds:[{n:'ibu',intakes:[{at:'',dose:'800 mg'}]}]}],'ibu',key),'');
assert.equal(dose.lastDose([{meds:[{n:'ibu',intakes:[{at:'2026-11-12T10:00',dose:'a'.repeat(81)}]}]}],'ibu',key),'');
const main=fs.readFileSync(path.join(__dirname,'../js/main.js'),'utf8');
const page=fs.readFileSync(path.join(__dirname,'../lib/Controller/PageController.php'),'utf8');
assert.match(main,/Obere Kopfhälfte/);
assert.match(main,/KSTMedicationDoseSuggestion\.lastIntake\(db\.attacks,n,window\.KSTMedication\.selectionKey\)/);
assert.match(page,/medication-dose-suggestion/);
console.log('MedicationDoseSuggestionTest: last dose and administration route, aliases, missing/invalid/future values and UI integration passed');
