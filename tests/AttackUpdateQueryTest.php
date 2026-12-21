<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCP { interface IDBConnection { public function getQueryBuilder(); } }
namespace {
    require_once __DIR__ . '/../lib/Service/NormalizedStore.php';

    final class AttackResult {
        private bool $served = false;
        public function __construct(private array $row) {}
        public function fetchAssociative(): array|false {
            if ($this->served) return false;
            $this->served = true;
            return $this->row;
        }
        public function closeCursor(): void {}
    }
    final class AttackQuery {
        private string $table = '';
        private array $sets = [];
        public function __construct(private AttackDb $db) {}
        public function select(string ...$fields): self { return $this; }
        public function from(string $table): self { $this->table = $table; return $this; }
        public function expr(): self { return $this; }
        public function createNamedParameter(mixed $value): mixed { return $value; }
        public function eq(string $field, mixed $value): array { return [$field, $value]; }
        public function where(array $condition): self { return $this; }
        public function andWhere(array $condition): self { return $this; }
        public function orX(array ...$conditions): array { return $conditions; }
        public function executeQuery(): AttackResult {
            if ($this->table !== 'hda_attacks') throw new \RuntimeException('Unexpected table');
            return new AttackResult(['attack_id' => 'attack-1', 'payload' => json_encode($this->db->old, JSON_THROW_ON_ERROR)]);
        }
        public function update(string $table): self { $this->table = $table; return $this; }
        public function set(string $field, mixed $value): self { $this->sets[$field] = $value; return $this; }
        public function executeStatement(): int {
            $this->db->updates[] = [$this->table, $this->sets];
            return 1;
        }
    }
    final class AttackDb implements \OCP\IDBConnection {
        public array $old = ['id' => 'attack-1', 'start' => '2026-11-08T12:00', 'pain' => 5];
        public array $updates = [];
        public function getQueryBuilder(): AttackQuery { return new AttackQuery($this); }
    }

    $db = new AttackDb();
    $store = new \OCA\Headache\Service\NormalizedStore($db);
    $writer = new \ReflectionMethod($store, 'writeRows');
    $new = ['id' => 'attack-1', 'start' => '2026-11-08T13:00', 'pain' => 5];
    $writer->invoke($store, 'alice', ['attacks' => [$new]], ['attacks' => ['attack-1']]);

    if (count($db->updates) !== 1) throw new \RuntimeException('Expected one atomic update');
    [$table, $fields] = $db->updates[0];
    if ($table !== 'hda_attacks' || ($fields['start_at'] ?? null) !== '2026-11-08T13:00') {
        throw new \RuntimeException('Indexed start time not written in same statement');
    }
    if (json_decode($fields['payload'] ?? '{}', true) !== $new) {
        throw new \RuntimeException('Updated attack payload mismatch');
    }

    echo "AttackUpdateQueryTest: atomic update passed\n";
}
