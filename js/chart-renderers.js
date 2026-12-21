/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// Pure chart HTML renderers, decoupled from diary state and Nextcloud services.
// Dependencies are supplied by main.js to preserve the existing formatting.
(() => {
 'use strict';
 function create({esc,nf,wdOf,fd}) {
  function line(lab,ser,mxo,attackDays=[],rightAxis=false,{format=nf,label='Verlauf; farbige Hintergründe markieren Zeiträume mit Attacken'}={}){
   const n=lab.length,W=640,H=170,Rr=rightAxis?92:12,T=16,Bt=24;
   const mx=mxo||Math.max(1,...ser.flatMap(s=>s.v.filter(x=>x!=null)));
   const L=Math.max(34,...Array.from({length:5},(_,k)=>format(mx*k/4).length*6+10));
   const x=i=>L+(n<2?(W-L-Rr)/2:i*(W-L-Rr)/(n-1)),y=v=>T+(H-T-Bt)*(1-v/mx);
   let s='<div class="kst-timeline-chart"><svg viewBox="0 0 '+W+' '+H+'" style="min-width:'+W+'px" class="ch" role="img" aria-label="'+esc(label)+'">';
   attackDays.forEach((count,i)=>{if(count>0){const w=(W-L-Rr)/Math.max(1,n);s+='<rect x="'+Math.max(L,x(i)-w/2)+'" y="'+T+'" width="'+w+'" height="'+(H-T-Bt)+'" class="kst-attack-band"><title>'+esc(lab[i])+': '+count+' Attackentag(e)</title></rect>'}});
   for(let k=0;k<=4;k++){const v=mx*k/4,yy=y(v);s+='<line x1="'+L+'" x2="'+(W-Rr)+'" y1="'+yy+'" y2="'+yy+'" class="gr"/><text x="'+(L-5)+'" y="'+(yy+3)+'" class="lb" text-anchor="end">'+esc(format(v))+'</text>'}
   if(rightAxis)['Erschöpft','Müde','Normal','Gut','Top'].forEach((label,i)=>{const yy=T+(H-T-Bt)*i/4;s+='<text x="'+(W-Rr+6)+'" y="'+(yy+3)+'" class="lb">'+(i+1)+' '+label+'</text>'});
   const st=Math.max(1,Math.ceil(n/Math.floor(W/54)));lab.forEach((l,i)=>{if(i%st===0)s+='<text x="'+x(i)+'" y="'+(H-7)+'" class="lb'+(i%(st*2)?' kst-chart-extra-tick':'')+'" text-anchor="'+(i===0?'start':i===n-1?'end':'middle')+'">'+esc(l)+'</text>'});
   ser.forEach(se=>{let d='',pen=false;
    const seriesY=rightAxis&&se.axis==='right'?v=>T+(H-T-Bt)*(v-1)/4:y;
    se.v.forEach((v,i)=>{if(v==null){pen=false;return}d+=(pen?'L':'M')+x(i)+' '+seriesY(v);pen=true});
    if(!se.pointsOnly)s+='<path d="'+d+'" style="fill:none;stroke:'+se.c+';opacity:'+(se.opacity??1)+'" stroke-width="'+(se.width??2.5)+'"'+(se.dash?' stroke-dasharray="'+se.dash+'"':'')+' stroke-linejoin="round"/>';
    se.v.forEach((v,i)=>{if(v==null)return;s+='<circle cx="'+x(i)+'" cy="'+seriesY(v)+'" r="'+(se.radius??3)+'" style="fill:'+se.c+';opacity:'+(se.opacity??1)+'"><title>'+esc(lab[i]+(se.label?' · '+se.label:'')+': '+format(v))+'</title></circle>';
     if(n<=14&&se.valueLabels!==false)s+='<text x="'+x(i)+'" y="'+(seriesY(v)-7)+'" class="lb v" text-anchor="'+(i===0?'start':i===n-1?'end':'middle')+'" style="fill:'+se.c+'">'+esc(format(v))+'</text>'})});
   return s+'</svg></div>';
  }
  function vbars(lab,v,c){
   const W=640,H=140,L=30,Rr=8,T=14,Bt=22,n=lab.length,mx=Math.max(1,...v),bw=(W-L-Rr)/n,st=Math.ceil(n/12);
   let s='<svg viewBox="0 0 '+W+' '+H+'" class="ch" role="img"><line x1="'+L+'" x2="'+(W-Rr)+'" y1="'+(H-Bt)+'" y2="'+(H-Bt)+'" class="gr"/><text x="'+(L-5)+'" y="'+(T+3)+'" class="lb" text-anchor="end">'+mx+'</text><text x="'+(L-5)+'" y="'+(H-Bt+3)+'" class="lb" text-anchor="end">0</text>';
   v.forEach((x,i)=>{const h=(H-T-Bt)*x/mx,cx=L+i*bw+bw/2;
    s+='<rect x="'+(cx-bw*.35)+'" y="'+(H-Bt-h)+'" width="'+bw*.7+'" height="'+h+'" rx="2" style="fill:'+c+'"><title>'+lab[i]+': '+x+'</title></rect>';
    if(i%st===0)s+='<text x="'+cx+'" y="'+(H-7)+'" class="lb'+(i%(st*2)?' kst-chart-extra-tick':'')+'" text-anchor="'+(i===0?'start':i===n-1?'end':'middle')+'">'+esc(lab[i])+'</text>'});
   return s+'</svg>';
  }
  function hbars(items,mx,cls){
   return items.length?'<div class="'+(cls||'')+'">'+items.map(i=>'<div class="hb"><span class="hl">'+esc(i.l)+'</span><div class="hbw"><i style="width:'+Math.min(100,i.a/mx*100)+'%"></i>'+(i.b!=null?'<i class="b2" style="width:'+Math.min(100,i.b/mx*100)+'%"></i>':'')+'</div><b>'+i.t+'</b></div>').join('')+'</div>':'<p class="mu">Keine Daten für diese Auswahl.</p>';
  }
  function heat(R){
   const rows=R.slice(-182);if(!rows.length)return'';
   const cells=Array(wdOf(rows[0].d)).fill('<i class="hc p"></i>').concat(rows.map(r=>{
    const t=fd(r.d)+(r.pain?': Stärke '+r.pain:r.rec?': kein Kopfschmerz':': nicht erfasst');
    return '<i class="hc'+(r.pain?'':r.rec?' z':' e')+'"'+(r.pain?' style="background:var(--c1);opacity:'+(.25+r.pain*.075)+'"':'')+' title="'+t+'"></i>'}));
   return '<div class="heat" style="--kst-heat-columns:'+Math.ceil(cells.length/7)+'">'+cells.join('')+'</div><p class="mu" style="margin:6px 0 0">Jede Spalte ist eine Woche (Mo–So), je dunkler, desto stärker. Gestrichelt: nicht erfasst.</p>';
  }
  function groupedBars(lab,series,overlay=null){
   const W=640,H=190,T=18,B=28,R=16,n=lab.length;
   const valid=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
   const mx=Math.max(1,...series.flatMap(s=>s.v.filter(valid)),...(overlay?.v||[]).filter(valid));
   const L=Math.max(40,...Array.from({length:5},(_,i)=>nf(mx*i/4).length*6+10));
   const plot=W-L-R,group=plot/Math.max(1,n),bar=Math.min(28,group*.72/Math.max(1,series.length));
   const x=i=>L+group*(i+.5),y=v=>T+(H-T-B)*(1-v/mx);
   let html='<div class="kst-timeline-chart"><svg viewBox="0 0 '+W+' '+H+'" style="min-width:'+W+'px" class="ch kst-grouped-bars" role="img" aria-label="Säulendiagramm mit getrennten Messreihen">';
   for(let k=0;k<=4;k++){const v=mx*k/4,yy=y(v);html+='<line class="gr" x1="'+L+'" x2="'+(W-R)+'" y1="'+yy+'" y2="'+yy+'"/><text class="lb" x="'+(L-6)+'" y="'+(yy+3)+'" text-anchor="end">'+esc(nf(v))+'</text>'}
   series.forEach((s,j)=>s.v.forEach((v,i)=>{
    if(!valid(v))return;const xx=x(i)+(j-series.length/2)*bar;
    html+='<rect class="kst-activity-bar" x="'+xx+'" y="'+y(v)+'" width="'+Math.max(1,bar-2)+'" height="'+(H-B-y(v))+'" fill="'+s.c+'"><title>'+esc(lab[i])+' · '+esc(s.label)+': '+esc(nf(v))+'</title></rect>';
    if(v===0)html+='<circle class="kst-zero-marker" cx="'+(xx+(bar-2)/2)+'" cy="'+(H-B)+'" r="2" fill="'+s.c+'"><title>'+esc(lab[i])+' · '+esc(s.label)+': 0</title></circle>';
   }));
   if(overlay){let path='',pen=false;overlay.v.forEach((v,i)=>{if(!valid(v)){pen=false;return}path+=(pen?'L':'M')+x(i)+' '+y(v);pen=true});html+='<path d="'+path+'" fill="none" stroke="'+overlay.c+'" stroke-width="2"/>';overlay.v.forEach((v,i)=>{if(valid(v))html+='<circle cx="'+x(i)+'" cy="'+y(v)+'" r="2.5" fill="'+overlay.c+'"><title>'+esc(lab[i])+' · '+esc(overlay.label)+': '+esc(nf(v))+'</title></circle>'})}
   const step=Math.max(1,Math.ceil(n/10));lab.forEach((label,i)=>{if(i%step===0)html+='<text class="lb'+(i%(step*2)?' kst-chart-extra-tick':'')+'" x="'+x(i)+'" y="'+(H-7)+'" text-anchor="middle">'+esc(label)+'</text>'});
   return html+'</svg></div>';
  }
  return Object.freeze({line,vbars,hbars,heat,groupedBars});
 }
 window.KSTCharts=Object.freeze({create});
})();
