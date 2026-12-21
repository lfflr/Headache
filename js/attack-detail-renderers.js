/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// Attack detail presentation only. Calculations are delegated to KstPainProgress.
(() => {
 'use strict';
 function create({esc,fdt,nf,average}) {
  function onlineAttackDetails(attacks){
   const documented=attacks.filter(a=>(a.painProgress||[]).length||(a.characters||[]).length||a.endedAt||window.KSTClinical.text(a)||(a.meds||[]).some(m=>(m.intakes||[]).some(d=>d.dose||d.route)));
   const ended=attacks.filter(a=>a.endedAt).length,withProgress=attacks.filter(a=>(a.painProgress||[]).length).length;
   const info='<p class="mu">'+withProgress+' von '+attacks.length+' Attacken mit zusätzlichen Schmerzangaben; '+ended+' mit ausdrücklich markiertem Ende. Ohne Endmarkierung wird kein Ende angenommen. Es gelten die gewählten Auswertungsfilter.</p>';
   if(!documented.length)return info+'<p class="mu">Noch keine neuen Attackendetails dokumentiert.</p>';
   return info+'<div class="wrap"><table class="kst-online-attack-table"><thead><tr><th>Beginn</th><th>Schmerzcharakter</th><th>Schmerzwerte (Datum/Uhrzeit · 0–10)</th><th>Ende</th><th>Dauer (h)</th><th>Phasen / Alltagsbeeinträchtigung</th><th>Medikation: Dosis und Form</th></tr></thead><tbody>'+documented.map(a=>{
   const points=[...(a.pain==null?[]:[{at:a.start,pain:a.pain}]),...(a.painProgress||[])].sort((a,b)=>String(a.at).localeCompare(String(b.at)));
   return '<tr><td>'+esc(fdt(new Date(a.start)))+'</td><td>'+esc((a.characters||[]).join(', ')||'–')+'</td><td><ul>'+points.map(p=>'<li>'+esc(fdt(new Date(p.at)))+' · '+esc(p.pain)+'/10</li>').join('')+'</ul></td><td>'+esc(a.endedAt?fdt(new Date(a.endedAt)):'Nicht markiert')+'</td><td>'+esc(nf(Number(a.hours)))+(a.endedAt?' (berechnet)':' (erfasst)')+'</td><td>'+(window.KSTClinical.summary(a,esc)||'–')+'</td><td>'+(a.meds||[]).flatMap(m=>(m.intakes||[]).map(d=>esc(m.n)+' · '+esc(d.at)+' · '+esc(d.dose||'Dosis offen')+' · '+esc(window.KSTMedication?.routes[d.route]||'Form offen'))).join('<br>')+'</td></tr>';
   }).join('')+'</tbody></table></div>';
  }
  function averageProgressView(attacks){
   const result=average(attacks),points=result.points;
   if(!points.length)return '<p class="mu">Keine Schmerzwerte im gewählten Zeitraum vorhanden.</p>';
   const max=Math.max(1,points[points.length-1].hour),x=h=>40+500*h/max,y=v=>180-15*v;
   let paths='',previous=null;
   for(const point of points){
    if(previous&&point.hour===previous.hour+1)paths+='<line x1="'+x(previous.hour)+'" y1="'+y(previous.mean)+'" x2="'+x(point.hour)+'" y2="'+y(point.mean)+'" stroke="var(--ac)" stroke-width="2"/>';
    paths+='<circle cx="'+x(point.hour)+'" cy="'+y(point.mean)+'" r="4" fill="var(--ac)"><title>'+esc(point.hour===0?'Beginn':point.hour+' Stunden')+': '+esc(nf(point.mean))+'/10 · '+point.count+' Attacken</title></circle>';previous=point;
   }
   return '<p class="mu">Attacken am Beginn ausgerichtet. 0 = Beginn; danach Messungen je Stunde (z. B. &gt;0 bis 1 Stunde). Zuerst Mittelwert je Attacke und Stunde, danach über die Attacken: häufigere Messungen erhalten kein höheres Gewicht. Fehlende Werte werden weder ergänzt noch als null gewertet. Keine Interpolation; Lücken bleiben offen. Unterschiedliche Attacken können zu den einzelnen Stunden beitragen.</p>'+
   '<svg viewBox="0 0 580 230" role="img" aria-label="Durchschnittlicher Schmerzverlauf nach Stunden seit Attackenbeginn" style="width:100%;max-width:760px"><line x1="40" y1="180" x2="540" y2="180" stroke="currentColor"/><text x="5" y="35" fill="currentColor">10</text><text x="15" y="185" fill="currentColor">0</text><text x="30" y="205" fill="currentColor">0 h</text><text x="510" y="205" fill="currentColor">'+max+' h</text><text x="170" y="227" fill="currentColor">Stunden seit Beginn</text>'+paths+'</svg>'+
   '<div class="wrap"><table><thead><tr><th>Zeit seit Beginn</th><th>Ø Schmerzstärke (0–10)</th><th>Beitragende Attacken</th></tr></thead><tbody>'+points.map(p=>'<tr><td>'+esc(p.hour===0?'Beginn':(p.hour-1)+'–'+p.hour+' h')+'</td><td>'+esc(nf(p.mean))+'</td><td>'+p.count+'</td></tr>').join('')+'</tbody></table></div>';
  }
  function progressView(a){const points=[...(a.pain==null?[]:[{at:a.start,pain:a.pain}]),...(a.painProgress||[])].sort((a,b)=>a.at.localeCompare(b.at));
   if(points.length<2)return '';
   const times=points.map(p=>new Date(p.at).getTime()),span=Math.max(1,times[times.length-1]-times[0]);
   const coords=points.map((p,i)=>(20+460*(times[i]-times[0])/span)+','+(110-10*p.pain)).join(' ');
   return '<details><summary>Schmerzverlauf ('+points.length+' Werte)</summary><svg viewBox="0 0 500 130" role="img" aria-label="Zeitlicher Schmerzverlauf von 0 bis 10" style="width:100%;max-width:560px"><text x="0" y="13" fill="currentColor">10</text><text x="0" y="113" fill="currentColor">0</text><polyline points="'+coords+'" fill="none" stroke="var(--ac)" stroke-width="2"/></svg><ul>'+points.map(p=>'<li>'+esc(fdt(new Date(p.at)))+': '+esc(p.pain)+'/10</li>').join('')+'</ul></details>';
  }
  return Object.freeze({onlineAttackDetails,averageProgressView,progressView});
 }
 window.KSTAttackDetailViews=Object.freeze({create});
})();
