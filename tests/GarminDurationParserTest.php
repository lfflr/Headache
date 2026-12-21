<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
require_once __DIR__.'/../lib/Service/GarminResponseParser.php';
require_once __DIR__.'/../lib/Service/GarminHistoryMapper.php';
use OCA\Headache\Service\GarminResponseParser as Parser;
use OCA\Headache\Service\GarminHistoryMapper as Mapper;
function same(mixed $actual, mixed $expected, string $message): void {
    if ($actual !== $expected) throw new RuntimeException($message.': '.var_export($actual, true));
}
same(Parser::durationDetails(['dailySleepDTO'=>['lightSleepSeconds'=>14400,'deepSleepSeconds'=>3600,'remSleepSeconds'=>3600,'awakeSleepSeconds'=>0]]),
    ['lightSleepSeconds'=>14400,'deepSleepSeconds'=>3600,'remSleepSeconds'=>3600,'awakeSleepSeconds'=>0], 'nested sleep and real zero');
same(Parser::durationDetails(['values'=>['restStressDuration'=>'7200','lowStressDuration'=>-1,'mediumStressDuration'=>null,'highStressDuration'=>86401]]),
    ['restStressDuration'=>7200], 'invalid values stay absent');
same(Parser::durationDetails(['deepSleepSeconds'=>INF,'lightSleepSeconds'=>NAN,'remSleepSeconds'=>true,'awakeSleepSeconds'=>[]]), [], 'reject non finite and non numeric');
same(Parser::durationDetails(['restStressDuration'=>86400,'lowStressDuration'=>1,'mediumStressDuration'=>0,'highStressDuration'=>0]), [], 'reject impossible complete distributions');
$actual=Mapper::map(
 ['results'=>[['calendarDate'=>'2026-11-01','dailySleepDTO'=>['deepSleepSeconds'=>3600,'lightSleepSeconds'=>14400,'remSleepSeconds'=>3600,'awakeSleepSeconds'=>0]]]],
 ['results'=>[['calendarDate'=>'2026-11-01','values'=>['overallStressLevel'=>30,'restStressDuration'=>7200,'lowStressDuration'=>3600,'mediumStressDuration'=>1800,'highStressDuration'=>0]]]],
 ['results'=>[['data'=>['calendarDate'=>'2026-11-01','restingHeartRate'=>58,'highStressDuration'=>300]]]],
 '2026-11-01','2026-11-01');
same($actual['2026-11-01']['deepSleepSeconds'],3600,'history details without total sleep');
same($actual['2026-11-01']['restStressDuration'],7200,'nested stress durations');
same($actual['2026-11-01']['highStressDuration'],0,'stress endpoint has priority over daily summary');
same($actual['2026-11-01']['restingHr'],58,'old metrics remain');
same(Mapper::map([],[],['results'=>[['data'=>['date'=>'2026-11-02','restStressDuration'=>600]]]],'2026-11-01','2026-11-02'),
 ['2026-11-02'=>['restStressDuration'=>600]], 'summary-only durations survive');
same(Mapper::map([],[],['results'=>[['data'=>['date'=>'2026-10-31','restStressDuration'=>600]]]],'2026-11-01','2026-11-02'),[], 'date limits apply to details');
echo "GarminDurationParserTest: seconds, real zero, missing/invalid fields, summary fallback and history passed\n";
