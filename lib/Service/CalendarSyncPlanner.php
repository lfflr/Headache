<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Service;

/** Pure reconciliation: never consider filenames not managed by this app. */
final class CalendarSyncPlanner {
    public static function obsolete(array $managed, array $current): array {
        $obsolete = [];
        foreach ($managed as $filename => $uid) {
            if (!is_string($filename) || !str_starts_with($filename, 'headache-sync-') ||
                !is_string($uid) || $uid === '' || isset($current[$filename])) continue;
            $obsolete[$filename] = $uid;
        }
        return $obsolete;
    }
}
