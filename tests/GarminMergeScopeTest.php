<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCP { interface IDBConnection { public function getQueryBuilder(); } }
namespace {
    require_once __DIR__ . '/../lib/Service/GarminResponseParser.php';
    require_once __DIR__ . '/../lib/Service/NormalizedStore.php';

    final class GarminQueryResult {
        public function fetchAssociative(): false { return false; }
        public function closeCursor(): void {}
    }

    final class GarminQuery {
        public string $table = '';
        public array $whereClauses = [];
        public function __construct(private GarminDb $db) {}
        public function select(string ...$columns): self { return $this; }
        public function from(string $table): self { $this->table = $table; return $this; }
        public function expr(): self { return $this; }
        public function createNamedParameter(mixed $value): mixed { return $value; }
        public function eq(string $column, mixed $value): array { return ['eq', $column, $value]; }
        public function orX(array ...$conditions): array { return ['or', $conditions]; }
        public function where(array $condition): self { $this->whereClauses[] = $condition; return $this; }
        public function andWhere(array $condition): self { $this->whereClauses[] = $condition; return $this; }
        public function executeQuery(): GarminQueryResult {
            $this->db->reads[] = [$this->table, $this->whereClauses];
            return new GarminQueryResult();
        }
        public function insert(string $table): self { return $this; }
        public function values(array $values): self { return $this; }
        public function executeStatement(): int { return 1; }
    }

    final class GarminDb implements \OCP\IDBConnection {
        public array $reads = [];
        public int $transactions = 0;
        public function getQueryBuilder(): GarminQuery { return new GarminQuery($this); }
        public function beginTransaction(): void { ++$this->transactions; }
        public function commit(): void {}
        public function rollBack(): void {}
    }

    $db = new GarminDb();
    $store = new \OCA\Headache\Service\NormalizedStore($db);

    if ($store->mergeGarmin('alice', [], '2026-11-08T00:00:00Z') !== 0 || $db->transactions !== 0) {
        throw new \RuntimeException('Empty import must not open a transaction');
    }
    $items = ['2026-11-07' => ['stress' => 20], '2026-11-08' => ['sleep' => 7.5]];
    if ($store->mergeGarmin('alice', $items, '2026-11-08T00:00:00Z') !== 2) {
        throw new \RuntimeException('Expected two changed Garmin days');
    }
    $query = $db->reads[0] ?? null;
    if ($query === null || $query[0] !== 'hda_garmin') {
        throw new \RuntimeException('Unexpected Garmin source table');
    }
    $conditions = $query[1];
    if ($conditions !== [
        ['eq', 'uid', 'alice'],
        ['or', [['eq', 'entry_date', '2026-11-07'], ['eq', 'entry_date', '2026-11-08']]],
    ]) {
        throw new \RuntimeException('Garmin query must be restricted to requested dates');
    }

    echo "GarminMergeScopeTest: targeted date reads passed\n";
}
