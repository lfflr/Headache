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
function sameActivity(array $actual, array $expected): void {
    if ($actual !== $expected) throw new RuntimeException(var_export($actual, true));
}
$v2 = ['data'=>['calendarDate'=>'2026-11-16','movement'=>['steps'=>['value'=>12345]],'intensityMinutes'=>['moderate'=>20,'vigorous'=>5]]];
$expected = ['steps'=>12345,'moderateIntensityMinutes'=>20.0,'vigorousIntensityMinutes'=>5.0];
sameActivity(Parser::activityDetails($v2), $expected);
sameActivity(Parser::activityDetails(['totalSteps'=>'12345','moderateIntensityMinutes'=>20,'vigorousIntensityMinutes'=>5]), $expected);
sameActivity(Parser::activityDetails(['steps'=>0,'moderateIntensityMinutes'=>0]), ['steps'=>0,'moderateIntensityMinutes'=>0.0]);
sameActivity(Parser::activityDetails(['steps'=>false,'moderateIntensityMinutes'=>INF,'vigorousIntensityMinutes'=>-1]), []);
sameActivity(Parser::activityDetails(['steps'=>250001,'moderateIntensityMinutes'=>1000,'vigorousIntensityMinutes'=>500]), []);
sameActivity(Parser::activityDetails(['totalIntensityMinutes'=>200,'weeklyTotal'=>500]), []);
sameActivity(Mapper::map([],[],['results'=>[$v2]],'2026-11-16','2026-11-16'), ['2026-11-16'=>$expected]);
sameActivity(Parser::activityDetails(json_decode(json_encode($expected),true)), $expected);
sameActivity(Mapper::map([],[],['results'=>[$v2]],'2026-11-17','2026-11-17'), []);
echo "GarminActivityParserTest: v2 and flat minutes, zero, sparse, bounds, no weighted totals and history mapping passed\n";
