<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
namespace OCP { interface IDBConnection { public function getQueryBuilder(); } }
namespace {
require_once __DIR__.'/../lib/Service/AttackInputValidator.php';
require_once __DIR__.'/../lib/Service/NormalizedStore.php';
final class SpacingResult {
    private int $offset=0;
    public function __construct(private array $rows) {}
    public function fetchOne(): mixed { return $this->rows ? array_values($this->rows[0])[0] : false; }
    public function fetchAssociative(): array|false { return $this->rows[$this->offset++] ?? false; }
    public function closeCursor(): void {}
}
final class SpacingDb implements \OCP\IDBConnection {
    public array $tables=['hda_store_meta'=>[['uid'=>'alice','revision'=>0],['uid'=>'bob','revision'=>0]],'hda_attacks'=>[]];
    private array $backup=[];
    public function getQueryBuilder(): SpacingQuery { return new SpacingQuery($this); }
    public function beginTransaction(): void { $this->backup=$this->tables; }
    public function commit(): void { $this->backup=[]; }
    public function rollBack(): void { $this->tables=$this->backup;$this->backup=[]; }
}
final class SpacingQuery {
    private string $table='', $operation='select';
    private array $filters=[], $columns=[], $values=[];
    public function __construct(private SpacingDb $db) {}
    public function select(string ...$columns): self { $this->columns=$columns;return $this; }
    public function from(string $table): self { $this->table=$table;return $this; }
    public function update(string $table): self { $this->operation='update';return $this->from($table); }
    public function insert(string $table): self { $this->operation='insert';return $this->from($table); }
    public function delete(string $table): self { $this->operation='delete';return $this->from($table); }
    public function set(string $column,mixed $value): self { $this->values[$column]=$value;return $this; }
    public function values(array $values): self { $this->values=$values;return $this; }
    public function expr(): self { return $this; }
    public function createNamedParameter(mixed $value): mixed { return $value; }
    public function eq(string $key,mixed $value): callable { return static fn(array $row): bool => ($row[$key]??null)===$value; }
    public function orX(callable ...$filters): callable { return static function(array $row) use($filters): bool { foreach($filters as $filter)if($filter($row))return true;return false; }; }
    public function where(callable $filter): self { $this->filters=[$filter];return $this; }
    public function andWhere(callable $filter): self { $this->filters[]=$filter;return $this; }
    private function matches(array $row): bool { foreach($this->filters as $filter)if(!$filter($row))return false;return true; }
    public function executeQuery(): SpacingResult {
        $rows=[];foreach($this->db->tables[$this->table]??[] as $row)if($this->matches($row))$rows[]=array_intersect_key($row,array_flip($this->columns));
        return new SpacingResult($rows);
    }
    public function executeStatement(): int {
        if($this->operation==='insert'){$this->db->tables[$this->table][]=$this->values;return 1;}
        $count=0;
        foreach($this->db->tables[$this->table] as $index=>$row){
            if(!$this->matches($row))continue;$count++;
            if($this->operation==='delete')unset($this->db->tables[$this->table][$index]);
            else $this->db->tables[$this->table][$index]=array_replace($row,$this->values);
        }
        return $count;
    }
}
$db=new SpacingDb();$store=new \OCA\Headache\Service\NormalizedStore($db);
$write=static function(string $uid,string $id,string $start,int $revision)use($store):int {
    return $store->write($uid,['attacks'=>[['id'=>$id,'start'=>$start]]],$revision,['attacks'=>[$id]]);
};
if($write('alice','a','2026-11-15T23:30',0)!==1)throw new \RuntimeException('Initial create failed');
foreach(['2026-11-15T23:30','2026-11-16T00:29','2026-11-15T22:31'] as $start){
    $before=$db->tables;
    try{$write('alice','duplicate',$start,1);throw new \LogicException('Duplicate accepted');}
    catch(\RuntimeException $e){if($e->getMessage()!=='attack_too_close')throw $e;}
    if($db->tables!==$before)throw new \LogicException('Rejected create changed rows or revision');
}
if($write('bob','b','2026-11-15T23:30',0)!==1)throw new \LogicException('User isolation failed');
if($write('alice','next','2026-11-16T00:30',1)!==2)throw new \LogicException('One hour boundary rejected');
$before=$db->tables;
try{$write('alice','parallel','2026-11-16T01:30',1);throw new \LogicException('Stale parallel revision accepted');}
catch(\RuntimeException $e){if($e->getMessage()!=='journal_revision_conflict')throw $e;}
if($db->tables!==$before)throw new \LogicException('Stale write changed storage');
if($write('alice','a','2026-11-15T23:31',2)!==3)throw new \LogicException('Existing edit rejected');
echo "Attack spacing store: user isolation, rollback, 59/60 minute boundary, existing edit and stale parallel revision passed\n";
}
