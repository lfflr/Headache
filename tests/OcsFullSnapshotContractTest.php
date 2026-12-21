<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

/**
 * OCS full-snapshot restore: offline security contracts, no DB or Nextcloud.
 * The OCS route must retain the Legacy revision and 3-day immutability rules.
 */
require_once dirname(__DIR__).'/lib/Service/DayEditPolicy.php';

use OCA\Headache\Service\DayEditPolicy;

function snapshotCheck(bool $ok, string $message): void {
    if (!$ok) throw new RuntimeException($message);
}
$cutoff = '2026-11-18';
$persisted = ['2026-11-01'=>['note'=>'Altbestand'], '2026-11-20'=>['note'=>'Aktuell']];
$copy = $persisted;
snapshotCheck(DayEditPolicy::allows($copy,$persisted,$cutoff), 'Identical snapshot must be permitted');
snapshotCheck(!DayEditPolicy::allows(['2026-11-20'=>$persisted['2026-11-20']],$persisted,$cutoff), 'Historical deletion accepted');
$changed = $persisted;
$changed['2026-11-01']=['note'=>'manipuliert'];
snapshotCheck(!DayEditPolicy::allows($changed,$persisted,$cutoff), 'Historical overwrite accepted');
$added = $persisted + ['2026-10-01'=>['note'=>'Synthetisches Backup']];
snapshotCheck(!DayEditPolicy::allows($added,$persisted,$cutoff), 'Historical insertion without restore opt-in accepted');
snapshotCheck(DayEditPolicy::allows($added,$persisted,$cutoff,null,false,true), 'Additive restore rejected');
snapshotCheck(!DayEditPolicy::allows($changed,$persisted,$cutoff,null,false,true), 'Additive restore overwrote existing row');
snapshotCheck(!DayEditPolicy::allows([], $persisted, $cutoff,null,true), 'Initial restore overwrote existing row');
snapshotCheck(DayEditPolicy::allows($added, [], $cutoff,null,true), 'Initial restore of empty diary rejected');
snapshotCheck(!DayEditPolicy::allows($added, [], $cutoff,'2026-10-01',true), 'Entry update bypassed restore lock');

$api = file_get_contents(dirname(__DIR__).'/lib/Controller/ApiController.php');
$ocs = file_get_contents(dirname(__DIR__).'/lib/Controller/OcsWriteController.php');
snapshotCheck(is_string($api) && is_string($ocs),'Controller source unavailable');
$start = strpos($api,'private function saveSnapshot(');
$end = strpos($api,'private function bodyInput()', $start === false ? 0 : $start);
snapshotCheck($start!==false && $end>$start,'Snapshot implementation not found');
$body = substr($api,$start,$end-$start);
foreach ([
    "['_revision']", "'missing_revision'", "'_restoreHistorical'",
    "'_restoreMissingHistorical'", "'restore_existing_day_conflict'",
    'empty($existingData[\'days\'])', 'empty($existingData[\'attacks\'])',
    'DayEditPolicy::allows(', "'attack_locked'", "'revision_conflict'",
    "'storage_unavailable'", '$this->writeData(',
] as $needle) {
    snapshotCheck(str_contains($body,$needle),'Missing full-snapshot safeguard: '.$needle);
}
snapshotCheck(strpos($body,"'missing_revision'")<strpos($body,'$this->writeData('),'Revision checked after write');
snapshotCheck(strpos($body,'DayEditPolicy::allows(')<strpos($body,'$this->writeData('),'Day lock checked after write');
snapshotCheck(str_contains($ocs,"rejectDisabledRoute('save')"),'OCS full-snapshot route gate missing');
snapshotCheck(str_contains($ocs,'$this->diary->save()'),'OCS snapshot must delegate to Legacy');
echo 'OcsFullSnapshotContractTest: revision, additive historical restore, immutable rows, and Legacy delegation passed'.PHP_EOL;
