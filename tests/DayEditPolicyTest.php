<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
require_once __DIR__ . '/../lib/Service/DayEditPolicy.php';
use OCA\Headache\Service\DayEditPolicy;
function check(bool $expected, bool $actual): void { if ($actual !== $expected) throw new RuntimeException('Day edit policy mismatch'); }
$cutoff = DayEditPolicy::cutoff(new DateTimeImmutable('2026-11-09', new DateTimeZone('Europe/Berlin')));
if ($cutoff !== '2026-11-06') throw new RuntimeException('Incorrect Berlin cutoff');
$old = ['2026-11-05'=>['note'=>'historisch'], '2026-11-06'=>['note'=>'Grenze']];
check(true, DayEditPolicy::allows($old, $old, $cutoff));
check(false, DayEditPolicy::allows(['2026-11-06'=>$old['2026-11-06']], $old, $cutoff));
check(false, DayEditPolicy::allows(['2026-11-05'=>['note'=>'geändert'], '2026-11-06'=>$old['2026-11-06']], $old, $cutoff));
check(false, DayEditPolicy::allows($old+['2026-11-04'=>['note'=>'neu']], $old, $cutoff));
check(true, DayEditPolicy::allows(['2026-11-05'=>$old['2026-11-05'], '2026-11-06'=>['note'=>'bearbeitet']], $old, $cutoff));
check(false, DayEditPolicy::allows([], [], $cutoff, '2026-11-05'));
check(true, DayEditPolicy::allows(['2026-11-05'=>['note'=>'restore']], [], $cutoff, null, true));
check(false, DayEditPolicy::allows(['2026-11-05'=>['note'=>'restore']], [], $cutoff, '2026-11-05', true));
check(false, DayEditPolicy::allows(['2026-11-05'=>['note'=>'changed']], $old, $cutoff, null, true));
check(true, DayEditPolicy::allows([], [], $cutoff, '2026-11-06'));
// Explicit backup merging may add old dates but cannot alter or remove an old day.
$historicalAdded=$old+['2026-11-04'=>['note'=>'aus Sicherung']];
check(true, DayEditPolicy::allows($historicalAdded,$old,$cutoff,null,false,true));
check(false, DayEditPolicy::allows(['2026-11-04'=>['note'=>'aus Sicherung'],'2026-11-05'=>['note'=>'verändert'],'2026-11-06'=>$old['2026-11-06']],$old,$cutoff,null,false,true));
check(false, DayEditPolicy::allows(['2026-11-04'=>['note'=>'aus Sicherung'],'2026-11-06'=>$old['2026-11-06']],$old,$cutoff,null,false,true));
check(false, DayEditPolicy::allows($historicalAdded,$old,$cutoff,'2026-11-04',false,true));
echo "DayEditPolicyTest: historical day locks and additive restore passed\n";
