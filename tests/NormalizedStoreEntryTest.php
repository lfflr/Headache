<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCP { interface IDBConnection { public function getQueryBuilder(); } }
namespace {
    require_once __DIR__.'/../lib/Service/NormalizedStore.php';

    final class EntryResult {
        public bool $closed = false;
        public function __construct(private string|false $payload) {}
        public function fetchOne(): string|false { return $this->payload; }
        public function closeCursor(): void { $this->closed = true; }
    }
    final class EntryQuery {
        public string $table = '';
        public array $conditions = [];
        public function __construct(private EntryDatabase $db) {}
        public function select(string $column): self {
            if ($column !== 'payload') throw new \LogicException('Unexpected columns');
            return $this;
        }
        public function from(string $table): self { $this->table = $table; return $this; }
        public function expr(): self { return $this; }
        public function createNamedParameter(string $value): string { return $value; }
        public function eq(string $column, string $value): array { return [$column, $value]; }
        public function where(array $condition): self { $this->conditions[] = $condition; return $this; }
        public function andWhere(array $condition): self { $this->conditions[] = $condition; return $this; }
        public function executeQuery(): EntryResult {
            $this->db->queries[] = [$this->table, $this->conditions];
            return $this->db->last = new EntryResult($this->db->payload);
        }
    }
    final class EntryDatabase implements \OCP\IDBConnection {
        public string|false $payload = false;
        public array $queries = [];
        public ?EntryResult $last = null;
        public function getQueryBuilder(): EntryQuery { return new EntryQuery($this); }
    }

    $db = new EntryDatabase();
    $store = new \OCA\Headache\Service\NormalizedStore($db);
    if ($store->readEntry('alice', 'attacks', 'attack-1') !== null) throw new \LogicException('Missing row must return null');
    $db->payload = '{"id":"attack-1","hours":0.5}';
    $row = $store->readEntry('alice', 'attacks', 'attack-1');
    if ($row !== ['id' => 'attack-1', 'hours' => 0.5]) throw new \LogicException('Wrong row');
    if ($db->queries !== [
        ['hda_attacks', [['uid', 'alice'], ['attack_id', 'attack-1']]],
        ['hda_attacks', [['uid', 'alice'], ['attack_id', 'attack-1']]],
    ] || !$db->last?->closed) throw new \LogicException('Entry query was not scoped or closed');
    try { $store->readEntry('alice', 'invalid', 'attack-1'); throw new \LogicException('Invalid section accepted'); }
    catch (\InvalidArgumentException $expected) {}
    $db->payload = '{broken';
    try { $store->readEntry('alice', 'attacks', 'attack-1'); throw new \LogicException('Corrupt data accepted'); }
    catch (\JsonException $expected) {}
    echo "NormalizedStore: targeted, user-scoped entry reads passed\n";
}
