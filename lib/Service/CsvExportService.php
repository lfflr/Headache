<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Service;

/** Pure CSV serialization; no database, session or HTTP dependencies. */
final class CsvExportService {
    /** @return array{0:string,1:string}|null CSV bytes and filename. */
    public static function render(array $data, string $f): ?array {
        $columns = $f === 'attacks'
            ? ['id','start','hours','pain','locations','symptoms','medication','onset','onset_note','pain_character','pain_progress','ended_at','medication_intakes','attack_phases','functional_impact']
            : ['date','mood','stress','fatigue','sleep','emotions','factors','morning','afternoon','evening','note','impacts','parts','daily_medications','medication_plan_changes'];
        $rows = [$columns];
        if ($f === 'attacks') {
            foreach ($data['attacks'] as $a) {
                $meds = array_map(static fn($m) => ($m['n'] ?? '') . '~' . ($m['c'] ?? 1) . '~' . ($m['e'] ?? ''), $a['meds'] ?? []);
                $rows[] = [$a['id'] ?? '',$a['start'] ?? '',$a['hours'] ?? '',$a['pain'] ?? '',implode('|',$a['orte'] ?? []),implode('|',$a['sym'] ?? []),implode('|',$meds),implode('|',$a['onset'] ?? []),$a['onsetNote'] ?? '',implode('|',$a['characters'] ?? []),json_encode($a['painProgress'] ?? [], JSON_UNESCAPED_UNICODE),$a['endedAt'] ?? '',json_encode(array_map(static fn($m) => ['n' => $m['n'] ?? '', 'intakes' => $m['intakes'] ?? [], 'group' => $m['group'] ?? 'unknown'], $a['meds'] ?? []), JSON_UNESCAPED_UNICODE),json_encode($a['phases'] ?? [], JSON_UNESCAPED_UNICODE),$a['functionalImpact'] ?? ''];
            }
            $filename = 'attacken.csv';
        } elseif ($f === 'days') {
            foreach ($data['days'] as $date => $d) {
                $partMood = []; $partStress = [];
                foreach (($d['parts'] ?? []) as $part) {
                    if (!is_array($part)) continue;
                    if (($part['mood'] ?? 0) > 0) $partMood[] = (int)$part['mood'];
                    if (array_key_exists('stress', $part)) $partStress[] = (int)$part['stress'];
                }
                $mood = $partMood ? array_sum($partMood) / count($partMood) : ($d['mood'] ?? 0);
                $stress = !empty($d['stressSetDaily']) ? ($d['stress'] ?? 0) : ($partStress ? array_sum($partStress) / count($partStress) : ($d['stress'] ?? 0));
                $rows[] = [$date,$mood,$stress,$d['fat'] ?? 3,$d['sleep'] ?? '',implode('|',$d['emo'] ?? []),implode('|',$d['tag'] ?? []),$d['mo'] ?? '',$d['mi'] ?? '',$d['ab'] ?? '',$d['note'] ?? '',implode('|',$d['imp'] ?? []),json_encode($d['parts'] ?? [], JSON_UNESCAPED_UNICODE),json_encode($d['dailyMedications'] ?? [], JSON_UNESCAPED_UNICODE),json_encode($d['medicationPlanChanges'] ?? [], JSON_UNESCAPED_UNICODE)];
            }
            $filename = 'tage.csv';
        } else {
            return null;
        }
        $stream = fopen('php://temp', 'r+');
        fwrite($stream, "\xEF\xBB\xBF");
        // Spreadsheet applications may ignore leading whitespace/control characters
        // before evaluating formula prefixes. Neutralize those cells on export.
        foreach ($rows as $row) {
            $safe = array_map(static function ($value): string {
                $cell = (string)$value;
                return preg_match('/^[\x00-\x20\x{00A0}\x{FEFF}]*[=+\-@]/u', $cell)
                    || preg_match('/^[\t\r\n]/', $cell) ? "'" . $cell : $cell;
            }, $row);
            fputcsv($stream, $safe, ';', '"', '');
        }
        rewind($stream);
        $csv = stream_get_contents($stream);
        fclose($stream);
        return [$csv, $filename];
    }
}
