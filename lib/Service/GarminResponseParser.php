<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Service;

/** Shared parsing for on-demand, historical and cron Garmin responses. */
final class GarminResponseParser {
    // Canonical durations are seconds; absent values stay absent, real zero is valid.
    public const SLEEP_FIELDS = ['lightSleepSeconds', 'deepSleepSeconds', 'remSleepSeconds', 'awakeSleepSeconds'];
    public const SLEEP_TIMING_FIELDS = ['sleepStartAt', 'sleepEndAt'];
    public const STRESS_FIELDS = ['restStressDuration', 'lowStressDuration', 'mediumStressDuration', 'highStressDuration'];
    public const ACTIVITY_FIELDS = ['steps', 'moderateIntensityMinutes', 'vigorousIntensityMinutes'];

    /** Store the main sleep window as UTC epoch seconds, including across clock changes. */
    public static function sleepTiming(array $row): array {
        $data = is_array($row['dailySleepDTO'] ?? null) ? $row['dailySleepDTO'] : $row;
        $start = self::sleepTimestamp($data['sleepStartAt'] ?? $data['sleepStartTimestampGMT'] ?? null);
        $end = self::sleepTimestamp($data['sleepEndAt'] ?? $data['sleepEndTimestampGMT'] ?? null);
        return $start !== null && $end !== null && $end > $start && $end - $start <= 86400
            ? array_combine(self::SLEEP_TIMING_FIELDS, [$start, $end]) : [];
    }

    private static function sleepTimestamp(mixed $value): ?int {
        if (is_int($value) || (is_string($value) && ctype_digit($value))) {
            $timestamp = (int)$value;
            if ($timestamp >= 1000000000000) $timestamp = intdiv($timestamp, 1000);
        } elseif (is_string($value) && preg_match('/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:?\d{2})?$/D', $value)) {
            try {
                $date = new \DateTimeImmutable($value, new \DateTimeZone('UTC'));
                $errors = \DateTimeImmutable::getLastErrors();
                if ($errors && ($errors['warning_count'] || $errors['error_count'])) return null;
                $timestamp = $date->getTimestamp();
            } catch (\Exception $e) { return null; }
        } else {
            return null;
        }
        return $timestamp >= 946684800 && $timestamp < 4102444800 ? $timestamp : null;
    }

    /** Daily minutes (unweighted), never weekly totals or duration seconds. */
    public static function activityDetails(array $row): array {
        $data = is_array($row['data'] ?? null) ? $row['data'] : $row;
        $movement = is_array($data['movement'] ?? null) ? $data['movement'] : [];
        $steps = is_array($movement['steps'] ?? null) ? $movement['steps'] : [];
        $minutes = is_array($data['intensityMinutes'] ?? null) ? $data['intensityMinutes'] : [];
        $values = [
            'steps' => $data['steps'] ?? $data['totalSteps'] ?? $steps['value'] ?? null,
            'moderateIntensityMinutes' => $data['moderateIntensityMinutes'] ?? $minutes['moderate'] ?? null,
            'vigorousIntensityMinutes' => $data['vigorousIntensityMinutes'] ?? $minutes['vigorous'] ?? null,
        ];
        $result = [];
        foreach ($values as $field => $value) {
            $max = $field === 'steps' ? 250000 : 1440;
            if (is_numeric($value) && is_finite((float)$value) && (float)$value >= 0 && (float)$value <= $max) {
                $result[$field] = $field === 'steps' ? (int)round((float)$value) : (float)$value;
            }
        }
        if (($result['moderateIntensityMinutes'] ?? 0) + ($result['vigorousIntensityMinutes'] ?? 0) > 1440) {
            unset($result['moderateIntensityMinutes'], $result['vigorousIntensityMinutes']);
        }
        return $result;
    }

    public static function durationDetails(array $row): array {
        $result = [];
        $sources = [$row];
        foreach (['data', 'values', 'dailySleepDTO'] as $wrapper) {
            if (is_array($row[$wrapper] ?? null)) $sources[] = $row[$wrapper];
        }
        foreach ($sources as $source) {
            foreach (array_merge(self::SLEEP_FIELDS, self::STRESS_FIELDS) as $field) {
                $value = $source[$field] ?? null;
                if (is_numeric($value) && is_finite((float)$value) && (float)$value >= 0 && (float)$value <= 86400) {
                    $result[$field] = (int)round((float)$value);
                }
            }
        }
        // Reject impossible complete distributions instead of scaling or filling gaps.
        foreach ([self::SLEEP_FIELDS, self::STRESS_FIELDS] as $group) {
            if (count(array_intersect_key($result, array_flip($group))) === count($group)
                && array_sum(array_intersect_key($result, array_flip($group))) > 86400) {
                foreach ($group as $field) unset($result[$field]);
            }
        }
        return $result;
    }

    public static function rows(array $response): array {
        $rows = $response['results'] ?? $response['data'] ?? $response['dailySleepSummaries']
            ?? $response['sleepSummaries'] ?? $response;
        if (!is_array($rows)) return [];
        if (isset($rows['calendarDate']) || isset($rows['date'])) return [$rows];
        return array_values(array_filter($rows, 'is_array'));
    }

    public static function sleepHours(array $row): ?float {
        $data = is_array($row['dailySleepDTO'] ?? null) ? $row['dailySleepDTO'] : $row;
        $seconds = $data['sleepTimeSeconds'] ?? $data['totalSleepSeconds']
            ?? $row['sleepTimeSeconds'] ?? $row['totalSleepSeconds'] ?? null;
        return is_numeric($seconds) && (float)$seconds >= 0 && (float)$seconds <= 86400
            ? round((float)$seconds / 3600, 2) : null;
    }

    public static function stressLevel(array $row): ?float {
        $values = is_array($row['values'] ?? null) ? $row['values'] : [];
        foreach ([$values, $row] as $source) {
            foreach (['overallStressLevel', 'averageStressLevel', 'avgStressLevel', 'stressLevel', 'avgLevel'] as $field) {
                $value = $source[$field] ?? null;
                if (is_numeric($value) && is_finite((float)$value) &&
                    (float)$value >= 0 && (float)$value <= 100) return (float)$value;
            }
        }
        return null;
    }

    /** Resting heart rate in beats per minute; ignore missing/invalid Garmin values. */
    public static function restingHeartRate(array $row): ?int {
        $data = is_array($row['data'] ?? null) ? $row['data'] : $row;
        $heartRate = is_array($data['heartRate'] ?? null) ? $data['heartRate'] : [];
        $values = [
            $heartRate['restingValue'] ?? null,
            $data['restingHeartRate'] ?? null,
            $data['restingValue'] ?? null,
            $row['restingHeartRate'] ?? null,
            $row['restingValue'] ?? null,
        ];
        foreach ($values as $value) {
            if (is_numeric($value) && is_finite((float)$value) &&
                (float)$value >= 25 && (float)$value <= 240) return (int)round((float)$value);
        }
        return null;
    }
}
