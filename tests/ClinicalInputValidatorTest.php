<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
require_once __DIR__.'/../lib/Service/AttackInputValidator.php';
use OCA\Headache\Service\AttackInputValidator as Validator;
function check(bool $value, string $message): void {if (!$value) throw new RuntimeException($message);}
check(Validator::clinicalDetails([])===[], 'Historical fields must remain absent');
foreach ([null,1,2,3,4] as $level) check(Validator::clinicalDetails(['functionalImpact'=>$level])===['functionalImpact'=>$level], 'Valid level changed');
foreach ([0,5,'2',2.5,true,[]] as $level) check(Validator::clinicalDetails(['functionalImpact'=>$level])===null, 'Invalid level accepted');
foreach (Validator::PHASES as $key=>$symptoms) {
    $valid=['phases'=>[['phase'=>$key,'at'=>null,'symptoms'=>$symptoms]]];
    check(Validator::clinicalDetails($valid)===$valid, 'Optional unknown time lost');
    $valid['phases'][0]['at']='2026-11-15T23:30';
    check(Validator::clinicalDetails($valid)===$valid, 'Known time changed');
    $valid['phases'][0]['symptoms']=[];
    check(Validator::clinicalDetails($valid)===$valid, 'Time-only phase rejected');
}
$p=['phase'=>'aura','at'=>null,'symptoms'=>['Sehstörungen']];
foreach ([null,'bad',['aura'=>$p],[$p,$p],[array_replace($p,['phase'=>'bad'])],[array_replace($p,['symptoms'=>['bad']])],[array_replace($p,['symptoms'=>['Sehstörungen','Sehstörungen']])],[array_replace($p,['symptoms'=>[['nested']]])],[array_replace($p,['at'=>'2099-01-01T12:00'])],[array_replace($p,['at'=>'2026-02-30T12:00'])],[array_replace($p,['at'=>[]])],[array_replace($p,['symptoms'=>[]])],[array_replace($p,['extra'=>'unsupported'])]] as $phases) {
    check(Validator::clinicalDetails(['phases'=>$phases])===null, 'Malformed phase accepted');
}
$entry=['start'=>'2026-11-15T10:00','hours'=>1,'phases'=>[$p],'functionalImpact'=>3];
$details=Validator::details($entry);
check($details!==null && $details['phases']===[$p] && $details['functionalImpact']===3,'API details dropped clinical values');
check(!array_key_exists('phases',Validator::details(['start'=>'2026-11-15T10:00','hours'=>1])),'Legacy details acquired new keys');
echo "Clinical validation: optional legacy keys, levels/types, phase and symptom allowlists, timestamps, duplicate/empty/extra rejection passed\n";
