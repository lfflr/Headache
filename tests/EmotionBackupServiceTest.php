<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
require_once __DIR__.'/../lib/Service/EmotionBackupService.php';
use OCA\Headache\Service\EmotionBackupService;
$v=new EmotionBackupService();
$row=[
 'id'=>str_repeat('a',32),'ts'=>'2026-11-18T10:00:00Z',
 'davor'=>'','situation'=>'Test','gedanken'=>'','verhalten'=>'',
 'emotions'=>[['name'=>'ruhig','pct'=>0]]
];
$backup=['schema'=>'kst-emotion-backup-v1','entries'=>[$row]];
$good=$v->validate($backup);
if (count($good)!==1||$good[0]['payload']['emotions'][0]['pct']!==0) throw new RuntimeException('Zero lost');
function rejectsEmotion(EmotionBackupService $v,array $backup):void {
 try {$v->validate($backup);}catch(InvalidArgumentException $e){return;}
 throw new RuntimeException('Invalid emotion backup accepted');
}
$x=$backup;$x['entries'][]=$row;rejectsEmotion($v,$x);
$x=$backup;$x['entries'][0]['id']='abc';rejectsEmotion($v,$x);
$x=$backup;$x['entries'][0]['ts']='2099-01-01T00:00:00Z';rejectsEmotion($v,$x);
$x=$backup;$x['entries'][0]['ts']='2026-02-30T10:00:00Z';rejectsEmotion($v,$x);
$x=$backup;$x['entries'][0]['emotions'][0]['pct']=101;rejectsEmotion($v,$x);
$x=$backup;$x['entries'][0]['emotions'][0]['pct']='10';rejectsEmotion($v,$x);
$x=$backup;$x['entries'][0]['situation']=str_repeat('x',501);rejectsEmotion($v,$x);
$x=$backup;$x['entries'][0]['emotions']=[];$x['entries'][0]['situation']='';rejectsEmotion($v,$x);
$x=$backup;$x['schema']='wrong';rejectsEmotion($v,$x);
echo "EmotionBackupServiceTest: zero, duplicates, dates, validation and schema passed\n";
