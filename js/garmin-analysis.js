/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/* Wearable durations are seconds. Pure aggregation/rendering; no network or diary writes. */
(() => {
 'use strict';
 const sleepFields=['lightSleepSeconds','deepSleepSeconds','remSleepSeconds','awakeSleepSeconds'];
 const stressFields=['restStressDuration','lowStressDuration','mediumStressDuration','highStressDuration'];
 const fields=[...sleepFields,...stressFields];
 const activityFields=['steps','moderateIntensityMinutes','vigorousIntensityMinutes'];
 const sleepTimingFields=['sleepStartAt','sleepEndAt'];
 const allFields=[...fields,...activityFields,...sleepTimingFields];
 const activityRead=(data,key)=>{
  const n=number(data?.[key]);
  if(key!=='steps'&&(number(data?.moderateIntensityMinutes)??0)+(number(data?.vigorousIntensityMinutes)??0)>1440)return null;
  return activityFields.includes(key)&&n!==null&&n>=0&&n<=(key==='steps'?250000:1440)?n:null;
 };
 const sleepLabels=['Leichtschlaf','Tiefschlaf','REM','Wachzeit'];
 const stressLabels=['Erholung','Niedrig','Mittel','Hoch'];
 const sleepColors=['#5ba8eb','#444ab0','#9463cd','#c76a44'];
 const stressColors=['#2676c8','#d6a649','#e27b29','#bc4d17'];
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const number=value=>value===null||value===undefined||value===''||typeof value==='boolean'||typeof value==='object'?null:
  (typeof value==='string'&&!value.trim()?null:Number.isFinite(Number(value))?Number(value):null);
 const read=(data,key)=>{const n=number(data?.[key]);return n!==null&&n>=0&&n<=86400?n:null};
 const duration=seconds=>{if(seconds===null||seconds===undefined)return '–';const m=Math.round(seconds/60);return Math.floor(m/60)+' h '+String(m%60).padStart(2,'0')+' min'};
 const mean=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
 // Descriptive spread, not an inferential confidence interval: diary days are dependent.
 const spread=values=>{const avg=mean(values);return {n:values.length,mean:avg,
  min:values.length?values.reduce((a,b)=>Math.min(a,b),Infinity):null,
  max:values.length?values.reduce((a,b)=>Math.max(a,b),-Infinity):null,
  sd:values.length>1?Math.sqrt(values.reduce((sum,v)=>sum+(v-avg)**2,0)/(values.length-1)):null};};
 const normalizeLag=lag=>[0,1,2].includes(Number(lag))?Number(lag):0;
 const lagLabel=lag=>['Gleicher Tag (Schlaf: vorausgehende Nacht)','Vortag (Schlaf: eine Nacht früher)','Zwei Vortage (Schlaf: zwei Nächte früher)'][normalizeLag(lag)];
 const sourceDate=(date,previousDate,lag)=>{for(let i=0;i<normalizeLag(lag);i++)date=previousDate(date);return date;};
 const lagOptions=lag=>[0,1,2].map(value=>'<option value="'+value+'"'+(normalizeLag(lag)===value?' selected':'')+'>'+lagLabel(value)+'</option>').join('');
 const distribution=(data,keys)=>{const v=keys.map(k=>read(data,k));return v.every(x=>x!==null)&&v.reduce((a,b)=>a+b,0)<=86400?v:null};
 const summarize=records=>{
  const metrics=fields.map(key=>{const values=records.map(r=>read(r.g,key)).filter(v=>v!==null);return {key,...spread(values)}});
  const stress=records.map(r=>distribution(r.g,stressFields)).filter(v=>v&&v.reduce((a,b)=>a+b,0)>0);
  // Equal weight per measured day; gaps and activity time are not classified as rest.
  const shares=stressFields.map((_,i)=>mean(stress.map(v=>100*v[i]/v.reduce((a,b)=>a+b,0))));
  const sleep=records.map(r=>distribution(r.g,sleepFields.slice(0,3))).filter(Boolean);
  const totalSleep=mean(sleep.map(v=>v.reduce((a,b)=>a+b,0)));
  return {n:records.length,metrics,shares,stressN:stress.length,sleepN:sleep.length,totalSleep};
 };
 // Conservative comparison group: no filtered-out or documented multi-day pain.
 // Diary timestamps are timezone-free local calendar times. Work on civil dates.
 const comparisonRecords=(records,attacks)=>{
  const painDays=new Set(),unknownEndDays=new Set();
  const dates=records.map(r=>r.d).sort(),first=dates[0],last=dates[dates.length-1];
  const civil=value=>{
   const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(value||''));
   return m?Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5]):NaN;
  };
  for(const attack of attacks){
   if(!(Number(attack.pain)>0))continue;
   const start=civil(attack.start);if(!Number.isFinite(start))continue;
   const hours=number(attack.hours),marked=civil(attack.endedAt);
   const end=Number.isFinite(marked)&&marked>start?marked:hours!==null&&hours>0?start+hours*3600000:start;
   // End is exclusive: exactly midnight does not mark the following date.
   const from=String(attack.start).slice(0,10),to=new Date(Math.max(start,end-1)).toISOString().slice(0,10);
   if(!first||to<first||from>last)continue;
   let day=from<first?first:from;
   const until=to>last?last:to;
   while(day<=until){painDays.add(day);day=new Date(Date.parse(day+'T12:00:00Z')+86400000).toISOString().slice(0,10)}
   if(end===start)unknownEndDays.add(from);
  }
  return records.map(r=>({...r,comparisonExcluded:!(r.as||[]).some(a=>Number(a.pain)>0)&&(!r.e||painDays.has(r.d)),
   documentedPain:painDays.has(r.d),unknownEnd:unknownEndDays.has(r.d)}));
 };
 const cohorts=(records,readGarmin,previousDate,lag=0)=>{
  const usable=records.filter(r=>r.ok&&r.rec&&!r.comparisonExcluded).map(r=>({...r,g:readGarmin(sourceDate(r.d,previousDate,lag))}));
  const painful=r=>(r.as||[]).some(a=>Number(a.pain)>0);
  return {withAttack:summarize(usable.filter(painful)),withoutAttack:summarize(usable.filter(r=>!painful(r))),excluded:records.filter(r=>r.ok&&r.rec&&r.comparisonExcluded).length};
 };
 const aggregate=(records,buckets,readGarmin)=>{
  const grouped=new Map(buckets.map(b=>[b.k,[]]));
  for(const r of records)if(r.ok&&grouped.has(r.bucket))grouped.get(r.bucket).push({...r,g:readGarmin(r.d)});
  return buckets.map(b=>{const rows=grouped.get(b.k);return {...b,...summarize(rows),from:rows[0]?.d,to:rows[rows.length-1]?.d,attacks:rows.filter(r=>(r.as||[]).some(a=>Number(a.pain)>0)).length,days:rows.length}});
 };
 const legend=(labels,colors)=>'<div class="kst-garmin-legend">'+labels.map((l,i)=>'<span><i style="background:'+colors[i]+'"></i>'+esc(l)+'</span>').join('')+'</div>';
 const table=(headers,rows)=>'<div class="wrap"><table class="kst-garmin-table"><thead><tr>'+headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map((v,i)=>i===0?'<th scope="row">'+v+'</th>':'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 const card=(title,body)=>'<div class="card kst-garmin-analysis"><h2>'+esc(title)+'</h2>'+body+'</div>';
 const renderSleepTiming=(nights,history,line,defer=(_id,build)=>build())=>{
  const localClock=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const toAxis=epoch=>{
   if(!Number.isInteger(epoch)||epoch<946684800||epoch>=4102444800)return null;
   const [hours,minutes]=localClock.format(epoch*1000).split(':').map(Number);
   return (hours*60+minutes+720)%1440;
  };
  // Use noon as the boundary so that 23:55 and 00:05 are adjacent.
  const clock=minutes=>{
   if(minutes===null)return '–';
   const value=(minutes+720)%1440;
   return String(Math.floor(value/60)).padStart(2,'0')+':'+String(value%60).padStart(2,'0');
  };
  const labels=['Einschlafzeit','Aufwachzeit'];
  const colors=['var(--c2)','#b06f9b'];
  const series=sleepTimingFields.map((field,i)=>({label:labels[i],c:colors[i],v:nights.map(({d})=>toAxis(history[d]?.[field]))}));
  const count=nights.filter((_,i)=>series.every(s=>s.v[i]!==null)).length;
  const dateLabel=d=>d.slice(8)+'.'+d.slice(5,7)+'.';
  const showYear=nights[0].d.slice(0,4)!==nights.at(-1).d.slice(0,4);
  const axisLabels=nights.map(({d})=>dateLabel(d)+(showYear?d.slice(2,4):''));
  const chart=line(axisLabels,series,1440,nights.map(n=>Number(n.documentedPain)),false,
   {format:clock,label:'Einschlaf- und Aufwachzeiten; farbige Flächen markieren Kopfschmerztage'});
  return card('Schlafkonsistenz',
   '<p class="mu">'+esc(nights[0].d)+' bis '+esc(nights.at(-1).d)+' · '+count+' von '+nights.length+(nights.length===1?' Nacht':' Nächten')+' mit Schlafzeiten. Zuordnung zum Aufwachtag, Uhrzeiten in Berliner Zeit. Farbige Flächen markieren dokumentierte Kopfschmerztage.</p>'+
   legend(labels,colors)+chart+
   (count?'':'<p class="mu">Keine Garmin-Schlafzeiten im gewählten Zeitraum. Du kannst sie mit dem Garmin-Historienabruf nachladen.</p>')+
   '<details id="garminSleepTimingValues"><summary>Tageswerte anzeigen</summary>'+
   defer('garminSleepTimingValues',()=>table(['Aufwachtag',...labels,'Kopfschmerz dokumentiert'],
    nights.map(({d,documentedPain},i)=>[esc(d),...series.map(s=>clock(s.v[i])),documentedPain?'Ja':'–'])))+'</details>');
 };
 const stackChart=(buckets,kind,sleepLines=[])=>{
  const stress=kind==='stress',attacks=kind==='attacks',colors=attacks?['#c6434a']:stress?stressColors:sleepColors.slice(0,3),labels=attacks?['Attackentage']:stress?stressLabels:sleepLabels.slice(0,3);
  const vectors=buckets.map(b=>attacks?(b.days?[b.attacks]:null):stress?(b.stressN?b.shares:null):(b.sleepN?sleepFields.slice(0,3).map(key=>{
   // Same complete-night cohort for every segment of a stacked sleep bar.
   return b.sleepMeans?.[key]??null;
  }):null));
  const max=attacks?Math.max(1,...buckets.map(b=>b.attacks)):stress?100:Math.max(8,...vectors.filter(Boolean).map(v=>v.reduce((a,b)=>a+(b||0)/3600,0)),...sleepLines.flatMap(series=>series.values.filter(v=>v!==null)));
  const desktopWidth=Math.max(640,buckets.length*45),width=640,height=210,left=40,top=18,bottom=170,step=(width-left-12)/Math.max(1,buckets.length);
  let svg='<div class="kst-garmin-chart-scroll"><svg class="kst-garmin-chart" viewBox="0 0 '+width+' '+height+'" style="min-width:'+desktopWidth+'px" role="group" aria-label="'+(attacks?'Attackentage':stress?'Stressverteilung in Prozent':sleepLines.length?'Schlafdauer und Schlafphasen in Stunden':'Schlafphasen in Stunden')+'">';
  for(const ratio of [0,.5,1]){const y=bottom-(bottom-top)*ratio;svg+='<line x1="'+left+'" x2="'+(width-8)+'" y1="'+y+'" y2="'+y+'" stroke="var(--bd)"/><text x="'+(left-5)+'" y="'+(y+4)+'" text-anchor="end">'+Math.round(max*ratio*10)/10+(attacks?'':stress?' %':' h')+'</text>'}
  const labelStep=Math.max(1,Math.ceil(buckets.length/Math.floor(width/54)));
  buckets.forEach((b,i)=>{
   const x=left+i*step+step*.15,w=step*.7,v=vectors[i];let y=bottom;
   const action=b.from?' data-garmin-from="'+esc(b.from)+'" data-garmin-to="'+esc(b.to)+'" tabindex="0" role="button" aria-label="'+esc(b.label)+': Zeitraum öffnen"':'';
   svg+='<g'+action+'>';
   if(v){v.forEach((value,j)=>{const amount=stress||attacks?value:value/3600,h=(bottom-top)*amount/max;y-=h;svg+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+colors[j]+'"><title>'+esc(b.label+' · '+labels[j]+': '+(attacks?value+' Tage':stress?value.toFixed(1)+' %':duration(value)))+'</title></rect>'});}
   else svg+='<rect x="'+x+'" y="'+(bottom-6)+'" width="'+w+'" height="6" fill="none" stroke="var(--tx)" stroke-dasharray="3 2"><title>'+esc(b.label)+': Keine vollständigen '+(stress?'Stressgruppen':'Schlafphasen')+'</title></rect>';
   if(i%labelStep===0)svg+='<text'+(i%(labelStep*2)?' class="kst-chart-extra-tick"':'')+' x="'+(x+w/2)+'" y="192" text-anchor="middle">'+esc(b.label)+'</text>';
   svg+='</g>';
  });
  if(!stress&&!attacks)for(const series of sleepLines){
   const point=(value,i)=>[left+i*step+step*.5,bottom-(bottom-top)*value/max];
   let path='',connected=false;
   series.values.forEach((value,i)=>{if(value===null){connected=false;return}const [x,y]=point(value,i);path+=(connected?'L':'M')+x+' '+y;connected=true});
   svg+='<path class="kst-sleep-total-line" d="'+path+'" fill="none" stroke="'+series.color+'" stroke-width="2.5"/>';
   series.values.forEach((value,i)=>{if(value===null)return;const [x,y]=point(value,i);svg+='<circle cx="'+x+'" cy="'+y+'" r="3" fill="'+series.color+'"><title>'+esc(buckets[i].label+' · '+series.label+': '+value.toFixed(1).replace('.',',')+' h')+'</title></circle>'});
  }
  return svg+'</svg></div>';
 };
 const prepareTrend=(records,buckets,readGarmin)=>{
  const trend=aggregate(records,buckets,readGarmin);
  // Sleep phases must use the same complete-night denominator, rather than mixing n.
  const completeSleep=new Map(buckets.map(b=>[b.k,[]]));
  for(const r of records){const v=distribution(readGarmin(r.d),sleepFields.slice(0,3));if(r.ok&&v&&completeSleep.has(r.bucket))completeSleep.get(r.bucket).push(v)}
  for(const b of trend)b.sleepMeans=Object.fromEntries(sleepFields.slice(0,3).map((k,i)=>[k,mean(completeSleep.get(b.k).map(v=>v[i]))]));
  return trend;
 };
 const render=(records,buckets,readGarmin,previousDate,lag=0,includeComparison=true)=>{
  const trend=prepareTrend(records,buckets,readGarmin);
  const sample=b=>b.stressN+'/'+b.days+' Tage';
  const stressRows=trend.map(b=>[esc(b.label),...b.shares.map(v=>v===null?'–':v.toFixed(1).replace('.',',')+' %'),sample(b)]);
  let html=card('Stressverteilung im Verlauf',
   '<p class="mu">Durchschnittliche Tagesanteile an der erfassten Messzeit. Nur vollständige Vierergruppen; fehlende Messzeit und Aktivität zählen nicht als Erholung.</p>'+legend(stressLabels,stressColors)+stackChart(trend,'stress')+
   '<details><summary>Zahlen und Datenabdeckung anzeigen</summary>'+table(['Zeitraum',...stressLabels,'Vollständig / Tage im Filter'],stressRows)+'</details>');
  const sleepRows=trend.map(b=>[esc(b.label),...sleepFields.slice(0,3).map(k=>duration(b.sleepMeans[k])),duration(b.metrics[3].mean)+' (n='+b.metrics[3].n+')',b.sleepN+'/'+b.days+' Nächte']);
  html+=card('Schlafphasen im Verlauf',
   '<p class="mu">Ø je Nacht mit vollständigen Schlafphasen, zugeordnet zum Aufwachtag. Wachzeit bleibt separat und zählt nicht zur Schlafdauer.</p>'+legend(sleepLabels,sleepColors)+stackChart(trend,'sleep')+
   '<details><summary>Zahlen und Datenabdeckung anzeigen</summary>'+table(['Zeitraum','Ø Leichtschlaf','Ø Tiefschlaf','Ø REM','Ø Wachzeit (separat)','Vollständig / Tage im Filter'],sleepRows)+'</details>');
  html+=card('Attackentage im selben Verlauf',stackChart(trend,'attacks')+table(['Zeitraum','Attackentage','Tage im Filter'],trend.map(b=>[esc(b.label),String(b.attacks),String(b.days)])));
  return html+(includeComparison?renderComparison(records,readGarmin,previousDate,lag):'');
 };
 const renderComparison=(records,readGarmin,previousDate,lag=0,showSelector=true,wrap=true)=>{
  const comparison=cohorts(records,readGarmin,previousDate,lag),a=comparison.withAttack,b=comparison.withoutAttack;
  const val=(x,days)=>duration(x.mean)+' <small>(n='+x.n+' / '+days+' Tage; '+(days?Math.round(100*x.n/days):0)+' % Datenabdeckung)'+(x.n?' · Bereich '+duration(x.min)+' bis '+duration(x.max):'')+(x.n>1?' · SD '+duration(x.sd):'')+(x.n<10?' · Kleine Stichprobe':'')+'</small>';
  const durationRows=fields.map((key,i)=>[esc((i<4?'Schlaf: ':'Stress: ')+(i<4?sleepLabels[i]:stressLabels[i-4])),val(a.metrics[i],a.n),val(b.metrics[i],b.n),a.metrics[i].n&&b.metrics[i].n?duration(Math.abs(a.metrics[i].mean-b.metrics[i].mean))+' '+(a.metrics[i].mean>=b.metrics[i].mean?'mehr':'weniger'):'–']);
  const shareRows=stressLabels.map((label,i)=>{
   const value=c=>c.shares[i]===null?'–':c.shares[i].toFixed(1).replace('.',',')+' % <small>(n='+c.stressN+')</small>';
   const delta=a.shares[i]!==null&&b.shares[i]!==null?a.shares[i]-b.shares[i]:null;
   return ['Stressanteil: '+esc(label),value(a),value(b),delta===null?'–':(delta>=0?'+':'')+delta.toFixed(1).replace('.',',')+' Prozentpunkte'];
  });
  const body=
   (showSelector?'<label for="garminLag">Messdaten zuordnen</label><select id="garminLag">'+lagOptions(lag)+'</select>':'')+
   '<p class="mu">Zuordnung: '+esc(lagLabel(lag))+'. Vergleich erfasster Tage mit und ohne passende Schmerzattacke (Stärke größer 0), einschließlich aktiver Filter. Garmin-Daten allein bestätigen keinen attackenfreien Tag. Ohne passende Attacke bedeutet bei aktiven Attackenfiltern nicht unbedingt schmerzfrei. n zählt gültige Messwerte je Zeile; echte Nullwerte bleiben enthalten.</p>'+
   '<p class="mu">'+comparison.excluded+' erfasste Tage aus der Vergleichsgruppe ausgeschlossen: kein Tageseintrag oder dokumentierter Schmerz ohne passenden Attackenbeginn (z. B. ausgefilterte oder mehrtägige Attacke). Ohne dokumentierten Schmerz ist keine gesicherte Schmerzfreiheit. Überlappungen werden nach Endmarkierung, sonst erfasster Dauer bestimmt; fehlende Enden werden nicht bis heute fortgeschrieben. Zeitangaben ohne Zeitzone werden als lokale Kalenderzeiten verglichen.</p>'+
   table(['Messwert','Mit Attacke ('+a.n+' Tage)','Ohne dokumentierten Schmerz ('+b.n+' Tage)','Differenz mit − ohne'],[...durationRows,...shareRows])+
   '<p class="mu">Bereich = kleinster bis größter Tageswert; SD = Standardabweichung der Tageswerte. Bei weniger als zehn Werten wird die Gruppe als kleine Stichprobe markiert; auch größere Gruppen können verzerrt sein. Dies sind beschreibende Werte, keine Signifikanzprüfung. Wiederholte Tage derselben Person sind voneinander abhängig; mehrere Vergleiche und gleichzeitige Einflussfaktoren werden nicht statistisch bereinigt.</p>'+
   '<p class="mu">Zeitliche Einordnung: '+(normalizeLag(lag)===0?'Stresswerte umfassen den gesamten Attackentag, auch die Zeit nach Attackenbeginn. Schlaf wird dem Aufwachtag zugeordnet; ohne genaue Schlaf- und Attackenzeiten ist eine Reihenfolge nicht gesichert.':'Die Messwerte stammen von früheren Kalendertagen als dem dokumentierten Attackenbeginn; frühere oder laufende Attacken können die Werte dennoch beeinflussen.')+' Keine Auswertung als gesicherte Messung vor Attackenbeginn.</p>'+
   '<p class="mu">Schlafphasen und Stresszeiten werden unabhängig vom eigenen Stress gespeichert. Tageswerte zeigen keine zeitliche Reihenfolge innerhalb des Tages. Kleine Gruppen und Messlücken begrenzen den Vergleich. Zusammenhänge zeigen keine Ursache und sagen keine Attacken voraus.</p>';
  return wrap?card('Schlaf und Stress im Zusammenhang mit Attacken',body):body;
 };
 const renderParameterTrends=(records,buckets,readGarmin,readOwnSleep=()=>null,includeRaw=true)=>{
  const trend=prepareTrend(records,buckets,readGarmin);
  const scalar=(value,max)=>{const n=number(value);return n!==null&&n>=0&&n<=max?n:null};
  const grouped=new Map(buckets.map(b=>[b.k,[]]));
  for(const r of records)if(r.ok&&grouped.has(r.bucket))grouped.get(r.bucket).push(r);
  const values=(b,read)=>grouped.get(b.k).map(read).filter(v=>v!==null);
  const totals=trend.map(b=>{
   const garmin=values(b,r=>scalar(readGarmin(r.d)?.sleep,24));
   const own=values(b,r=>scalar(readOwnSleep(r.d),24));
   return {garmin:mean(garmin),garminN:garmin.length,own:mean(own),ownN:own.length};
  });
  const hours=value=>value===null?'–':value.toFixed(1).replace('.',',')+' h';
  const sleepRows=trend.map((b,i)=>[esc(b.label),hours(totals[i].garmin)+' (n='+totals[i].garminN+')',hours(totals[i].own)+' (n='+totals[i].ownN+')',...sleepFields.slice(0,3).map(k=>duration(b.sleepMeans[k])),duration(b.metrics[3].mean)+' (n='+b.metrics[3].n+')',b.sleepN+'/'+b.days]);
  const sleep=card('Schlafdauer und Schlafphasen im Verlauf',
   '<p class="mu">Schlafdauer als Linien und Leicht-/Tief-/REM-Schlaf als gestapelte Säulen auf derselben Stundenachse. Schlaf gehört zum Aufwachtag; Wachzeit bleibt separat. Säulen verwenden nur vollständige Phasennächte, jede Dauerlinie ihre eigenen gültigen Nächte.</p>'+
   legend(sleepLabels.slice(0,3),sleepColors.slice(0,3))+legend(['Schlafdauer Garmin (Linie)','Schlafdauer eigene Angabe (Linie)'],['#176c6a','var(--c2)'])+
   stackChart(trend,'sleep',[{label:'Schlafdauer Garmin',color:'#176c6a',values:totals.map(v=>v.garmin)},{label:'Schlafdauer eigene Angabe',color:'var(--c2)',values:totals.map(v=>v.own)}])+
   '<details id="sleepPhaseCoverage"><summary>Zahlen und Datenabdeckung anzeigen</summary>'+table(['Zeitraum','Ø Garmin-Dauer','Ø eigene Dauer','Ø Leichtschlaf','Ø Tiefschlaf','Ø REM','Ø Wachzeit separat','Vollständige Nächte / Tage'],sleepRows)+'</details>');
  const stressRows=trend.map(b=>[esc(b.label),...b.shares.map(v=>v===null?'–':v.toFixed(1).replace('.',',')+' %'),b.stressN+'/'+b.days]);
  const stress=card('Stressverteilung im Verlauf','<p class="mu">Ø Tagesanteile an der erfassten Messzeit; nur vollständige Vierergruppen. Nicht erfasste Zeit und Aktivität sind keine Erholung.</p>'+legend(stressLabels,stressColors)+stackChart(trend,'stress')+'<details id="stressDistributionCoverage"><summary>Zahlen und Datenabdeckung anzeigen</summary>'+table(['Zeitraum',...stressLabels,'Vollständige Tage / Tage'],stressRows)+'</details>');
  const renderRaw=()=>{const rawRows=records.filter(r=>r.ok).map(r=>{
   const g=readGarmin(r.d),own=scalar(readOwnSleep(r.d),24);
   if(!g||![scalar(g.sleep,24),scalar(g.stress,100),scalar(g.restingHr,240),...fields.map(k=>read(g,k))].some(v=>v!==null)){if(own===null)return null}
   return [esc(r.d),hours(scalar(g?.sleep,24)),hours(own),scalar(g?.stress,100)??'–',scalar(g?.restingHr,240)??'–',...fields.map(k=>duration(read(g,k)))];
  }).filter(Boolean);
  const raw=table(['Tag','Garmin-Schlaf','Eigener Schlaf','Garmin-Stress (0–100)','Ruhepuls (S/min)',...sleepLabels,...stressLabels.map(label=>'Stress: '+label)],rawRows);
  return raw;};
  return {sleep,stress,raw:includeRaw?renderRaw():'',renderRaw};
 };
 const activityRows=(records,readGarmin,previousDate,today)=>{
  const cache=new Map(),previousCache=new Map();
  const readDay=date=>{if(!cache.has(date))cache.set(date,readGarmin(date));return cache.get(date)};
  const prior=date=>{if(!previousCache.has(date))previousCache.set(date,previousDate(date));return previousCache.get(date)};
  return records.filter(r=>r.ok&&r.d<=today).map(r=>{
   const previous=prior(r.d),values={},dates=[];
   let date=r.d;for(let i=0;i<28;i++){date=prior(date);dates.push(date)}
   for(const key of activityFields){
    const value=activityRead(readDay(r.d),key),before=activityRead(readDay(previous),key),history=[];
    for(const day of dates){const v=activityRead(readDay(day),key);if(v!==null)history.push(v)}
    const baseline=mean(history);
    values[key]={value,previous:before,delta:value!==null&&before!==null?value-before:null,
     percent:value!==null&&before!==null&&before>0?100*(value-before)/before:null,
     baseline,n:history.length,baselinePercent:value!==null&&baseline!==null&&baseline>0?100*(value-baseline)/baseline:null};
   }
   return {d:r.d,provisional:r.d===today,values};
  });
 };
 const renderActivityTable=rows=>{
  if(!rows.some(r=>activityFields.some(key=>r.values[key].value!==null)))return '<p class="mu">Keine Aktivitätswerte im gewählten Zeitraum. Bereits importierte Tage können über den Garmin-Historienimport ergänzt werden, sofern Garmin diese Werte liefert.</p>';
  const fmt=v=>v===null?'–':v.toLocaleString('de-DE',{maximumFractionDigits:1});
  const signed=v=>v===null?'–':(v>0?'+':'')+fmt(v);
  return activityFields.map((key,i)=>'<h3>'+['Schritte','Moderate Intensitätsminuten','Intensive Intensitätsminuten'][i]+'</h3>'+table(
   ['Tag','Tageswert'+(i?' (min)':''),'Δ zum Vortag','Δ zum Vortag (%)','Ø vorherige 28 Tage','Abdeckung','Δ zum 28-Tage-Ø (%)'],
   rows.slice().reverse().filter(r=>r.values[key].value!==null).map(r=>{const v=r.values[key];return [esc(r.d)+(r.provisional?' · vorläufig':''),fmt(v.value),signed(v.delta),signed(v.percent),fmt(v.baseline),v.n+'/28 Tage · '+Math.round(100*v.n/28)+' %'+(v.n<14?' · wenige Daten':''),signed(v.baselinePercent)]})
  )).join('');
 };
 const dayDetails=data=>{
  const activity=activityFields.some(key=>activityRead(data,key)!==null)?'<h3>Alltagsaktivität und Intensitätsminuten</h3>'+table(['Messwert','Wert'],activityFields.map((key,i)=>[['Schritte','Moderat (min)','Intensiv (min)'][i],activityRead(data,key)??'–'])):'';
  if(!fields.some(key=>read(data,key)!==null))return activity+'<p class="mu">Noch keine Schlafphasen oder Stresszeiten für diesen Tag. Bestehende Daten lassen sich über den Garmin-Historienimport ergänzen, sofern Garmin Details liefert.</p>';
  const section=(title,keys,labels,colors)=>'<h3>'+title+'</h3>'+legend(labels,colors)+table(['Messwert','Dauer'],keys.map((key,i)=>[labels[i],duration(read(data,key))]));
  const stress=distribution(data,stressFields),seconds=stress?stress.reduce((a,b)=>a+b,0):null;
  return activity+section('Schlaf der vorausgehenden Nacht',sleepFields,sleepLabels,sleepColors)+section('Stress des Tages',stressFields,stressLabels,stressColors)+
   '<p class="mu">Erfasste Stressmesszeit: '+duration(seconds)+'. Fehlende Werte bleiben ohne Wert; Wachzeit zählt nicht zur Schlafdauer.</p>';
 };
 window.KSTGarmin=Object.freeze({sleepFields,stressFields,fields,activityFields,allFields,activityRead,activityRows,renderActivityTable,read,duration,distribution,spread,normalizeLag,lagLabel,sourceDate,lagOptions,comparisonRecords,summarize,cohorts,aggregate,render,renderComparison,renderParameterTrends,renderSleepTiming,dayDetails});
})();
