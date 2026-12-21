/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
/* Calendar-day accounting and reviewed, read-only catalogue classification. */
(() => {
    'use strict';
    const groups = Object.freeze({
        unknown: 'Wirkstoffgruppe noch unbekannt',
        triptan: 'Triptan',
        nonopioid: 'Nichtopioid-Schmerzmittel (z. B. Ibuprofen, Paracetamol)',
        combination: 'Kombinationsanalgetikum (z. B. mit Coffein oder Codein)',
        opioid: 'Opioid',
        ergot: 'Ergotamin',
        corticosteroid: 'Kortikosteroid / hier keine feste MÜK-Gruppenschwelle',
        other: 'Andere Medikation / hier keine MÜK-Zuordnung'
    });
    // One selection per reviewed ingredient/preparation; historic payloads stay untouched.
    const presets = Object.freeze([
        {n:'Domperidon',group:'other'},
        {n:'Ibuprofen',label:'Ibuprofen (IBU)',group:'nonopioid'},
        {n:'Sumatriptan',label:'Sumatriptan (Imigran)',group:'triptan'},
        {n:'Paracetamol',group:'nonopioid'},
        {n:'Metamizol',label:'Metamizol (Novaminsulfon / Novalgin)',group:'nonopioid'},
        {n:'Aspirin Complex',label:'Aspirin Complex (ASS + Pseudoephedrin)',group:'nonopioid'},
        {n:'Acetylsalicylsäure (ASS)',group:'nonopioid'},
        {n:'Naproxen',group:'nonopioid'},
        {n:'Diclofenac',group:'nonopioid'},
        {n:'Zolmitriptan',group:'triptan'},
        {n:'Rizatriptan',group:'triptan'},
        {n:'Naratriptan',group:'triptan'},
        {n:'Prednison',group:'corticosteroid'},
        {n:'Prednisolon',group:'corticosteroid'},
        {n:'Dexamethason',group:'corticosteroid'},
        {n:'Metoclopramid',group:'other'}
    ].map(preset=>Object.freeze(preset)));
    const normalizeName = name => String(name||'').trim().replace(/\s+/g,' ').toLocaleLowerCase('de-DE');
    const aliases = Object.freeze({
        imigran:'Sumatriptan',novaminsulfon:'Metamizol',novalgin:'Metamizol',
        'novaminsulfon (metamizol)':'Metamizol',ass:'Acetylsalicylsäure (ASS)',aspirin:'Acetylsalicylsäure (ASS)'
    });
    const catalogueEntry = name => {
        const key=normalizeName(name);if(!key)return null;
        const canonical=/^(?:ibu|ibuprofen)(?:\s*(?:200|400|600|800)\s*(?:mg)?)?$/.test(key)?'Ibuprofen':
            /^(?:paracetamol|parazetamol)(?:\s*(?:500|1000)\s*(?:mg)?)?(?:\s+(?:zäpfchen|zäpchen|suppositorien))?$/.test(key)?'Paracetamol':Object.hasOwn(aliases,key)?aliases[key]:name;
        return presets.find(preset=>normalizeName(preset.n)===normalizeName(canonical)||(preset.label&&normalizeName(preset.label)===key))||null;
    };
    const presetGroup = name => catalogueEntry(name)?.group || (['kortison','cortison'].includes(normalizeName(name))?'corticosteroid':'unknown');
    const canonicalName = name => catalogueEntry(name)?.n||name;
    const selectionKey = name => normalizeName(catalogueEntry(name)?.n||name);
    const selectionOptions = names => {
        const options=presets.map(preset=>({n:preset.n,label:preset.label||preset.n}));
        const seen=new Set(options.map(option=>selectionKey(option.n)));
        for(const name of names||[]){
            const key=selectionKey(name);if(!key||seen.has(key))continue;
            seen.add(key);options.push({n:name,label:name});
        }
        return options;
    };
    const rankedOptions = (attacks, extra=[]) => {
        const counts=new Map();
        for(const a of attacks||[])for(const m of a.meds||[]){const k=selectionKey(m.n);counts.set(k,(counts.get(k)||0)+Math.max(1,Number(m.c)||1))}
        return selectionOptions([...(attacks||[]).flatMap(a=>(a.meds||[]).map(m=>m.n)),...extra])
            .map((option,index)=>({...option,count:counts.get(selectionKey(option.n))||0,index}))
            .sort((a,b)=>b.count-a.count||a.index-b.index);
    };
    const routes=Object.freeze({'':'Form offen',oral:'Oral',rectal:'Rektal',injection:'Injektion',nasal:'Nasal',other:'Andere Form'});
    const limits = Object.freeze({triptan:10, nonopioid:15, combination:10, opioid:10, ergot:10});
    const groupOf = med => {
        const known=presetGroup(med.n);
        return known!=='unknown'?known:Object.hasOwn(groups,med.group)?med.group:'unknown';
    };
    // Date-only operations use UTC to avoid DST and host-timezone shifts.
    const addDays = (day, count) => {
        const date = new Date(day+'T12:00:00Z');
        date.setUTCDate(date.getUTCDate()+count);
        return date.toISOString().slice(0,10);
    };
    const berlinToday = () => new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Berlin', year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const berlinNow = () => {
        const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(p=>[p.type,p.value]));
        return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;
    };
    const validDay = day => /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day+'T12:00:00Z')) && new Date(day+'T12:00:00Z').toISOString().slice(0,10)===day;
    const collect = attacks => {
        const timed=[], undated=[];
        for (const attack of attacks) for (const med of attack.meds || []) {
            const group=groupOf(med), doses=Array.isArray(med.intakes)?med.intakes:[];
            for (const dose of doses) {
                const at=String(dose.at || ''),day=at.slice(0,10);
                if (/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(at) && validDay(day)) timed.push({day,group,name:med.n});
            }
            const count=Math.max(0,(Number(med.c)||0)-doses.length);
            if (count) undated.push({reference:String(attack.start || '').slice(0,10),group,name:med.n,count});
        }
        return {timed,undated};
    };
    const summarize = (index, from, to) => {
        const all=new Set(),acute=new Set(),byGroup=Object.fromEntries(Object.keys(groups).map(g=>[g,new Set()]));
        for (const event of index.timed) if (event.day>=from && event.day<=to) {
            all.add(event.day);byGroup[event.group].add(event.day);
            if (Object.hasOwn(limits,event.group)) acute.add(event.day);
        }
        const counts=Object.fromEntries(Object.entries(byGroup).map(([g,days])=>[g,days.size]));
        const reached=Object.keys(limits).filter(g=>counts[g]>=limits[g]);
        // ICHD-3 8.2.6 excludes combination preparations and requires no class overuse.
        const mixedGroups=['triptan','nonopioid','opioid','ergot'];
        const mixedDays=new Set(mixedGroups.flatMap(g=>[...byGroup[g]]));
        const mixed=mixedGroups.filter(g=>counts[g]>0).length>=2 && mixedDays.size>=10 && !reached.length;
        const historical=index.undated.filter(e=>e.reference>=from && e.reference<=to).reduce((sum,e)=>sum+e.count,0);
        return {from,to,all:all.size,acute:acute.size,counts,reached,mixed,historical,days:[...all].sort()};
    };
    const historicalSummary=(index,from,to)=>{
        const all=new Set(),acute=new Set(),byGroup=Object.fromEntries(Object.keys(groups).map(g=>[g,new Set()]));
        const doses=Object.fromEntries(Object.keys(groups).map(g=>[g,0]));let total=0,acuteDoses=0;
        for(const event of index.undated)if(validDay(event.reference)&&event.reference>=from&&event.reference<=to){
            const group=Object.hasOwn(groups,event.group)?event.group:'unknown';
            all.add(event.reference);byGroup[group].add(event.reference);doses[group]+=event.count;total+=event.count;
            if(Object.hasOwn(limits,group)){acute.add(event.reference);acuteDoses+=event.count}
        }
        return {all:all.size,acute:acute.size,counts:Object.fromEntries(Object.entries(byGroup).map(([g,days])=>[g,days.size])),doses,total,acuteDoses};
    };
    const monthRanges = (from,to) => {
        const rows=[];
        for (let month=from.slice(0,7);month<=to.slice(0,7);) {
            const first=month+'-01', next=new Date(first+'T12:00:00Z');next.setUTCMonth(next.getUTCMonth()+1);
            const end=addDays(next.toISOString().slice(0,10),-1);
            rows.push({from:first,to:end<to?end:to,month});
            month=next.toISOString().slice(0,7);
        }
        return rows;
    };
    function render(index, from, to, esc, {legacy=[],defer=(id,build)=>build()}={}) {
        const today=berlinToday(),end=to<today?to:today;
        const months=monthRanges(from,end).map(range=>({...summarize(index,range.from,range.to),month:range.month}));
        const selected=summarize(index,from,end), current=summarize(index,today.slice(0,7)+'-01',today);
        const rolling=[30,90].map(n=>({n,...summarize(index,addDays(today,1-n),today)}));
        const headings=['Medikation insgesamt','Akut (MÜK-Gruppen)','Triptane','Nichtopioide','Kombination','Opioide','Ergotamin','Kortikosteroide','Unbekannte Gruppe','Andere Medikation'];
        const keys=[...Object.keys(limits),'corticosteroid','unknown','other'];
        const values=s=>[s.all,s.acute,...keys.map(g=>s.counts[g])];
        const historicalValues=s=>[[s.all,s.total],[s.acute,s.acuteDoses],...keys.map(g=>[s.counts[g],s.doses[g]])].map(([days,count])=>days+' AT · '+count+'×');
        const status=s=>s.reached.length?'Gruppenhäufigkeit erreicht: '+s.reached.map(g=>groups[g]).join(', '):s.mixed?'Gemischte Akutmedikation: mindestens 10 Tage, keine einzelne Gruppenschwelle erreicht.':'Aus datierten, zugeordneten Angaben keine Gruppenschwelle erreicht; bei Lücken nicht abschließend beurteilbar.';
        let html='<p class="mu">Einnahmetage nach dokumentiertem Datum (Europe/Berlin). Mehrere Einnahmen oder Präparate am selben Tag zählen insgesamt einmal. Auch Einnahmen ohne Schmerz zählen. Bekannte Präparate werden automatisch einer festen Wirkstoffgruppe zugeordnet, auch bei früheren Einträgen. Für unbekannte Präparate lässt sich die Gruppe in der Attackenbearbeitung manuell auswählen. Keine Vermutung anhand von Namensbestandteilen.</p>';
        html+='<h3>Aktueller Kalendermonat · '+esc(today.slice(0,7))+'</h3><p><strong>'+current.acute+' dokumentierte Einnahmetage in den MÜK-Gruppen</strong> bis '+esc(today)+'.</p>';
        if(current.acute>=10)html+='<p class="kst-med-notice">Die dokumentierte Akutmedikation ist häufig (mindestens 10 Tage in diesem Monat). Besprich Einnahmehäufigkeit und Vorbeugung ärztlich. Dies ist ein Präventionshinweis, keine MÜK-Diagnose.</p>';
        if(current.reached.length || current.mixed)html+='<p class="kst-med-notice">'+esc(status(current))+'</p>';
        html+='<p class="mu">Unbekannte Gruppen und fehlende Einnahmedaten können die Zählung unterschätzen. Fehlende Einträge belegen keine einnahmefreien Tage. Die Akut-Summe umfasst die oben genannten MÜK-Gruppen. Kortikosteroide und andere Begleitmedikation werden separat erfasst, ohne automatische Gruppenschwelle; daraus folgt keine Unbedenklichkeit.</p>';
        html+='<h3>Gleitende Zeiträume bis heute</h3><ul>'+rolling.map(s=>'<li>Letzte '+s.n+' Tage ('+esc(s.from)+' – '+esc(s.to)+'): '+s.acute+' datierte Einnahmetage in MÜK-Gruppen; '+s.counts.unknown+' Tage mit unbekannter Gruppe; '+s.counts.corticosteroid+' Tage mit Kortikosteroiden.</li>').join('')+'</ul><p class="mu">Diese Zeiträume beschreiben den Verlauf. Monatliche ICHD-3-Schwellen werden darauf nicht als Diagnosekriterien angewendet.</p>';
        const monthTable=()=>'<p class="mu">Monate des gewählten Zeitraums, jeweils ab dem Monatsersten bis Monatsende bzw. gewähltem Enddatum. Medikamenten-, Schmerz- und Tagesfaktorfilter gelten für diese Präventionsübersicht nicht.</p>'+
            '<p class="mu">Datiert = dokumentierte Einnahmetage. Historisch¹ = zugehörige Attackentage (AT) und Anzahl früherer Einnahmen (×), ohne bekanntes Einnahmedatum. Bekannte Präparate werden denselben Wirkstoffgruppen zugeordnet. Zeilen nicht addieren: Überschneidungen und abweichende Einnahmetage sind möglich. Die Gruppenschwellen werden nur für datierte Angaben beurteilt.</p>'+
            '<div class="wrap"><table class="kst-relation-table"><thead><tr><th>Monat</th><th>Datenbasis</th>'+headings.map(h=>'<th>'+h+'</th>').join('')+'<th>Einordnung</th></tr></thead><tbody>'+months.map(s=>{
                const old=historicalSummary(index,s.from,s.to),imports=legacy.filter(l=>l.month===s.month);
                const dated='<tr><th scope="row">'+esc(s.month)+'<small> bis '+esc(s.to.slice(8))+'.</small></th><td>Datiert (Tage)</td>'+values(s).map(v=>'<td>'+v+'</td>').join('')+'<td>'+esc(status(s))+'</td></tr>';
                const historical=old.total?'<tr class="kst-historical-medication"><th scope="row">'+esc(s.month)+'</th><td>Historisch¹ (AT · Einnahmen)</td>'+historicalValues(old).map(v=>'<td>'+v+'</td>').join('')+'<td>Einnahmedatum unbekannt; keine sichere monatliche Schwellenbeurteilung.</td></tr>':'';
                const imported=imports.map(l=>'<tr class="kst-historical-medication"><th scope="row">'+esc(s.month)+'</th><td>Monatsimport²</td><td>'+esc(l.sm)+' Tage laut Import</td>'+Array(headings.length-1).fill('<td>–</td>').join('')+'<td>Gesamter Monat; Präparate/Wirkstoffgruppen nicht überliefert.</td></tr>').join('');
                return dated+historical+imported;
            }).join('')+'</tbody></table></div><p class="mu">¹ Mehrere historische Einnahmen derselben Gruppe an einem Attackentag zählen einmal als AT, ihre Anzahl bleibt zusätzlich sichtbar. ² Alte Monatssummen gelten für den gesamten Monat, auch bei nur teilweise gewähltem Monat. Ohne überlieferte Präparate ist keine seriöse Wirkstoffzuordnung möglich.</p>';
        html+='<details class="kst-relations" id="medicationMonths"><summary>Kalendermonate und Wirkstoffgruppen</summary>'+defer('medication-months',monthTable)+'</details>';
        html+='<p class="mu">Im ausgewählten Tageszeitraum: '+selected.all+' Tage mit datierter Medikation aller Gruppen. ¹ '+selected.historical+' frühere Einnahmen an Attacken dieses Zeitraums haben kein bekanntes Einnahmedatum; sie werden separat erhalten und keiner Tagessumme zugeschlagen. Ältere Monatsimporte mit bloßen Summen bleiben außerhalb dieser Tagesberechnung.</p>';
        html+='<details class="kst-relations kst-medical-footnote"><summary>Berechnungsregeln und medizinische Quellen</summary><p>Nichtopioid-Schmerzmittel werden gemeinsam gezählt: mindestens 15 Tage pro Kalendermonat. Für Triptane, Kombinationsanalgetika, Opioide und Ergotamin liegt die jeweilige Häufigkeitsgrenze bei mindestens 10 Tagen. Gemischter Gebrauch aus mehreren der Gruppen Triptane, Nichtopioide, Opioide und Ergotamin wird ab insgesamt 10 Tagen gesondert gekennzeichnet, wenn keine einzelne Gruppenschwelle erreicht ist. Eine Kombination nur aus zwei Nichtopioid-Schmerzmitteln ohne Adjuvans gehört zur Gruppe Nichtopioide.</p><p>Diese Häufigkeiten allein begründen keine Diagnose. Die ICHD-3 verlangt zusätzlich unter anderem Kopfschmerzen an mindestens 15 Tagen pro Monat, einen Übergebrauch über mehr als drei Monate und eine ärztliche Einordnung. Die App diagnostiziert keinen MÜK und empfiehlt keine eigenständige Medikamentenumstellung.</p><p><a href="https://ichd-3.org/8-headache-attributed-to-a-substance-or-its-withdrawal/8-2-medication-overuse-headache-moh/" target="_blank" rel="noopener noreferrer">ICHD-3, Kapitel 8.2 und Untergruppen</a> · <a href="https://www.dmkg.de/leitlinien/" target="_blank" rel="noopener noreferrer">DGN/DMKG-Leitlinien</a>. Quellen geprüft am 16.11.2026.</p></details>';
        return html;
    }
    window.KSTMedication=Object.freeze({groups,presets,presetGroup,canonicalName,selectionKey,selectionOptions,rankedOptions,routes,limits,groupOf,addDays,berlinToday,berlinNow,collect,summarize,historicalSummary,monthRanges,render});
})();
