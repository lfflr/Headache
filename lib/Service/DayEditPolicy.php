<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Service;

/** Immutable historical diary dates, including additions and deletions via snapshots. */
final class DayEditPolicy {
    public static function cutoff(?\DateTimeImmutable $today = null): string {
        $today ??= new \DateTimeImmutable('today', new \DateTimeZone('Europe/Berlin'));
        return $today->modify('-3 days')->format('Y-m-d');
    }

    public static function allows(array $incoming, array $persisted, string $cutoff, ?string $changedDay = null, bool $allowInitialRestore = false, bool $allowMissingHistorical = false): bool {
        if ($allowInitialRestore && $changedDay === null && $persisted === []) return true;
        if ($changedDay !== null && $changedDay < $cutoff) return false;
        foreach ($persisted as $date => $previous) {
            if ((string)$date >= $cutoff) continue;
            if (!array_key_exists($date, $incoming) || $incoming[$date] != $previous) return false;
        }
        foreach ($incoming as $date => $value) {
            if ((string)$date < $cutoff && !array_key_exists($date, $persisted) && !$allowMissingHistorical) return false;
        }
        return true;
    }
}
