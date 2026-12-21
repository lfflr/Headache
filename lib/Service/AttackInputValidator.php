<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Service;

/** Browser and API enforce the same 30-minute, 24-hour duration contract. */
final class AttackInputValidator {
    public static function duration(mixed $value): ?float {
        if (!is_numeric($value)) return null;
        $hours = (float)$value;
        if (!is_finite($hours) || $hours < 0.5 || $hours > 24) return null;
        if (abs($hours * 2 - round($hours * 2)) > 0.000001) return null;
        return $hours;
    }
    /** An omitted starting intensity is distinct from a recorded zero. */
    public static function pain(mixed $value): ?int {
        return is_numeric($value) && is_finite((float)$value) ? max(0, min(10, (int)$value)) : null;
    }

    public const CHARACTERS = ['Dumpf','Stechend','Ziehend','Pulsierend','Pochend','bohrend','brennend'];
    public static function timestamp(mixed $value): ?int {
        if (!is_string($value)) return null;
        $d = \DateTimeImmutable::createFromFormat('!Y-m-d\TH:i', $value, new \DateTimeZone('Europe/Berlin'));
        return $d && $d->format('Y-m-d\TH:i') === $value ? $d->getTimestamp() : null;
    }
    public const PHASES = [
        'prodrome' => ['Müdigkeit','Konzentrationsprobleme','Nackenbeschwerden','Stimmungsschwankungen'],
        'aura' => ['Sehstörungen','Gefühlsstörungen','Sprachstörungen'],
        'postdrome' => ['Erschöpfung','Konzentrationsprobleme','Restbeschwerden'],
    ];
    /** Optional additive fields; absent legacy fields remain absent. */
    public static function clinicalDetails(array $entry): ?array {
        $result = [];
        if (array_key_exists('functionalImpact', $entry)) {
            $impact = $entry['functionalImpact'];
            if ($impact !== null && (!is_int($impact) || $impact < 1 || $impact > 4)) return null;
            $result['functionalImpact'] = $impact;
        }
        if (array_key_exists('phases', $entry)) {
            $phases = $entry['phases'];
            if (!is_array($phases) || !array_is_list($phases) || count($phases) > 3) return null;
            $seen = [];
            foreach ($phases as $phase) {
                if (!is_array($phase) || array_diff(array_keys($phase), ['phase','at','symptoms'])) return null;
                $key = $phase['phase'] ?? null;
                if (!is_string($key) || !isset(self::PHASES[$key]) || isset($seen[$key])) return null;
                $seen[$key] = true;
                $symptoms = $phase['symptoms'] ?? null;
                if (!is_array($symptoms) || !array_is_list($symptoms) || count($symptoms) > 4
                    || array_filter($symptoms, fn($v)=>!is_string($v))
                    || count(array_unique($symptoms, SORT_REGULAR)) !== count($symptoms)
                    || array_diff($symptoms, self::PHASES[$key])) return null;
                $at = $phase['at'] ?? null;
                if ($at !== null && (($time = self::timestamp($at)) === null || $time > time()+300)) return null;
                if ($at === null && !$symptoms) return null;
            }
            $result['phases'] = $phases;
        }
        return $result;
    }
    public static function details(array $entry): ?array {
        $characters = $entry['characters'] ?? [];
        $progress = $entry['painProgress'] ?? [];
        $end = $entry['endedAt'] ?? null;
        if (!is_array($characters) || array_filter($characters, fn($v)=>!is_string($v)) || !array_is_list($characters) || count($characters)>7
            || count(array_unique($characters, SORT_REGULAR)) !== count($characters)
            || array_diff($characters, self::CHARACTERS) || !is_array($progress) || !array_is_list($progress) || count($progress)>200) return null;
        $start = self::timestamp($entry['start'] ?? null);
        if ($start === null) return null;
        $endTime = null;
        if ($end !== null) {
            $endTime = self::timestamp($end);
            if ($endTime === null || $endTime <= $start || $endTime-$start > 172800 || $endTime > time()+300) return null;
        }
        $seen = [];
        foreach ($progress as $point) {
            if (!is_array($point) || count($point)!==2 || !is_int($point['pain'] ?? null) || $point['pain']<0 || $point['pain']>10) return null;
            $at = self::timestamp($point['at'] ?? null);
            if ($at === null || $at<$start || $at>($endTime ?? time()+300) || isset($seen[$point['at']])) return null;
            $seen[$point['at']] = true;
        }
        usort($progress, fn($a,$b)=>strcmp($a['at'],$b['at']));
        $clinical = self::clinicalDetails($entry);
        if ($clinical === null) return null;
        return ['characters'=>$characters,'painProgress'=>$progress,'endedAt'=>$end, ...$clinical];
    }
    /** Existing IDs remain editable; the one-hour rule applies only to new entries. */
    public static function newAttackSpacing(array $incoming, array $existing): bool {
        $byId = [];
        foreach ($existing as $attack) $byId[(string)$attack['id']] = $attack;
        $seen = $existing;
        foreach ($incoming as $attack) {
            if (isset($byId[(string)$attack['id']])) continue;
            $start = self::timestamp($attack['start'] ?? null);
            if ($start === null) return false;
            foreach ($seen as $prior) {
                $other = self::timestamp($prior['start'] ?? null);
                if ($other !== null && abs($start - $other) < 3600) return false;
            }
            $seen[] = $attack;
        }
        return true;
    }
    /** The edit-window check remains the controller's responsibility. */
    public static function allowsEndChange(array $prior, array $incoming, ?int $now = null): bool {
        if (($incoming['endedAt'] ?? null) === ($prior['endedAt'] ?? null)) return true;
        if (($incoming['endedAt'] ?? null) === null || self::entryDuration($incoming) === null) return false;
        // A completed attack may have its duration/end corrected within the edit window.
        if (($prior['endedAt'] ?? null) !== null) return true;
        $start = self::timestamp($prior['start'] ?? null);
        $age = ($now ?? time()) - ($start ?? PHP_INT_MAX);
        return $start !== null && $age >= 0 && $age <= 172800;
    }
    public static function isDiffuse(array $attack): bool {
        if (!is_numeric($attack['pain'] ?? null) || (float)$attack['pain'] !== 0.0) return false;
        foreach ($attack['painProgress'] ?? [] as $point) {
            if ((float)($point['pain'] ?? 0) > 0) return false;
        }
        foreach ($attack['meds'] ?? [] as $med) {
            if (trim((string)($med['n'] ?? '')) !== '' && ((float)($med['c'] ?? 0) > 0 || !empty($med['intakes']))) return false;
        }
        return true;
    }

    /** Preserve legacy totals; timed intakes are an optional additive payload. */
    public static function medicationIntakes(array $med): ?array {
        if (array_key_exists('group', $med) && !in_array($med['group'], ['unknown', 'triptan', 'nonopioid', 'combination', 'opioid', 'ergot', 'corticosteroid', 'other'], true)) return null;
        if (!array_key_exists('intakes', $med)) return [];
        $intakes = $med['intakes'];
        if (!is_array($intakes) || !array_is_list($intakes) || count($intakes) > 9
            || !is_int($med['c'] ?? null) || $med['c'] < 1 || $med['c'] < count($intakes) || $med['c'] > 9) return null;
        foreach ($intakes as $dose) {
            if (!is_array($dose) || array_diff(array_keys($dose), ['at', 'e', 'dose', 'route']) !== [] || !array_key_exists('e', $dose)
                || !in_array($dose['e'], ['', 'g', 'm', 's'], true)) return null;
            if (array_key_exists('dose', $dose) && (!is_string($dose['dose']) || mb_strlen($dose['dose']) > 80)) return null;
            if (array_key_exists('route', $dose) && !in_array($dose['route'], ['', 'oral', 'rectal', 'injection', 'nasal', 'other'], true)) return null;
            $at = self::timestamp($dose['at'] ?? null);
            if ($at === null || $at > time() + 300) return null;
        }
        return $intakes;
    }
    public static function entryDuration(array $entry): ?float {
        if (($entry['endedAt'] ?? null) === null) return self::duration($entry['hours'] ?? null);
        if (self::details($entry) === null) return null;
        $hours = round((self::timestamp($entry['endedAt'])-self::timestamp($entry['start']))/3600, 2);
        return is_numeric($entry['hours'] ?? null) && abs((float)$entry['hours']-$hours)<0.001 ? $hours : null;
    }
}
