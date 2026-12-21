<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
namespace OCA\Headache\Service;

/** Actual day intakes only. No schedule, inferred doses or clinical recommendations. */
final class DailyMedicationValidator {
    public static function sanitize(mixed $rows): ?array {
        if (!is_array($rows) || !array_is_list($rows) || count($rows) > 30) return null;
        $result = [];
        foreach ($rows as $row) {
            if (!is_array($row) || count($row) !== 3 || !is_string($row['n'] ?? null)
                || !is_string($row['dose'] ?? null) || !in_array($row['purpose'] ?? null, ['prophylaxis', 'regular'], true)
                || trim($row['n']) === '' || mb_strlen($row['n']) > 120 || mb_strlen($row['dose']) > 80) return null;
            $result[] = ['n' => trim($row['n']), 'dose' => trim($row['dose']), 'purpose' => $row['purpose']];
        }
        return $result;
    }
}
