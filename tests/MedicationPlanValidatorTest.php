<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
require_once __DIR__.'/../lib/Service/MedicationPlanValidator.php';
require_once __DIR__.'/../lib/Service/DayEditPolicy.php';
use OCA\Headache\Service\MedicationPlanValidator as V;
use OCA\Headache\Service\DayEditPolicy;
$p=['id'=>'plan-1','n'=>'Beispiel','morning'=>'25 mg','noon'=>'','evening'=>'50 mg','frequency'=>'daily','weekdays'=>[],'purpose'=>'prophylaxis','active'=>true,'recordedAt'=>'2026-11-15T10:00:00.000Z'];
if (V::sanitize([$p]) !== [$p]) throw new RuntimeException('Plan changed');
if (V::sanitize([array_replace($p,['active'=>false])]) === null) throw new RuntimeException('Stop rejected');
foreach ([array_replace($p,['morning'=>'','evening'=>'']),array_replace($p,['frequency'=>'weekly']),array_replace($p,['weekdays'=>[1,1]]),array_replace($p,['active'=>1]),$p+['extra'=>true]] as $bad) {
 if (V::sanitize([$bad]) !== null) throw new RuntimeException('Invalid plan accepted');
}
$old=['2026-11-10'=>['medicationPlanChanges'=>[$p]]];
if (!DayEditPolicy::allows($old,$old,'2026-11-13')) throw new RuntimeException('Unchanged history rejected');
if (DayEditPolicy::allows(['2026-11-10'=>['medicationPlanChanges'=>[]]],$old,'2026-11-13')) throw new RuntimeException('Historical plan deleted');
echo "MedicationPlanValidator: strict fields, rhythm, stop and historical locks passed\n";
