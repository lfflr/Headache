<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
namespace OCP { interface IDBConnection { public function getQueryBuilder(); } }
namespace {
 require_once __DIR__.'/../lib/Service/GarminResponseParser.php';
 require_once __DIR__.'/../lib/Service/NormalizedStore.php';
 final class DetailResult {
  private bool $read=false;
  public function __construct(private array $payload) {}
  public function fetchAssociative(): array|false {if($this->read)return false;$this->read=true;return ['entry_date'=>'2026-11-01','payload'=>json_encode($this->payload)];}
  public function closeCursor(): void {}
 }
 final class DetailQuery {
  private ?string $payload=null;
  public function __construct(private DetailDb $db){}
  public function select(string ...$c):self{return $this;}
  public function from(string $t):self{return $this;}
  public function expr():self{return $this;}
  public function createNamedParameter(mixed $v):mixed{return $v;}
  public function eq(string $c,mixed $v):array{return [$c,$v];}
  public function orX(array ...$c):array{return $c;}
  public function where(array $c):self{return $this;}
  public function andWhere(array $c):self{return $this;}
  public function executeQuery():DetailResult{return new DetailResult($this->db->stored);}
  public function update(string $t):self{return $this;}
  public function set(string $c,mixed $v):self{if($c==='payload')$this->payload=$v;return $this;}
  public function executeStatement():int{$this->db->stored=json_decode($this->payload,true,512,JSON_THROW_ON_ERROR);return 1;}
 }
 final class DetailDb implements \OCP\IDBConnection {
  public array $stored=['sleep'=>7.5,'stress'=>30,'deepSleepSeconds'=>3600,'restStressDuration'=>18000,'source'=>'garmin-personal-api','importedAt'=>'2026-11-01T10:00:00Z'];
  public function getQueryBuilder():DetailQuery{return new DetailQuery($this);}
  public function beginTransaction():void{}
  public function commit():void{}
  public function rollBack():void{}
 }
 $db=new DetailDb();$store=new \OCA\Headache\Service\NormalizedStore($db);
 if($store->mergeGarmin('alice',['2026-11-01'=>['sleep'=>7.5]],'2026-11-02T10:00:00Z')!==0)throw new \RuntimeException('Unchanged summary must not rewrite');
 if($store->mergeGarmin('alice',['2026-11-01'=>['highStressDuration'=>0,'deepSleepSeconds'=>4000]],'2026-11-02T10:00:00Z')!==1)throw new \RuntimeException('Detail-only change must persist');
 if($db->stored['highStressDuration']!==0||$db->stored['deepSleepSeconds']!==4000||$db->stored['restStressDuration']!==18000||$db->stored['sleep']!==7.5)throw new \RuntimeException('Detail merge lost values');
 if($store->mergeGarmin('alice',['2026-11-01'=>['highStressDuration'=>0,'deepSleepSeconds'=>4000]],'2026-11-03T10:00:00Z')!==0)throw new \RuntimeException('Identical details must not rewrite');
 if($db->stored['importedAt']!=='2026-11-02T10:00:00Z')throw new \RuntimeException('Timestamp changed without new values');
 if($store->mergeGarmin('alice',['2026-11-01'=>['steps'=>12345,'moderateIntensityMinutes'=>20.0,'vigorousIntensityMinutes'=>0.0]],'2026-11-04T10:00:00Z')!==1)throw new \RuntimeException('Activity-only change must persist');
 if($db->stored['steps']!==12345||$db->stored['moderateIntensityMinutes']!=20||$db->stored['vigorousIntensityMinutes']!=0||$db->stored['deepSleepSeconds']!==4000)throw new \RuntimeException('Activity merge lost values');
 if($store->mergeGarmin('alice',['2026-11-01'=>['steps'=>12345]],'2026-11-05T10:00:00Z')!==0)throw new \RuntimeException('Partial identical activity must not rewrite');
 $sleepTimes=['sleepStartAt'=>strtotime('2026-10-31T22:30:00Z'),'sleepEndAt'=>strtotime('2026-11-01T06:00:00Z')];
 if($store->mergeGarmin('alice',['2026-11-01'=>$sleepTimes],'2026-11-05T10:00:00Z')!==1)throw new \RuntimeException('Sleep times must persist on their own');
 $store->mergeGarmin('alice',['2026-11-01'=>['steps'=>15000]],'2026-11-06T10:00:00Z');
 if(array_intersect_key($db->stored,$sleepTimes)!==$sleepTimes)throw new \RuntimeException('A later import without sleep times erased them');
 echo "GarminDetailsStoreTest: detail-only updates, zero, partial merges, idempotence and timestamps passed\n";
}
