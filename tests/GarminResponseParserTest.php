<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

require_once __DIR__.'/../lib/Service/GarminResponseParser.php';

use OCA\Headache\Service\GarminResponseParser as Parser;

function same(mixed $expected, mixed $actual, string $case): void {
    if ($expected !== $actual) {
        throw new RuntimeException($case.': expected '.var_export($expected, true)
            .', got '.var_export($actual, true));
    }
}

same(7.5, Parser::sleepHours(['sleepTimeSeconds' => 27000]), 'sleep seconds');
same(6.0, Parser::sleepHours(['dailySleepDTO' => ['sleepTimeSeconds' => 21600]]), 'nested sleep');
same(5.0, Parser::sleepHours(['dailySleepDTO' => [], 'totalSleepSeconds' => 18000]), 'sleep outer fallback');
same(null, Parser::sleepHours(['sleepTimeSeconds' => -1]), 'invalid sleep');
same(43.0, Parser::stressLevel(['values' => ['overallStressLevel' => 43]]), 'nested stress');
same(21.0, Parser::stressLevel(['averageStressLevel' => 21]), 'alternative stress field');
same(32.0, Parser::stressLevel(['values' => [], 'averageStressLevel' => 32]), 'stress outer fallback');
same(26.0, Parser::stressLevel(['values' => ['overallStressLevel' => -1], 'averageStressLevel' => 26]), 'invalid nested stress fallback');
same(null, Parser::stressLevel(['avgLevel' => -1]), 'invalid stress');
same(null, Parser::stressLevel(['avgLevel' => INF]), 'infinite stress');
same(56, Parser::restingHeartRate(['data' => ['heartRate' => ['restingValue' => 56]]]), 'nested daily resting HR');
same(61, Parser::restingHeartRate(['restingHeartRate' => 61]), 'flat resting HR');
same(62, Parser::restingHeartRate(['data' => [], 'restingHeartRate' => 62]), 'resting HR outer fallback');
same(63, Parser::restingHeartRate(['data' => ['heartRate' => ['restingValue' => -1]], 'restingHeartRate' => 63]), 'invalid nested resting HR fallback');
same(null, Parser::restingHeartRate(['heartRate' => ['restingValue' => -1]]), 'invalid resting HR');
same(null, Parser::restingHeartRate(['restingHeartRate' => INF]), 'infinite resting HR');
same(2, count(Parser::rows(['results' => [['calendarDate' => '2026-11-07'], ['calendarDate' => '2026-11-08']]])), 'results rows');
same(1, count(Parser::rows(['data' => ['calendarDate' => '2026-11-08']])), 'single data row');
$start = strtotime('2026-10-24T21:55:00Z');
$end = strtotime('2026-10-25T05:00:00Z');
same(['sleepStartAt' => $start, 'sleepEndAt' => $end],
    Parser::sleepTiming(['dailySleepDTO' => ['sleepStartTimestampGMT' => $start * 1000, 'sleepEndTimestampGMT' => '2026-10-25T06:00:00+01:00']]),
    'Garmin sleep across daylight-saving change');
same(['sleepStartAt' => $start, 'sleepEndAt' => $end],
    Parser::sleepTiming(['sleepStartAt' => $start, 'sleepEndAt' => $end]), 'stored sleep round trip');
same([], Parser::sleepTiming(['sleepStartAt' => $end, 'sleepEndAt' => $start]), 'reversed sleep window');
same([], Parser::sleepTiming(['sleepStartTimestampGMT' => '2026-02-31T23:00:00Z', 'sleepEndTimestampGMT' => $end]), 'invalid date');
same([], Parser::sleepTiming(['sleepStartTimestampGMT' => $start * 1000]), 'incomplete sleep window');
echo "GarminResponseParser: cases passed\n";
