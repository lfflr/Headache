<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
require_once __DIR__.'/../lib/Service/DailyMedicationValidator.php';
require_once __DIR__.'/../lib/Service/DayEditPolicy.php';
use OCA\Headache\Service\DailyMedicationValidator as V;
use OCA\Headache\Service\DayEditPolicy;
$row = ['n'=>' Beispiel ', 'dose'=>' eigene Angabe ', 'purpose'=>'prophylaxis'];
$expected = ['n'=>'Beispiel', 'dose'=>'eigene Angabe', 'purpose'=>'prophylaxis'];
if (V::sanitize([$row]) !== [$expected] || V::sanitize([]) !== []) throw new RuntimeException('Valid daily intake rejected');
foreach ([null, 'x', ['x'=>$row], array_fill(0,31,$row), [['n'=>'','dose'=>'','purpose'=>'regular']], [array_replace($row,['purpose'=>'acute'])], [array_replace($row,['dose'=>3])], [array_replace($row,['n'=>str_repeat('x',121)])], [array_replace($row,['dose'=>str_repeat('x',81)])], [$row+['unexpected'=>true]]] as $bad) {
    if (V::sanitize($bad) !== null) throw new RuntimeException('Invalid daily intake accepted');
}
if (count(V::sanitize([$row,$row]) ?? []) !== 2) throw new RuntimeException('Separate actual intakes must not be deduplicated');
$old = ['2026-11-10'=>['dailyMedications'=>[$expected]]];
if (!DayEditPolicy::allows($old,$old,'2026-11-13')) throw new RuntimeException('Unchanged old data rejected');
foreach ([[], ['2026-11-10'=>['dailyMedications'=>[]]], ['2026-11-10'=>['dailyMedications'=>[array_replace($expected,['dose'=>'changed'])]]]] as $changed) {
    if (DayEditPolicy::allows($changed,$old,'2026-11-13')) throw new RuntimeException('Old day medication changed');
}
echo "DailyMedicationValidator: strict data, duplicate intakes and historical locks passed\n";
