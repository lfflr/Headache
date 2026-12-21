<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

require_once __DIR__.'/../lib/Service/AttackInputValidator.php';

use OCA\Headache\Service\AttackInputValidator as Validator;

function checkCase(?float $expected, mixed $value): void {
    $actual = Validator::duration($value);
    if ($actual !== $expected) throw new \RuntimeException('Duration mismatch '.var_export($value, true));
}

foreach ([0.5, 1.0, 12.5, 24.0] as $valid) checkCase($valid, $valid);
foreach ([0, -1, 24.5, 0.75, 1.25, 'invalid', 'INF', INF, NAN, null, [], '1e999'] as $invalid) checkCase(null, $invalid);
echo "AttackInputValidator: 16 cases passed\n";
$entry=['start'=>'2026-11-14T10:00','hours'=>1,'characters'=>['Dumpf','Pochend'],
 'painProgress'=>[['at'=>'2026-11-14T11:00','pain'=>7],['at'=>'2026-11-14T10:30','pain'=>3]]];
if (Validator::details($entry)['painProgress'][0]['pain']!==3) throw new RuntimeException('Chronological progression');
foreach ([null, '', ' '] as $missing) {
    if (Validator::pain($missing)!==null) throw new RuntimeException('Undocumented pain must stay empty');
}
if (Validator::pain(0)!==0 || Validator::pain('0')!==0 || Validator::pain(7)!==7) {
    throw new RuntimeException('Documented pain must be preserved, including zero');
}
$ended=$entry;$ended['endedAt']='2026-11-14T12:17';$ended['hours']=2.28;
if (Validator::entryDuration($ended)!==2.28) throw new RuntimeException('Computed duration');
$ended['hours']=1;if (Validator::entryDuration($ended)!==null) throw new RuntimeException('Manual duration not replaced');
foreach ([['characters'=>[['bad']]],['characters'=>['unknown']],['painProgress'=>[['at'=>'2026-11-14T09:59','pain'=>5]]],['painProgress'=>[['at'=>'2026-11-14T11:00','pain'=>11]]],['endedAt'=>'2026-11-14T09:00']] as $patch) {
 if (Validator::details(array_replace($entry,$patch))!==null) throw new RuntimeException('Invalid progress accepted');
}
echo "Attack progress: timestamp/range/character/computed-end checks passed\n";
$existing=[['id'=>'a','start'=>'2026-11-15T23:30'],['id'=>'legacy','start'=>'2026-11-15T23:30']];
foreach (['2026-11-15T23:30','2026-11-16T00:29','2026-11-15T22:31'] as $start) {
 if (Validator::newAttackSpacing([['id'=>'new','start'=>$start]],$existing)) throw new RuntimeException('Close attack accepted');
}
foreach (['2026-11-16T00:30','2026-11-15T22:30'] as $start) {
 if (!Validator::newAttackSpacing([['id'=>'new','start'=>$start]],$existing)) throw new RuntimeException('One hour boundary rejected');
}
if (!Validator::newAttackSpacing($existing,$existing)) throw new RuntimeException('Existing duplicates must remain editable');
if (Validator::newAttackSpacing([['id'=>'a','start'=>'2026-11-16T10:00'],['id'=>'b','start'=>'2026-11-16T10:59']],[])) throw new RuntimeException('Incoming duplicates accepted');
echo "Attack spacing: duplicates, boundaries, midnight, reverse entry and legacy edits passed\n";

$now=Validator::timestamp('2026-11-16T12:00');
$prior=['id'=>'ended','start'=>'2026-11-14T10:00','endedAt'=>'2026-11-14T11:00','hours'=>1];
$corrected=array_replace($prior,['endedAt'=>'2026-11-14T12:00','hours'=>2]);
if (!Validator::allowsEndChange($prior,$corrected,$now)) throw new RuntimeException('Completed duration correction rejected');
if (Validator::allowsEndChange($prior,array_replace($prior,['endedAt'=>null]),$now)) throw new RuntimeException('Reopening accepted');
if (Validator::allowsEndChange($prior,array_replace($corrected,['hours'=>1]),$now)) throw new RuntimeException('Inconsistent end accepted');
$running=array_replace($prior,['endedAt'=>null]);
if (!Validator::allowsEndChange($running,$prior,Validator::timestamp('2026-11-16T10:00'))) throw new RuntimeException('48 hour boundary rejected');
if (Validator::allowsEndChange($running,$prior,Validator::timestamp('2026-11-16T10:01'))) throw new RuntimeException('Late first ending accepted');
$withPoint=array_replace($prior,['painProgress'=>[['at'=>'2026-11-14T11:30','pain'=>0]]]);
if (Validator::allowsEndChange($withPoint,array_replace($withPoint,['endedAt'=>'2026-11-14T11:15','hours'=>1.25]),$now)) throw new RuntimeException('End before pain point accepted');
echo "End correction: completed duration, 48 hour boundary, reopen protection and pain point bounds passed\n";
$legacyMed=['n'=>'Alt','c'=>2,'e'=>'g'];
if (Validator::medicationIntakes($legacyMed)!==[]) throw new RuntimeException('Legacy intake time synthesized');
$timedMed=['n'=>'Test','c'=>3,'e'=>'g','intakes'=>[['at'=>'2026-11-15T23:30','e'=>''],['at'=>'2026-11-16T00:30','e'=>'s']]];
if (Validator::medicationIntakes($timedMed)!==$timedMed['intakes']) throw new RuntimeException('Independent/midnight doses lost');
foreach ([array_replace($timedMed,['c'=>1]),array_replace($timedMed,['intakes'=>[['at'=>'invalid','e'=>'g']]]),array_replace($timedMed,['intakes'=>[['at'=>'2026-11-15T10:00','e'=>'bad']]]),array_replace($timedMed,['intakes'=>[['at'=>'2099-01-01T00:00','e'=>'']]]),array_replace($timedMed,['intakes'=>[['at'=>['bad'],'e'=>'g']]])] as $bad) {
 if (Validator::medicationIntakes($bad)!==null) throw new RuntimeException('Invalid medication intake accepted');
}
echo "Medication intakes: legacy preservation, independent effects, midnight, timestamps/count/type validation passed\n";

foreach (['unknown','triptan','nonopioid','combination','opioid','ergot','corticosteroid','other'] as $group) {
 if (Validator::medicationIntakes(array_replace($timedMed,['group'=>$group]))===null) throw new RuntimeException('Valid medication class rejected');
}
foreach (['bad', [], null, 1] as $group) {
 if (Validator::medicationIntakes(array_replace($legacyMed,['group'=>$group]))!==null) throw new RuntimeException('Invalid legacy medication class accepted');
 if (Validator::medicationIntakes(array_replace($timedMed,['group'=>$group]))!==null) throw new RuntimeException('Invalid timed medication class accepted');
}
echo "Medication groups: optional legacy field, strict allowlist and types passed\n";

$dosed=['n'=>'Ibuprofen','c'=>1,'e'=>'','intakes'=>[['at'=>'2026-11-15T10:00','e'=>'','dose'=>'400 mg','route'=>'oral']]];
if (Validator::medicationIntakes($dosed) !== $dosed['intakes']) throw new RuntimeException('Dose or form lost');
$bad=$dosed;$bad['intakes'][0]['route']='invalid';
if (Validator::medicationIntakes($bad)!==null) throw new RuntimeException('Invalid administration form accepted');

if (!Validator::isDiffuse(['pain'=>0])) throw new RuntimeException('Bare zero is not classified as diffuse');
if (Validator::isDiffuse(['pain'=>0,'painProgress'=>[['pain'=>2]]])) throw new RuntimeException('Positive pain progression counted as diffuse');
if (Validator::isDiffuse(['pain'=>0,'meds'=>[['n'=>'Sumatriptan','c'=>1]]])) throw new RuntimeException('Medicated attack counted as diffuse');
