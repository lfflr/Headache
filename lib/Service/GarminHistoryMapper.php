<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Service;

/** Pure Garmin history normalization shared by manual range imports and cron. */
final class GarminHistoryMapper {
    public static function map(array $sleep, array $stress, array $summary, string $from, string $to): array {
        $items = [];
        foreach (GarminResponseParser::rows($sleep) as $row) {
            $date = $row['calendarDate'] ?? $row['date'] ?? $row['dailySleepDTO']['calendarDate'] ?? null;
            if (!self::withinRange($date, $from, $to)) continue;
            $value = GarminResponseParser::sleepHours($row);
            if ($value !== null) $items[$date]['sleep'] = $value;
            $details = array_intersect_key(GarminResponseParser::durationDetails($row), array_flip(GarminResponseParser::SLEEP_FIELDS));
            $details += GarminResponseParser::sleepTiming($row);
            if ($details) $items[$date] = array_merge($items[$date] ?? [], $details);
        }
        foreach (GarminResponseParser::rows($stress) as $row) {
            $date = $row['calendarDate'] ?? $row['date'] ?? $row['dailySleepDTO']['calendarDate'] ?? null;
            if (!self::withinRange($date, $from, $to)) continue;
            $value = GarminResponseParser::stressLevel($row);
            if ($value !== null) $items[$date]['stress'] = $value;
            $details = array_intersect_key(GarminResponseParser::durationDetails($row), array_flip(GarminResponseParser::STRESS_FIELDS));
            if ($details) $items[$date] = array_merge($items[$date] ?? [], $details);
        }
        foreach (GarminResponseParser::rows($summary) as $row) {
            $data = is_array($row['data'] ?? null) ? $row['data'] : $row;
            $date = $data['calendarDate'] ?? $data['date'] ?? null;
            if (!self::withinRange($date, $from, $to)) continue;
            $value = GarminResponseParser::restingHeartRate($row);
            if ($value !== null) $items[$date]['restingHr'] = $value;
            $activity = GarminResponseParser::activityDetails($row);
            if ($activity) $items[$date] = array_merge($items[$date] ?? [], $activity);
            // Daily summaries can supply stress durations missing from the stats endpoint.
            $details = array_intersect_key(GarminResponseParser::durationDetails($row), array_flip(GarminResponseParser::STRESS_FIELDS));
            if ($details) $items[$date] = array_merge($details, $items[$date] ?? []);
        }
        ksort($items);
        return $items;
    }

    private static function withinRange(mixed $date, string $from, string $to): bool {
        return is_string($date) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) === 1
            && $date >= $from && $date <= $to;
    }
}
