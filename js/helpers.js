/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/* Small, side-effect-free helpers shared by the diary UI. */
(() => {
    'use strict';
    const esc = s => String(s == null ? '' : s).replace(/[&<>\"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]));
    const p2 = n => String(n).padStart(2, '0');
    const ymd = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
    const fd = s => s.slice(8, 10) + '.' + s.slice(5, 7) + '.' + s.slice(0, 4);
    const fdt = d => fd(ymd(d)) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
    const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : n; };
    const fmt = n => n == null ? '–' : n.toFixed(1).replace('.', ',');
    const av = (a, f) => { const v = a.map(f).filter(x => x != null && !isNaN(x)); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; };
    // Calendar events represent attacks only; a pure day edit needs no CalDAV work.
    const needsCalendarSync = (changes, fullSave) => !!fullSave || changes.some(x => x.section === 'attacks');
    // Compare shares of recorded days, never absolute counts across unequal cohorts.
    const factorComparisonRows = (labels, attackDays, freeDays, readValues) => labels.map(label => {
        const countA = attackDays.filter(day => readValues(day).includes(label)).length;
        const countB = freeDays.filter(day => readValues(day).includes(label)).length;
        const a = attackDays.length ? Math.round(1000 * countA / attackDays.length) / 10 : 0;
        const b = freeDays.length ? Math.round(1000 * countB / freeDays.length) / 10 : 0;
        return { l:label, a, b, countA, countB, delta:Math.round((a-b)*10)/10, n:countA+countB,
            t:countA+'/'+attackDays.length+' ('+a+' %) / '+countB+'/'+freeDays.length+' ('+b+' %) · Δ '+(a-b>=0?'+':'')+Math.round((a-b)*10)/10+' PP' };
    }).filter(row => row.n > 0).sort((a,b) => Math.abs(b.delta)-Math.abs(a.delta) || b.n-a.n || a.l.localeCompare(b.l, 'de'));
    // Each metric has its own denominator; missing values never become zero.
    const relationRows = (labels, records, matches, metrics) => labels.map(label => {
        const selected = records.filter(record => matches(record, label));
        return {label, days:selected.length, values:metrics.map(read => {
            const values = selected.map(read).filter(value => typeof value === 'number' && Number.isFinite(value));
            return {n:values.length, mean:values.length ? values.reduce((a,b)=>a+b,0)/values.length : null};
        })};
    }).filter(row => row.days > 0);
    // Count attack days once; count multiple painful attacks separately.
    const attackRelationRows = (labels, records, matches, metrics) => labels.map(label => {
        const selected = records.filter(record => matches(record, label));
        const painful = record => (record.as || []).filter(attack => Number(attack.pain) > 0);
        const withAttack = selected.filter(record => painful(record).length > 0);
        const withoutAttack = selected.filter(record => painful(record).length === 0);
        const summarize = cohort => metrics.map(read => {
            const values = cohort.map(read).filter(value => typeof value === 'number' && Number.isFinite(value));
            return {n: values.length, mean: values.length ? values.reduce((a,b)=>a+b,0)/values.length : null};
        });
        const attacks = withAttack.flatMap(painful);
        return {label, days:selected.length, attackDays:withAttack.length,
            share:selected.length ? 100*withAttack.length/selected.length : null,
            attacks:attacks.length, pain:attacks.length ? attacks.reduce((sum,a)=>sum+Number(a.pain),0)/attacks.length : null,
            withAttack:summarize(withAttack), withoutAttack:summarize(withoutAttack)};
    }).filter(row => row.days > 0);
    // Inputs are already aligned to the selected observation day by the caller.
    const attackMetricRows = (records, metrics) => {
        const usable = records.filter(r => r.ok && r.rec);
        const painful = r => (r.as || []).some(a => Number(a.pain) > 0);
        const withAttack = usable.filter(painful), withoutAttack = usable.filter(r => !painful(r));
        const summary = (rows, read) => {
            const values = rows.map(read).filter(v => typeof v === 'number' && Number.isFinite(v));
            return {n:values.length, days:rows.length, mean:values.length ? values.reduce((a,b)=>a+b,0)/values.length : null};
        };
        return metrics.map(metric => {
            const a=summary(withAttack,metric.read), b=summary(withoutAttack,metric.read);
            return {label:metric.label, withAttack:a, withoutAttack:b, delta:a.n && b.n ? a.mean-b.mean : null};
        });
    };
    const categoryAttackRows = (labels, records, readValues) => {
        const usable=records.filter(r => r.ok && r.rec && r.e);
        const summarize = rows => {
            const attacks=rows.filter(r => (r.as || []).some(a => Number(a.pain)>0)).length;
            return {n:rows.length, attacks, share:rows.length ? 100*attacks/rows.length : null};
        };
        return labels.map(label => {
            const present=summarize(usable.filter(r => readValues(r).includes(label)));
            const absent=summarize(usable.filter(r => !readValues(r).includes(label)));
            return {label,present,absent,delta:present.n && absent.n ? present.share-absent.share : null};
        }).filter(row => row.present.n).sort((a,b) => Math.abs(b.delta || 0)-Math.abs(a.delta || 0) || b.present.n-a.present.n);
    };
    const hasKnownAttackHour = (attack, today) => {
        const start=String(attack.start || '');
        if(!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(start))return false;
        if(start.slice(11)!=='00:00')return true;
        const imported=String(attack.id || '').startsWith('dmkg-') || /Startuhrzeit unbekannt|00:00.*Platzhalter/i.test(attack.onsetNote || '');
        return !imported && start.slice(0,10)>=today;
    };
    const createFoldPreferences = (storage, key, allowedKeys) => {
        const allowed=new Set(allowedKeys), state=Object.create(null);
        try {
            const saved=JSON.parse(storage?.getItem(key) || '{}');
            if(saved && typeof saved==='object' && !Array.isArray(saved))
                for(const id of allowed)if(typeof saved[id]==='boolean')state[id]=saved[id];
        } catch(_) { /* Display preferences must never block the diary. */ }
        return Object.freeze({
            get:id=>state[id],
            remember:entries=>{
                let changed=false;
                for(const [id,open] of entries)if(allowed.has(id)&&typeof open==='boolean'&&state[id]!==open){state[id]=open;changed=true}
                if(changed)try {storage?.setItem(key,JSON.stringify(state))} catch(_) { /* Keep in-memory preferences when storage is unavailable. */ }
            }
        });
    };
    const syncTimestamp = value => {
        if (typeof value !== 'string' || !value.trim()) return null;
        const time = Date.parse(value);
        return Number.isFinite(time) ? time : null;
    };
    const formatSyncTime = value => {
        const time = syncTimestamp(value);
        return time === null ? 'Noch keine erfolgreiche Synchronisation erfasst.' :
            new Intl.DateTimeFormat('de-DE', {timeZone:'Europe/Berlin',dateStyle:'medium',timeStyle:'short'}).format(new Date(time))+' (Europe/Berlin)';
    };
    const medicationEffects = m => [...(m.c>(m.intakes||[]).length?[m.e||'']:[]),...(m.intakes||[]).map(d=>d.e||'')];
    window.KSTUtils = Object.freeze({esc, p2, ymd, fd, fdt, num, fmt, av, needsCalendarSync, factorComparisonRows, relationRows, attackRelationRows, attackMetricRows, categoryAttackRows, hasKnownAttackHour, createFoldPreferences, formatSyncTime, medicationEffects});
})();
