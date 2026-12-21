/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/* Pure JSON backup planner: no writes or UI side effects. */
(function (root) {
  'use strict';
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const validDate = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return false;
    const date = new Date(value + 'T00:00:00Z');
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  const validMonth = value => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
    && Number(value.slice(0, 4)) >= 1;
  const validStart = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
    && validDate(value.slice(0, 10)) && Number(value.slice(11, 13)) < 24
    && Number(value.slice(14, 16)) < 60;
  const clone = value => JSON.parse(JSON.stringify(value));

  const isHistoricalBundle = source => source?.format === 'kst-runalyze-historie-v1';

  function planHistoricalBundle(source, current) {
    const {earlier, supplement} = source;
    const boundary = earlier?._lifelog_history?.cutoff_exclusive;
    if (!object(earlier) || !object(supplement) || isHistoricalBundle(earlier) || isHistoricalBundle(supplement)
        || earlier._lifelog_history?.from_inclusive !== undefined || !validDate(boundary)
        || supplement._lifelog_history?.from_inclusive !== boundary
        || [earlier, supplement].some(part => !object(part.days) || Object.keys(part.days).length
          || (part.legacy?.length ?? 0) || Object.keys(part.garminHistory ?? {}).length)) {
      throw new Error('invalid_history_bundle');
    }
    const before = plan(earlier, current);
    const after = plan(supplement, before.next);
    const counts = Object.fromEntries(Object.keys(before.counts).map(key => [key, before.counts[key] + after.counts[key]]));

    return {next: after.next, counts, emptyTarget: before.emptyTarget, outsideHistory: before.outsideHistory + after.outsideHistory,
      historicalBundle: {earlier: before.counts.attacks, supplement: after.counts.attacks}};
  }

  function plan(source, current) {
    if (isHistoricalBundle(source)) return planHistoricalBundle(source, current);
    if (!object(source) || !object(source.days) || !Array.isArray(source.attacks)
        || !object(current) || !object(current.days) || !Array.isArray(current.attacks)) {
      throw new Error('not_a_diary_backup');
    }
    const incomingGarmin = source.garminHistory === undefined ? {} : source.garminHistory;
    const incomingLegacy = source.legacy === undefined ? [] : source.legacy;
    if (!object(incomingGarmin) || !Array.isArray(incomingLegacy)) throw new Error('invalid_backup_sections');
    if (Object.entries(source.days).some(([d, v]) => !validDate(d) || !object(v))
        || Object.entries(incomingGarmin).some(([d, v]) => !validDate(d) || !object(v))) {
      throw new Error('invalid_backup_days');
    }
    let historicalCutoff = null, historicalFrom = null;
    const occupiedDates = new Set([
      ...Object.keys(current.days).filter(validDate),
      ...current.attacks.filter(a => validStart(a.start)).map(a => a.start.slice(0, 10)),
    ]);
    if (source._lifelog_history !== undefined) {
      const restriction = source._lifelog_history;
      if (!object(restriction) || !validDate(restriction.cutoff_exclusive)) throw new Error('invalid_history_cutoff');
      historicalCutoff = restriction.cutoff_exclusive;
      if (restriction.from_inclusive !== undefined) {
        if (!validDate(restriction.from_inclusive) || restriction.from_inclusive >= historicalCutoff
            || Object.keys(source.days).length || Object.keys(incomingGarmin).length || incomingLegacy.length) {
          throw new Error('invalid_history_window');
        }
        historicalFrom = restriction.from_inclusive;
      } else {
        for (const date of occupiedDates) if (date < historicalCutoff) historicalCutoff = date;
      }
    }
    const existingIds = new Set(current.attacks.map(a => String(a.id)));
    const incomingIds = new Set();
    for (const attack of source.attacks) {
      if (!object(attack) || typeof attack.id !== 'string' || !attack.id.trim() || attack.id.length > 20
          || !validStart(attack.start)
          || incomingIds.has(attack.id)) throw new Error('invalid_backup_attacks');
      incomingIds.add(attack.id);
      // Existing immutable outliers may be skipped by ID. New imports must obey
      // the backend's full-snapshot validation.
      if (!existingIds.has(attack.id) && (!Number.isFinite(Number(attack.hours))
          || Number(attack.hours) <= 0 || Number(attack.hours) > 168)) {
        throw new Error('invalid_backup_duration');
      }
    }
    const existingMonths = new Set((current.legacy || []).map(x => String(x.month)));
    const sourceMonths = new Set();
    for (const month of incomingLegacy) {
      if (!object(month) || !validMonth(month.month) || sourceMonths.has(month.month)) throw new Error('invalid_backup_months');
      sourceMonths.add(month.month);
    }
    const next = clone(current);
    if (!object(next.garminHistory)) next.garminHistory = {};
    if (!Array.isArray(next.legacy)) next.legacy = [];
    const counts = {days: 0, attacks: 0, garminDays: 0, legacyMonths: 0, existing: 0};
    let outsideHistory = 0;
    for (const [date, day] of Object.entries(source.days)) {
      if (Object.prototype.hasOwnProperty.call(next.days, date)) counts.existing++;
      else { next.days[date] = clone(day); counts.days++; }
    }
    for (const attack of source.attacks) {
      const date = attack.start.slice(0, 10);
      if (existingIds.has(attack.id)) counts.existing++;
      else if ((historicalCutoff !== null && date >= historicalCutoff) || (historicalFrom !== null && date < historicalFrom)) outsideHistory++;
      else if (historicalFrom !== null && (occupiedDates.has(date) || existingMonths.has(date.slice(0, 7)))) counts.existing++;
      else { next.attacks.push(clone(attack)); counts.attacks++; }
    }
    for (const [date, day] of Object.entries(incomingGarmin)) {
      if (Object.prototype.hasOwnProperty.call(next.garminHistory, date)) counts.existing++;
      else { next.garminHistory[date] = clone(day); counts.garminDays++; }
    }
    for (const month of incomingLegacy) {
      if (existingMonths.has(month.month)) counts.existing++;
      else { next.legacy.push(clone(month)); counts.legacyMonths++; }
    }
    const emptyTarget = Object.keys(current.days).length === 0 && current.attacks.length === 0
      && Object.keys(current.garminHistory || {}).length === 0 && (current.legacy || []).length === 0;
    return {next, counts, emptyTarget, outsideHistory, historicalCutoff, historicalFrom};
  }
  const api = {plan, isHistoricalBundle};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KstBackupImport = api;
})(typeof window !== 'undefined' ? window : globalThis);
