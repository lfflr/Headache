<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
namespace OCP { interface IDBConnection { public function getQueryBuilder(); } }
namespace {
    require_once __DIR__.'/../lib/Service/NormalizedStore.php';
    final class GarminStatusResult {
        public bool $closed = false;
        private int $offset = 0;
        public function __construct(private array $rows) {}
        public function fetchOne(): string|false { return $this->rows[$this->offset++] ?? false; }
        public function closeCursor(): void { $this->closed = true; }
    }
    final class GarminStatusQuery {
        private array $filter;
        public function __construct(private GarminStatusDb $db) {}
        public function select(string $field): self {
            if ($field !== 'payload') throw new \LogicException('Unexpected select');
            return $this;
        }
        public function from(string $table): self {
            if ($table !== 'hda_garmin') throw new \LogicException('Unexpected table');
            return $this;
        }
        public function expr(): self { return $this; }
        public function createNamedParameter(string $value): string { return $value; }
        public function eq(string $field, string $value): array { return [$field,$value]; }
        public function where(array $filter): self { $this->filter=$filter; return $this; }
        public function executeQuery(): GarminStatusResult {
            if ($this->filter[0] !== 'uid') throw new \LogicException('Missing UID filter');
            return $this->db->result = new GarminStatusResult($this->db->rows[$this->filter[1]] ?? []);
        }
    }
    final class GarminStatusDb implements \OCP\IDBConnection {
        public array $rows = [];
        public ?GarminStatusResult $result = null;
        public function getQueryBuilder(): GarminStatusQuery { return new GarminStatusQuery($this); }
    }
    $db=new GarminStatusDb();
    $row=static fn(string $time, string $source='garmin-personal-api'): string => json_encode(['source'=>$source,'importedAt'=>$time],JSON_THROW_ON_ERROR);
    $db->rows['alice']=[$row('2026-11-12T07:00:00+02:00'),$row('2026-11-12T06:30:00+00:00'),$row('invalid'),$row('2026-11-13T12:00:00Z','manual')];
    $db->rows['bob']=[$row('2026-11-14T12:00:00Z')];
    $store=new \OCA\Headache\Service\NormalizedStore($db);
    if ($store->lastGarminImport('alice') !== '2026-11-12T06:30:00+00:00') throw new \LogicException('Timestamp comparison/source validation failed');
    if (!$db->result?->closed) throw new \LogicException('Cursor leaked');
    if ($store->lastGarminImport('bob') !== '2026-11-14T12:00:00Z') throw new \LogicException('User isolation failed');
    if ($store->lastGarminImport('empty') !== null) throw new \LogicException('Empty status failed');
    $db->rows['broken']=['{'];
    try { $store->lastGarminImport('broken'); throw new \LogicException('Malformed payload accepted'); }
    catch (\JsonException $expected) { if (!$db->result?->closed) throw new \LogicException('Error cursor leaked'); }
    echo "LastGarminImport: owner scope, timestamps, source, empty and corrupt records passed\n";
}
