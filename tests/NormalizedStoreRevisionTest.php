<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCP { interface IDBConnection { public function getQueryBuilder(); } }
namespace {
    require_once __DIR__.'/../lib/Service/NormalizedStore.php';

    final class RevisionResult {
        public bool $closed = false;
        public function __construct(private int|false $revision) {}
        public function fetchOne(): int|false { return $this->revision; }
        public function closeCursor(): void { $this->closed = true; }
    }

    final class RevisionQuery {
        public array $filters = [];
        public function __construct(private RevisionDb $db) {}
        public function select(string $column): self {
            if ($column !== 'revision') throw new \LogicException('Unexpected revision query column');
            return $this;
        }
        public function from(string $table): self {
            if ($table !== 'hda_store_meta') throw new \LogicException('Unexpected table');
            return $this;
        }
        public function expr(): self { return $this; }
        public function createNamedParameter(string|int $value): string|int { return $value; }
        public function eq(string $field, string|int $value): array { return [$field, $value]; }
        public function where(array $filter): self { $this->filters[] = $filter; return $this; }
        public function andWhere(array $filter): self { $this->filters[] = $filter; return $this; }
        public function executeQuery(): RevisionResult {
            $this->db->queries[] = $this->filters;
            return $this->db->lastResult = new RevisionResult($this->db->revisionValue);
        }
    }

    final class RevisionDb implements \OCP\IDBConnection {
        public array $queries = [];
        public int|false $revisionValue = 7;
        public ?RevisionResult $lastResult = null;
        public function getQueryBuilder(): RevisionQuery { return new RevisionQuery($this); }
    }

    $db = new RevisionDb();
    $store = new \OCA\Headache\Service\NormalizedStore($db);
    if ($store->revision('alice') !== 7) throw new \LogicException('Incorrect revision');
    if ($db->queries !== [[['uid', 'alice'], ['format_version', 2]]])
        throw new \LogicException('Revision must use one user-scoped query with normalized format');
    if (!$db->lastResult?->closed) throw new \LogicException('Result cursor leaked');

    $db->revisionValue = false;
    if ($store->revision('bob') !== 0) throw new \LogicException('Missing revision must be zero');
    if (count($db->queries) !== 2 || $db->queries[1] !== [['uid', 'bob'], ['format_version', 2]])
        throw new \LogicException('Missing metadata lookup not scoped');
    echo "NormalizedStore revision: one query per lookup passed\n";
}
