/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
(function(root){
 'use strict';
 // Equal weight per attack: average its actual measurements within an hour
 // first, then average those attack means. No interpolation or invented zeros.
 function average(attacks){
  const totals=new Map();let contributing=0;
  for(const attack of attacks){
   const start=new Date(attack.start).getTime();if(!Number.isFinite(start))continue;
   const bins=new Map();
   const add=(hour,pain)=>{if(!Number.isFinite(pain)||pain<0||pain>10)return;const v=bins.get(hour)||[];v.push(pain);bins.set(hour,v);};
   if(typeof attack.pain==='number')add(0,attack.pain);
   for(const point of attack.painProgress||[]){
    const elapsed=(new Date(point.at).getTime()-start)/3600000;
    if(!Number.isFinite(elapsed)||elapsed<=0||typeof point.pain!=='number')continue;
    add(Math.ceil(elapsed),point.pain);
   }
   if(!bins.size)continue;contributing++;
   for(const[hour,values]of bins){const v=totals.get(hour)||[];v.push(values.reduce((a,b)=>a+b,0)/values.length);totals.set(hour,v);}
  }
  return{attacks:contributing,points:[...totals].sort((a,b)=>a[0]-b[0]).map(([hour,values])=>({hour,count:values.length,mean:values.reduce((a,b)=>a+b,0)/values.length}))};
 }
 const api=Object.freeze({average});if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.KstPainProgress=api;
})(typeof window!=='undefined'?window:globalThis);
