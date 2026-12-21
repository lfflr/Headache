/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
(function(root){
 'use strict';
 const model=typeof module!=='undefined'&&module.exports?require('./pain-period-analysis.js'):root.KSTPainPeriod;
 function render(attacks,from,to,groupChoice,rangeChoice,{line,nf,fd,card}){
  const count=(Date.parse(to+'T12:00:00Z')-Date.parse(from+'T12:00:00Z'))/86400000+1;
  const group=groupChoice==='auto'?(count<=31?'day':count<=180?'week':'month'):groupChoice;
  const report=model.analyse(attacks,from,to,group),rows=model.timeline(report);
  const display=n=>n===null?'–':nf(n);
  const button=(key,title,current,attribute)=>'<button type="button" class="chip'+(key===current?' on':'')+'" aria-pressed="'+(key===current?'true':'false')+'" '+attribute+'="'+key+'">'+title+'</button>';
  const buttons=(items,current,attribute)=>items.map(([key,label])=>button(key,label,current,attribute)).join('');
  // Dates come exclusively from the shared analysis filter; only grouping is local.
  const controls='<div class="kst-pain-period-controls"><div><strong>Gruppierung:</strong> <span class="chips">'+buttons([['auto','Auto'],['day','Tag'],['week','Woche'],['month','Monat']],groupChoice,'data-pain-group')+'</span></div></div>';
  const selection='<p class="mu kst-pain-period-selection" role="status">Auswahl: '+fd(from)+' – '+fd(to)+' · '+report.attacks+' Attacke(n), davon '+report.weightedAttacks+' mit zeitgewichteter Messung.</p>';
  const kpis='<div class="kpis kst-pain-period-kpis">'+
   '<div class="kpi"><b>'+display(report.initial)+'</b><span>Ø Ausgangsstärke</span></div>'+
   '<div class="kpi"><b>'+display(report.weighted)+'</b><span>Ø zeitgewichtet (geschätzt)</span></div>'+
   '<div class="kpi"><b>'+display(report.highest)+'</b><span>Höchster Messwert</span></div>'+
   '<div class="kpi"><b>'+report.attacks+'</b><span>Attacken · '+report.weightedAttacks+' zeitlich auswertbar</span></div></div>';
  // In a partial first calendar month, show its actual selected start day.
  // Week bins already start at the exact filter boundary.
  const labels=rows.map((r,i)=>{
   const date=i===0?from:(group==='month'?r.key+'-01':r.key);
   return date.slice(8,10)+'.'+date.slice(5,7)+'.';
  });
  // Peaks are behind the solid initial-strength curve; sparse time-weighted
  // estimates are dots (no misleading connected line across missing samples).
  const chart=report.attacks?line(labels,[
   {c:'#8a5ba7',v:rows.map(r=>r.peak),dash:'5 4',opacity:.75,radius:2.5,valueLabels:false},
   {c:'var(--c1)',v:rows.map(r=>r.initial),width:3.2,radius:3.5,valueLabels:false},
   {c:'var(--c2)',v:rows.map(r=>r.weighted),pointsOnly:true,radius:5,valueLabels:false}
  ],10):'<p class="mu">Keine Attacken im ausgewählten Zeitraum.</p>';
  const legend='<div class="lg"><span style="--k:var(--c1)">Ø Ausgangsstärke (Linie)</span><span style="--k:var(--c2)">Ø zeitgewichtet (Punkte)</span><span style="--k:#8a5ba7">Ø Schmerzspitze (gestrichelt)</span></div>';
  const desc='<p class="mu">Zeitraum: '+fd(from)+' – '+fd(to)+'. Es gelten die Attackenfilter der Auswertung; Einzelattacken statt historischer Monatsaggregate. Ausgangsstärke ohne Attacken mit Stärke 0. Schmerzspitze: mittlerer Höchstwert pro Attacke und Gruppe. Alle auswertbaren Attacken zählen gleich häufig.</p>'+
   '<p class="mu">Zeitgewichtete Schätzung zwischen tatsächlichen Messpunkten: '+report.weightedAttacks+' von '+report.attacks+' Attacken auswertbar. Keine Fortschreibung nach der letzten Messung, keine ergänzten Nullwerte.'+(report.dstExcluded?' '+report.dstExcluded+' wegen Zeitumstellung nicht zeitgewichtet.':'')+' Häufigere Messungen bei Schmerzen können den beobachteten Verlauf verzerren. Die Auswahl Tag/Woche/Monat verändert nur die Kurvengruppierung, nicht die Gesamtmittelwerte. Wochen sind kalenderwochenweise gruppiert; der erste Abschnitt beginnt in der Auswertung am ausgewählten Startdatum. Beim ersten unvollständigen Monat und der ersten Teilwoche werden nur Daten ab diesem Datum berücksichtigt.</p>';
  return card('Schmerzstärke im Zeitverlauf','<div id="kst-pain-period" data-period-from="'+from+'" data-period-to="'+to+'">'+controls+selection+kpis+'<div class="kst-pain-period-chart">'+chart+'</div>'+legend+desc+'</div>');
 }
 const api=Object.freeze({render});
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.KSTPainPeriodView=api;
})(typeof window!=='undefined'?window:globalThis);
