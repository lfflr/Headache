<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

require_once __DIR__.'/../lib/Service/GarminResponseParser.php';
require_once __DIR__.'/../lib/Service/GarminHistoryMapper.php';

use OCA\Headache\Service\GarminHistoryMapper;

$sleep = ['results' => [
    ['calendarDate' => '2026-11-06', 'dailySleepDTO' => [
        'sleepTimeSeconds' => 25200,
        'sleepStartTimestampGMT' => strtotime('2026-11-05T22:30:00Z') * 1000,
        'sleepEndTimestampGMT' => strtotime('2026-11-06T05:30:00Z') * 1000,
    ]],
    ['calendarDate' => '2026-11-08', 'sleepTimeSeconds' => 21600, 'sleepStartTimestampGMT' => '2026-11-08T01:00:00Z', 'sleepEndTimestampGMT' => '2026-11-08T07:00:00Z'],
    ['calendarDate' => '2026-11-09', 'sleepTimeSeconds' => 36000],
]];
$stress = ['data' => [
    ['calendarDate' => '2026-11-06', 'values' => ['overallStressLevel' => 35]],
    ['calendarDate' => '2026-11-08', 'averageStressLevel' => 40],
    ['calendarDate' => '2026-11-07', 'overallStressLevel' => -1],
]];
$summary = ['results' => [
    ['data' => ['calendarDate' => '2026-11-08', 'heartRate' => ['restingValue' => 58]]],
    ['data' => ['calendarDate' => '2026-11-06', 'heartRate' => ['restingValue' => 60]]],
    ['data' => ['calendarDate' => 'bad-date', 'heartRate' => ['restingValue' => 45]]],
]];
$expected = [
    '2026-11-06' => ['sleep' => 7.0, 'sleepStartAt' => strtotime('2026-11-05T22:30:00Z'), 'sleepEndAt' => strtotime('2026-11-06T05:30:00Z'), 'stress' => 35.0, 'restingHr' => 60],
    '2026-11-08' => ['sleep' => 6.0, 'sleepStartAt' => strtotime('2026-11-08T01:00:00Z'), 'sleepEndAt' => strtotime('2026-11-08T07:00:00Z'), 'stress' => 40.0, 'restingHr' => 58],
];
$actual = GarminHistoryMapper::map($sleep, $stress, $summary, '2026-11-06', '2026-11-08');
if ($actual !== $expected) {
    throw new RuntimeException('Garmin history mapping failed: '.var_export($actual, true));
}
if (GarminHistoryMapper::map([], [], [], '2026-11-01', '2026-11-08') !== []) {
    throw new RuntimeException('Empty Garmin response changed');
}
echo "GarminHistoryMapper: range, mixed payload and invalid-value tests passed\n";
