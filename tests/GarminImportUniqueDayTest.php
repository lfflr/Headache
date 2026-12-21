<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
namespace Doctrine\DBAL\Exception { class UniqueConstraintViolationException extends \RuntimeException {} }
namespace OCP { interface IDBConnection { public function getQueryBuilder(); } }
namespace OCP\DB {
    class Exception extends \RuntimeException {
        public const REASON_UNIQUE_CONSTRAINT_VIOLATION = 14;
        public function __construct(private int $reason) { parent::__construct('Nextcloud constraint violation'); }
        public function getReason(): int { return $this->reason; }
    }
}
namespace {
require_once __DIR__.'/../lib/Service/GarminResponseParser.php';
require_once __DIR__.'/../lib/Service/NormalizedStore.php';

final class UniqueGarminResult {
    private int $index = 0;
    public function __construct(private array $rows) {}
    public function fetchAssociative(): array|false { return $this->rows[$this->index++] ?? false; }
    public function closeCursor(): void {}
}
final class UniqueGarminDB implements \OCP\IDBConnection {
    /** @var array<string,array<string,array<string,mixed>>> */
    public array $rows = [];
    public int $inserts = 0;
    public int $updates = 0;
    public $beforeStatement = null;
    public int $rollbacks = 0;
    public bool $throwNextcloudDuplicate = false;
    public function getQueryBuilder(): UniqueGarminQuery { return new UniqueGarminQuery($this); }
    public function beginTransaction(): void {}
    public function commit(): void {}
    public function rollBack(): void { ++$this->rollbacks; }
}
final class UniqueGarminQuery {
    private string $table = '';
    private string $operation = '';
    private array $conditions = [];
    private array $values = [];
    public function __construct(private UniqueGarminDB $db) {}
    public function select(string ...$columns): self { return $this; }
    public function from(string $table): self { $this->table = $table; return $this; }
    public function expr(): self { return $this; }
    public function createNamedParameter(mixed $value): mixed { return $value; }
    public function eq(string $key, mixed $value): array { return ['eq', $key, $value]; }
    public function orX(array ...$expressions): array { return ['or', $expressions]; }
    public function where(array $condition): self { $this->conditions = [$condition]; return $this; }
    public function andWhere(array $condition): self { $this->conditions[] = $condition; return $this; }
    public function update(string $table): self { $this->operation = 'update'; $this->table = $table; return $this; }
    public function insert(string $table): self { $this->operation = 'insert'; $this->table = $table; return $this; }
    public function set(string $field, mixed $value): self { $this->values[$field] = $value; return $this; }
    public function values(array $values): self { $this->values = $values; return $this; }
    private function matchesCondition(array $condition, array $row): bool {
        if ($condition[0] === 'or') {
            foreach ($condition[1] as $part) if ($this->matchesCondition($part, $row)) return true;
            return false;
        }
        return ($row[$condition[1]] ?? null) === $condition[2];
    }
    private function matches(array $row): bool {
        foreach ($this->conditions as $condition) if (!$this->matchesCondition($condition, $row)) return false;
        return true;
    }
    public function executeQuery(): UniqueGarminResult {
        $found = [];
        foreach ($this->db->rows as $perUser) foreach ($perUser as $row) {
            if ($this->matches($row)) $found[] = $row;
        }
        return new UniqueGarminResult($found);
    }
    public function executeStatement(): int {
        $hook = $this->db->beforeStatement;
        if ($hook !== null) { $this->db->beforeStatement = null; $hook($this->db); }
        if ($this->table !== 'hda_garmin') throw new \RuntimeException('unexpected_table');
        if ($this->operation === 'insert') {
            $uid = (string)$this->values['uid'];
            $date = (string)$this->values['entry_date'];
            if (isset($this->db->rows[$uid][$date])) {
                if ($this->db->throwNextcloudDuplicate) throw new \OCP\DB\Exception(\OCP\DB\Exception::REASON_UNIQUE_CONSTRAINT_VIOLATION);
                throw new \Doctrine\DBAL\Exception\UniqueConstraintViolationException('duplicate_primary_key');
            }
            $this->db->rows[$uid][$date] = $this->values;
            $this->db->inserts++;
            return 1;
        }
        if ($this->operation === 'update') {
            foreach ($this->db->rows as $uid => $perUser) foreach ($perUser as $date => $row) {
                if (!$this->matches($row)) continue;
                $this->db->rows[$uid][$date] = array_replace($row, $this->values);
                $this->db->updates++;
                return 1;
            }
            return 0;
        }
        throw new \RuntimeException('unexpected_operation');
    }
}
function expectGarmin(bool $condition, string $message): void {
    if (!$condition) throw new \RuntimeException($message);
}
$db = new UniqueGarminDB();
$store = new \OCA\Headache\Service\NormalizedStore($db);
$date = '2026-11-17';
$first = ['sleep'=>7.2,'steps'=>0,'restStressDuration'=>3600];
expectGarmin($store->mergeGarmin('user_a', [$date=>$first], '2026-11-17T08:00:00Z') === 1, 'first insert');
expectGarmin($store->mergeGarmin('user_a', [$date=>$first], '2026-11-17T09:00:00Z') === 0, 'repeat unchanged');
expectGarmin($store->mergeGarmin('user_a', [$date=>['steps'=>100,'vigorousIntensityMinutes'=>0]], '2026-11-17T10:00:00Z') === 1, 'partial update');
expectGarmin($store->mergeGarmin('user_a', [$date=>['steps'=>100]], '2026-11-17T11:00:00Z') === 0, 'partial repeat');
expectGarmin($store->mergeGarmin('user_b', [$date=>$first], '2026-11-17T08:00:00Z') === 1, 'second user insert');
expectGarmin($store->mergeGarmin('user_a', ['2026-11-16'=>['sleep'=>6]], '2026-11-17T11:00:00Z') === 1, 'different day');
expectGarmin($db->inserts === 3 && $db->updates === 1, 'only one inserted row per user/day');
expectGarmin(count($db->rows['user_a']) === 2 && count($db->rows['user_b']) === 1, 'user/date isolation');
$entry = json_decode($db->rows['user_a'][$date]['payload'], true, 512, JSON_THROW_ON_ERROR);
expectGarmin($entry['sleep'] === 7.2 && $entry['steps'] === 100
    && $entry['restStressDuration'] === 3600 && $entry['vigorousIntensityMinutes'] === 0,
    'merge preserves old details and real zero');
expectGarmin($entry['importedAt'] === '2026-11-17T10:00:00Z', 'unchanged import does not rewrite timestamp');

 // Simulate two workers reading the same absent date, followed by a racing insert.
 $raceDate = '2026-11-15';
 $db->beforeStatement = static function (UniqueGarminDB $db) use ($raceDate): void {
     $db->rows['user_a'][$raceDate] = [
         'uid'=>'user_a', 'entry_date'=>$raceDate,
         'payload'=>json_encode(['sleep'=>6.5, 'source'=>'garmin-personal-api', 'importedAt'=>'2026-11-17T09:00:00Z'], JSON_THROW_ON_ERROR),
     ];
 };
 expectGarmin($store->mergeGarmin('user_a', [$raceDate=>['steps'=>42]], '2026-11-17T12:00:00Z') === 1, 'concurrent insert merged');
 $after = json_decode($db->rows['user_a'][$raceDate]['payload'], true, 512, JSON_THROW_ON_ERROR);
 expectGarmin($after['sleep'] === 6.5 && $after['steps'] === 42, 'concurrent insert keeps both fields');
 expectGarmin($db->rollbacks === 1, 'first insert conflict rolled back');

 // Simulate another writer changing a row after it has been read.
 $db->beforeStatement = static function (UniqueGarminDB $db) use ($raceDate): void {
     $current = json_decode($db->rows['user_a'][$raceDate]['payload'], true, 512, JSON_THROW_ON_ERROR);
     $current['restingHr'] = 55;
     $db->rows['user_a'][$raceDate]['payload'] = json_encode($current, JSON_THROW_ON_ERROR);
 };
 expectGarmin($store->mergeGarmin('user_a', [$raceDate=>['stress'=>18]], '2026-11-17T13:00:00Z') === 1, 'stale update retried');
 $after = json_decode($db->rows['user_a'][$raceDate]['payload'], true, 512, JSON_THROW_ON_ERROR);
 expectGarmin($after['sleep'] === 6.5 && $after['steps'] === 42 && $after['restingHr'] === 55
     && $after['stress'] === 18, 'stale update preserves concurrent fields');
 expectGarmin($db->rollbacks === 2, 'stale update rolled back once');
 echo "GarminImportUniqueDayTest: concurrent insert and stale update retries passed\n";

 // Garmin may revise measurements of a previous day. An actual changed value
 // must win over the previously imported value, including a real zero.
 $correctedDay = '2026-11-16';
 expectGarmin($store->mergeGarmin('user_a', [$correctedDay=>['sleep'=>7.25, 'steps'=>200]], '2026-11-18T07:00:00Z') === 1, 'late Garmin correction updates prior day');
 $corrected = json_decode($db->rows['user_a'][$correctedDay]['payload'], true, 512, JSON_THROW_ON_ERROR);
 expectGarmin($corrected['sleep'] === 7.25 && $corrected['steps'] === 200, 'new Garmin measurements replace old measurements');
 expectGarmin($store->mergeGarmin('user_a', [$correctedDay=>['sleep'=>7.25]], '2026-11-18T08:00:00Z') === 0, 'unchanged Garmin retry does not rewrite');
 expectGarmin($store->mergeGarmin('user_a', [$correctedDay=>['steps'=>0]], '2026-11-18T09:00:00Z') === 1, 'Garmin correction to real zero persists');
 $corrected = json_decode($db->rows['user_a'][$correctedDay]['payload'], true, 512, JSON_THROW_ON_ERROR);
 expectGarmin($corrected['sleep'] === 7.25 && $corrected['steps'] === 0, 'missing fields retain prior Garmin measurements');
 expectGarmin($corrected['importedAt'] === '2026-11-18T09:00:00Z', 'changed values update import timestamp');
 echo "GarminImportUniqueDayTest: retroactive corrections, zero and missing values passed\n";

// A delayed response from an older request must never revert an already
// persisted Garmin correction, including a previously updated zero.
$correctedBefore = $db->rows['user_a'][$correctedDay]['payload'];
$writesBefore = $db->updates;
expectGarmin($store->mergeGarmin('user_a', [$correctedDay=>['sleep'=>3.0,'steps'=>999]],
    '2026-11-18T08:00:00Z') === 0, 'delayed older Garmin import skipped');
expectGarmin($db->rows['user_a'][$correctedDay]['payload'] === $correctedBefore,
    'older import must preserve newer sleep and steps');
expectGarmin($db->updates === $writesBefore, 'older delayed import must not write');
expectGarmin($store->mergeGarmin('user_a', [$correctedDay=>['sleep'=>7.5]],
    '2026-11-18T10:00:00Z') === 1, 'newer Garmin correction still accepted');
echo "GarminImportUniqueDayTest: out-of-order import cannot revert newer corrections passed\\n";

// Nextcloud 35 wraps unique violations as OCP\\DB\\Exception, not
// necessarily as a Doctrine or PDO exception. Exercise that public API path.
$db->throwNextcloudDuplicate = true;
$ncDate = '2026-11-14';
$db->beforeStatement = static function (UniqueGarminDB $db) use ($ncDate): void {
    $db->rows['user_a'][$ncDate] = [
        'uid'=>'user_a', 'entry_date'=>$ncDate,
        'payload'=>json_encode(['sleep'=>6.25,'importedAt'=>'2026-11-18T08:00:00Z'], JSON_THROW_ON_ERROR),
    ];
};
$rollbacksBefore = $db->rollbacks;
expectGarmin($store->mergeGarmin('user_a', [$ncDate=>['steps'=>123]], '2026-11-18T11:00:00Z') === 1,
    'Nextcloud wrapped unique constraint retried');
$ncEntry = json_decode($db->rows['user_a'][$ncDate]['payload'], true, 512, JSON_THROW_ON_ERROR);
expectGarmin($ncEntry['sleep'] === 6.25 && $ncEntry['steps'] === 123,
    'Nextcloud duplicate retry retains concurrent readings');
expectGarmin($db->rollbacks === $rollbacksBefore + 1, 'Nextcloud duplicate attempt rolled back');
echo "GarminImportUniqueDayTest: Nextcloud DB exception retry passed\\n";

echo "GarminImportUniqueDayTest: one row per user/date, repeat import, partial merge, zero and user isolation passed\n";
}
