<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
namespace OCA\Headache\Service;

/** Versioned plans are instructions recorded by the user, never assumed intakes. */
final class MedicationPlanValidator {
    public static function sanitize(mixed $rows): ?array {
        if (!is_array($rows) || !array_is_list($rows) || count($rows) > 100) return null;
        foreach ($rows as $p) {
            if (!is_array($p) || count($p) !== 10 || !is_string($p['id'] ?? null)
                || preg_match('/^[a-z0-9-]{1,80}$/D', $p['id']) !== 1
                || !is_string($p['n'] ?? null) || trim($p['n']) === '' || mb_strlen($p['n']) > 120
                || !is_bool($p['active'] ?? null) || !in_array($p['purpose'] ?? null, ['prophylaxis','regular'], true)
                || !in_array($p['frequency'] ?? null, ['daily','weekly'], true)
                || !is_array($p['weekdays'] ?? null) || !array_is_list($p['weekdays'])
                || !is_string($p['recordedAt'] ?? null) || preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/D', $p['recordedAt']) !== 1) return null;
            $filled = false;
            foreach (['morning','noon','evening'] as $key) {
                if (!is_string($p[$key] ?? null) || mb_strlen($p[$key]) > 80) return null;
                $filled = $filled || trim($p[$key]) !== '';
            }
            if ($p['active'] && !$filled) return null;
            if ($p['frequency'] === 'weekly' && $p['weekdays'] === []) return null;
            $seen = [];
            foreach ($p['weekdays'] as $day) {
                if (!is_int($day) || $day < 0 || $day > 6 || isset($seen[$day])) return null;
                $seen[$day] = true;
            }
        }
        return $rows;
    }
}
