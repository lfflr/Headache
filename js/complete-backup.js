/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 */
((root) => {
 'use strict';
 const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 const clone=x=>JSON.parse(JSON.stringify(x));
 const validUtc=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(x)
  &&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().replace('.000Z','Z')===x;
 function build(diary,exportedAt,emotions){
  if(!object(diary)||!object(diary.days)||!Array.isArray(diary.attacks)
      ||!object(diary.garminHistory)||!Array.isArray(diary.legacy))throw new Error('Ungültiger vollständiger Tagebuch-Snapshot.');
  if(!Array.isArray(emotions)||emotions.length>5000
     ||emotions.some(row=>!object(row)||typeof row.id!=='string'||typeof row.ts!=='string'||!Array.isArray(row.emotions)))
   throw new Error('Emotionstagebuch nicht vollständig lesbar.');
  return {schema:'headache-complete-v1',exportedAt,
   note:'Gesamtexport. Assistierter Gesamtrückimport verfügbar. Die Bereiche werden getrennt und nicht global atomar importiert; bei Fehlern bleiben bereits importierte Bereiche erhalten.',
   diary:clone(diary),emotions:clone(emotions)};
 }
 async function collect(diary,loadEmotions){
  if(typeof loadEmotions!=='function')throw new Error('Emotionstagebuch-Abruf fehlt.');
  const emotions=await loadEmotions();
  return build(diary,new Date().toISOString(),emotions);
 }
 function restoreSections(bundle){
  if(!object(bundle)||bundle.schema!=='headache-complete-v1'
     ||!object(bundle.diary)||!object(bundle.diary.days)||!Array.isArray(bundle.diary.attacks)
     ||!object(bundle.diary.garminHistory)||!Array.isArray(bundle.diary.legacy)
     ||!Array.isArray(bundle.emotions))
   throw new Error('Ungültige oder nicht unterstützte Gesamtsicherung.');
  if(bundle.emotions.length>5000)throw new Error('Zu viele Emotionseinträge (maximal 5000).');
  const emotionIds=new Set();
  for(const entry of bundle.emotions){
   if(!object(entry)||typeof entry.id!=='string'||!/^[a-f0-9]{32}$/.test(entry.id)
      ||emotionIds.has(entry.id)||!validUtc(entry.ts)
      ||!Array.isArray(entry.emotions)||entry.emotions.length>40
      ||['davor','situation','gedanken','verhalten'].some(k=>typeof entry[k]!=='string'||entry[k].length>500)
      ||entry.emotions.some(e=>!object(e)||typeof e.name!=='string'||!e.name.trim()||e.name.length>80
         ||!Number.isInteger(e.pct)||e.pct<0||e.pct>100))
    throw new Error('Ungültiger oder doppelter Emotionseintrag.');
   emotionIds.add(entry.id);
  }
  const emotions={schema:'kst-emotion-backup-v1',entries:clone(bundle.emotions)};
  return {diary:clone(bundle.diary),emotions,
   counts:{days:Object.keys(bundle.diary.days).length,attacks:bundle.diary.attacks.length,
    garminDays:Object.keys(bundle.diary.garminHistory).length,emotions:emotions.entries.length}};
 }
 function download(bundle){
  const json=JSON.stringify(bundle,null,2);
  const url=URL.createObjectURL(new Blob([json],{type:'application/json;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;
  link.download='headache-gesamtexport-'+bundle.exportedAt.slice(0,10)+'.json';
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 const api=Object.freeze({build,collect,restoreSections,download});
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 else root.KSTCompleteBackup=api;
})(typeof window!=='undefined'?window:globalThis);
