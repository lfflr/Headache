/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Descriptive pain averages; no extrapolation beyond documented measurements.
 */
(function(root) {
 'use strict';
 const validPain=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=10;
 const average=values=>values.length?values.reduce((sum,v)=>sum+v,0)/values.length:null;
 function instant(value) {
  if(typeof value!=='string')return null;
  const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if(!m)return null;
  const [y,mo,d,h,mi,sec]=m.slice(1).map(Number),t=Date.UTC(y,mo-1,d,h,mi,sec||0),date=new Date(t);
  if(date.getUTCFullYear()!==y||date.getUTCMonth()!==mo-1||date.getUTCDate()!==d||date.getUTCHours()!==h||date.getUTCMinutes()!==mi)return null;
  return t;
 }
 // Dates are stored as local wall times without a timezone offset. Avoid inventing
 // precise elapsed hours across Europe/Berlin daylight-saving changes.
 const zone=new Intl.DateTimeFormat('en-US',{timeZone:'Europe/Berlin',timeZoneName:'shortOffset'});
 function offset(t) {return zone.formatToParts(new Date(t)).find(p=>p.type==='timeZoneName')?.value||'';}
 function touchesDstChange(from,to) {
  if(offset(from)!==offset(to))return true;
  const day=86400000;
  // A transition may occur between local timestamps whose naive UTC offsets
  // appear identical. Check midnight/noon of every affected calendar day.
  for(let t=Math.floor(from/day)*day;t<=to;t+=day) {
   if(offset(t)!==offset(t+12*3600000))return true;
  }
  return false;
 }
 function analyseAttack(a) {
  if(!a||!validPain(a.pain))return null;
  const start=instant(a.start);
  if(start===null)return null;
  const records=[{t:start,pain:a.pain}];
  if(a.painProgress!==undefined&&a.painProgress!==null&&!Array.isArray(a.painProgress))return null;
  for(const point of a.painProgress||[]){
   const t=instant(point?.at);
   if(t===null||t<=start||!validPain(point.pain))return null;
   records.push({t,pain:point.pain});
  }
  records.sort((a,b)=>a.t-b.t);
  if(records.some((p,i)=>i>0&&p.t===records[i-1].t))return null;
  let area=0,hours=0;
  for(let i=1;i<records.length;i++){
   const left=records[i-1],right=records[i];
   // No false precision when the hour jumps or repeats at a DST boundary.
   if(touchesDstChange(left.t,right.t))return {initial:a.pain,peak:Math.max(...records.map(p=>p.pain)),weighted:null,hours:0,points:records.length,reason:'dst'};
   const duration=(right.t-left.t)/3600000;
   area+=(left.pain+right.pain)/2*duration;hours+=duration;
  }
  return {initial:a.pain,peak:Math.max(...records.map(p=>p.pain)),weighted:hours>0?area/hours:null,hours,points:records.length,reason:hours>0?null:'single'};
 }
 function dayKey(date,group) {
  if(group==='day')return date;
  if(group==='month')return date.slice(0,7);
  // Keep weekly buckets on calendar Mondays as in the other analysis charts.
  // The first (partial) week's axis label shows the actual selected start.
  const t=Date.parse(date+'T12:00:00Z'),weekday=(new Date(t).getUTCDay()+6)%7;
  return new Date(t-weekday*86400000).toISOString().slice(0,10);
 }
 function analyse(attacks,from,to,group='week') {
  if(!['day','week','month'].includes(group))throw Error('Invalid grouping');
  const buckets=new Map(),initial=[],weighted=[],peaks=[];
  let eligible=0,dst=0;
  for(const a of attacks){
   const d=typeof a?.start==='string'?a.start.slice(0,10):'';
   if(d<from||d>to||!/^\d{4}-\d{2}-\d{2}$/.test(d))continue;
   const result=analyseAttack(a);if(!result)continue;
   eligible++;
   if(result.reason==='dst')dst++;
   const key=dayKey(d,group);
   if(!buckets.has(key))buckets.set(key,{key,initial:[],weighted:[],peaks:[],count:0});
   const b=buckets.get(key);b.count++;peaks.push(result.peak);b.peaks.push(result.peak);
   if(result.initial>0){initial.push(result.initial);b.initial.push(result.initial);}
   if(result.weighted!==null){weighted.push(result.weighted);b.weighted.push(result.weighted);}
  }
  const rows=[...buckets.values()].sort((a,b)=>a.key.localeCompare(b.key)).map(b=>({
   key:b.key,initial:average(b.initial),weighted:average(b.weighted),peak:average(b.peaks),
   n:b.count,weightedN:b.weighted.length,maximum:b.peaks.length?Math.max(...b.peaks):null
  }));
  return {rows,initial:average(initial),weighted:average(weighted),highest:peaks.length?Math.max(...peaks):null,
   attacks:eligible,weightedAttacks:weighted.length,dstExcluded:dst,group,from,to};
 }
 function timeline(result) {
  const byKey=new Map(result.rows.map(row=>[row.key,row])),rows=[];
  let cursor=dayKey(result.from,result.group),end=dayKey(result.to,result.group);
  while(cursor<=end&&rows.length<1102){
   rows.push(byKey.get(cursor)||{key:cursor,initial:null,weighted:null,peak:null,n:0,weightedN:0,maximum:null});
   const date=new Date(cursor+'T12:00:00Z');
   if(result.group==='month')date.setUTCMonth(date.getUTCMonth()+1);
   else date.setUTCDate(date.getUTCDate()+(result.group==='week'?7:1));
   cursor=result.group==='month'?date.toISOString().slice(0,7):date.toISOString().slice(0,10);
  }
  return rows;
 }
 const api=Object.freeze({instant,analyseAttack,analyse,timeline});
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 else root.KSTPainPeriod=api;
})(typeof window!=='undefined'?window:globalThis);
