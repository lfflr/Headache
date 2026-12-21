<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Service;

use OCP\IDBConnection;

/** Per-user row storage; original hda_journal remains a non-destructive rollback snapshot. */
final class NormalizedStore {
    private ?bool $available = null;
    private const MAP = [
        'days' => ['hda_days', 'entry_date'],
        'attacks' => ['hda_attacks', 'attack_id'],
        'garminHistory' => ['hda_garmin', 'entry_date'],
        'legacy' => ['hda_legacy', 'entry_month'],
    ];

    public function __construct(private IDBConnection $dbConnection) {}

    public function isAvailable(): bool {
        if ($this->available !== null) return $this->available;
        try {
            $qb = $this->dbConnection->getQueryBuilder();
            $qb->select('uid')->from('hda_store_meta')->setMaxResults(1);
            $qb->executeQuery()->closeCursor();
            return $this->available = true;
        } catch (\Throwable $e) {
            // Do not mistake a temporary database failure for an unmigrated app.
            throw new \RuntimeException('normalized_storage_unavailable', 0, $e);
        }
    }

    public function isReady(string $uid): bool {
        if (!$this->isAvailable()) return false;
        $qb = $this->dbConnection->getQueryBuilder();
        $qb->select('uid')->from('hda_store_meta')
            ->where($qb->expr()->eq('uid', $qb->createNamedParameter($uid)))
            ->andWhere($qb->expr()->eq('format_version', $qb->createNamedParameter(2)));
        $r = $qb->executeQuery();
        $found = $r->fetchOne() !== false;
        $r->closeCursor();
        return $found;
    }

    /** Latest persisted Garmin import, including manual day/range imports. */
    public function lastGarminImport(string $uid): ?string {
        $qb = $this->dbConnection->getQueryBuilder();
        $qb->select('payload')->from('hda_garmin')
            ->where($qb->expr()->eq('uid', $qb->createNamedParameter($uid)));
        $result = $qb->executeQuery();
        $latest = null;
        $latestTime = 0;
        try {
            while (($payload = $result->fetchOne()) !== false) {
                $entry = json_decode((string)$payload, true, 512, JSON_THROW_ON_ERROR);
                $value = $entry['importedAt'] ?? null;
                if (($entry['source'] ?? '') !== 'garmin-personal-api' || !is_string($value)
                    || !preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/D', $value)) continue;
                $time = strtotime($value);
                if ($time !== false && $time > $latestTime) {
                    $latestTime = $time;
                    $latest = $value;
                }
            }
        } finally { $result->closeCursor(); }
        return $latest;
    }

    public function revision(string $uid): int {
        // A single user-scoped query checks readiness and fetches the revision.
        // The former isReady() call caused an unnecessary second roundtrip.
        $qb = $this->dbConnection->getQueryBuilder();
        $qb->select('revision')->from('hda_store_meta')
            ->where($qb->expr()->eq('uid', $qb->createNamedParameter($uid)))
            ->andWhere($qb->expr()->eq('format_version', $qb->createNamedParameter(2)));
        $result = $qb->executeQuery();
        $value = $result->fetchOne();
        $result->closeCursor();
        return $value === false ? 0 : (int)$value;
    }

    /**
     * Calendar markers only: two owner-scoped, indexed date-range queries.
     * Attack payloads are classified within the requested month; only dates are returned.
     * @return array{days: list<string>, attacks: list<string>, complaints: list<string>}
     */
    public function monthMarkers(string $uid, string $month): array {
        $from = $month . '-01';
        $until = (new \DateTimeImmutable($from))->modify('first day of next month')->format('Y-m-d');
        $markers = ['days' => [], 'attacks' => [], 'complaints' => []];
        foreach ([
            ['days', 'hda_days', 'entry_date', $from, $until],
            ['attacks', 'hda_attacks', 'start_at', $from . 'T00:00', $until . 'T00:00'],
        ] as [$section, $table, $column, $low, $high]) {
            $qb = $this->dbConnection->getQueryBuilder();
            $qb->select($column)->from($table)
                ->where($qb->expr()->eq('uid', $qb->createNamedParameter($uid)))
                ->andWhere($qb->expr()->gte($column, $qb->createNamedParameter($low)))
                ->andWhere($qb->expr()->lt($column, $qb->createNamedParameter($high)));
            if ($section === 'attacks') $qb->addSelect('payload');
            $result = $qb->executeQuery();
            $found = [];
            while (($row = $result->fetchAssociative()) !== false) {
                $date = substr((string)$row[$column], 0, 10);
                if (!preg_match('/^\d{4}-\d{2}-\d{2}$/D', $date)) continue;
                if ($section === 'attacks') {
                    $attack = json_decode((string)$row['payload'], true);
                    if (!is_array($attack)) throw new \RuntimeException('invalid_attack_payload');
                    if (AttackInputValidator::isDiffuse($attack)) {
                        $markers['complaints'][$date] = true;
                        continue;
                    }
                }
                $found[$date] = true;
            }
            $result->closeCursor();
            $markers[$section] = array_keys($found);
            sort($markers[$section], SORT_STRING);
        }
        $markers['complaints'] = array_values(array_diff(array_keys($markers['complaints']), $markers['attacks']));
        sort($markers['complaints'], SORT_STRING);
        return $markers;
    }

    /**
     * Bounded attack history for one month, ordered by indexed start time.
     * Offset is restricted by the controller; limit+1 allows a hasMore flag.
     * @return array{items: list<array>, hasMore: bool}
     */
    public function monthAttacks(string $uid, string $month, int $offset, int $limit = 100): array {
        $from = $month . '-01T00:00';
        $until = (new \DateTimeImmutable($month . '-01'))
            ->modify('first day of next month')->format('Y-m-d') . 'T00:00';
        $qb = $this->dbConnection->getQueryBuilder();
        $qb->select('payload')->from('hda_attacks')
            ->where($qb->expr()->eq('uid', $qb->createNamedParameter($uid)))
            ->andWhere($qb->expr()->gte('start_at', $qb->createNamedParameter($from)))
            ->andWhere($qb->expr()->lt('start_at', $qb->createNamedParameter($until)))
            ->orderBy('start_at', 'ASC')->addOrderBy('attack_id', 'ASC')
            ->setFirstResult($offset)->setMaxResults($limit + 1);
        $result = $qb->executeQuery();
        $items = [];
        while (($value = $result->fetchOne()) !== false) {
            $entry = json_decode((string)$value, true, 512, JSON_THROW_ON_ERROR);
            if (!is_array($entry)) throw new \RuntimeException('invalid_normalized_entry');
            $items[] = $entry;
        }
        $result->closeCursor();
        $hasMore = count($items) > $limit;
        if ($hasMore) array_pop($items);
        return ['items' => $items, 'hasMore' => $hasMore];
    }

    /** Global attack list, newest first. No diary days or Garmin data are fetched. */
    public function pagedAttacks(string $uid, int $offset, int $limit = 10): array {
        $countQuery = $this->dbConnection->getQueryBuilder();
        // Nextcloud's query builder quotes plain select strings as identifiers.
        // Use its function builder for SQL aggregates (Nextcloud 35 API).
        $countQuery->select($countQuery->func()->count('*', 'total'))->from('hda_attacks')
            ->where($countQuery->expr()->eq('uid', $countQuery->createNamedParameter($uid)));
        $countResult = $countQuery->executeQuery();
        $total = (int)$countResult->fetchOne();
        $countResult->closeCursor();

        $qb = $this->dbConnection->getQueryBuilder();
        $qb->select('payload')->from('hda_attacks')
            ->where($qb->expr()->eq('uid', $qb->createNamedParameter($uid)))
            ->orderBy('start_at', 'DESC')->addOrderBy('attack_id', 'DESC')
            ->setFirstResult($offset)->setMaxResults($limit);
        $result = $qb->executeQuery();
        $items = [];
        while (($value = $result->fetchOne()) !== false) {
            $entry = json_decode((string)$value, true, 512, JSON_THROW_ON_ERROR);
            if (!is_array($entry)) throw new \RuntimeException('invalid_normalized_entry');
            $items[] = $entry;
        }
        $result->closeCursor();
        return ['items' => $items, 'total' => $total];
    }

    /** Fetch only the row being edited, never the complete diary. */
    public function readEntry(string $uid, string $section, string $id): ?array {
        if (!isset(self::MAP[$section])) throw new \InvalidArgumentException('Invalid journal section');
        [$table, $key] = self::MAP[$section];
        $qb = $this->dbConnection->getQueryBuilder();
        $qb->select('payload')->from($table)
            ->where($qb->expr()->eq('uid', $qb->createNamedParameter($uid)))
            ->andWhere($qb->expr()->eq($key, $qb->createNamedParameter($id)));
        $result = $qb->executeQuery();
        $json = $result->fetchOne();
        $result->closeCursor();
        if ($json === false) return null;
        $row = json_decode((string)$json, true, 512, JSON_THROW_ON_ERROR);
        if (!is_array($row)) throw new \RuntimeException('invalid_normalized_entry');
        return $row;
    }

    private static function rows(array $data, string $section): array {
        if ($section === 'attacks') {
            $rows = [];
            foreach (($data['attacks'] ?? []) as $a) {
                if (is_array($a)) $rows[(string)($a['id'] ?? '')] = $a;
            }
            return $rows;
        }
        if ($section === 'legacy') {
            $rows = [];
            foreach (($data['legacy'] ?? []) as $v) {
                if (is_array($v)) $rows[(string)($v['month'] ?? '')] = $v;
            }
            return $rows;
        }
        return is_array($data[$section] ?? null) ? $data[$section] : [];
    }

    private function existing(string $uid, string $table, string $key, ?array $onlyIds = null): array {
        if ($onlyIds !== null && $onlyIds === []) return [];
        $qb = $this->dbConnection->getQueryBuilder();
        $qb->select($key, 'payload')->from($table)
            ->where($qb->expr()->eq('uid', $qb->createNamedParameter($uid)));
        if ($onlyIds !== null) {
            $conditions = [];
            foreach ($onlyIds as $id) {
                $conditions[] = $qb->expr()->eq($key, $qb->createNamedParameter((string)$id));
            }
            $qb->andWhere($qb->expr()->orX(...$conditions));
        }
        $result = $qb->executeQuery();
        $rows = [];
        while ($item = $result->fetchAssociative()) $rows[(string)$item[$key]] = (string)$item['payload'];
        $result->closeCursor();
        return $rows;
    }

    public function read(string $uid): array {
        $data = ['days' => [], 'attacks' => [], 'garminHistory' => [], 'legacy' => []];
        foreach (self::MAP as $section => [$table, $key]) {
            foreach ($this->existing($uid, $table, $key) as $id => $json) {
                $row = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
                if (!is_array($row)) throw new \RuntimeException('Invalid normalized journal entry');
                if ($section === 'attacks' || $section === 'legacy') $data[$section][] = $row;
                else $data[$section][$id] = $row;
            }
        }
        return $data;
    }

    private function writeRows(string $uid, array $data, ?array $changed = null): void {
        foreach (self::MAP as $section => [$table, $key]) {
            if ($changed !== null && !array_key_exists($section, $changed)) continue;
            $allowed = $changed === null ? null : array_fill_keys(array_map('strval', $changed[$section]), true);
            $before = $this->existing($uid, $table, $key, $changed === null ? null : $changed[$section]);
            $after = self::rows($data, $section);
            foreach ($after as $id => $item) {
                if (!is_array($item)) continue;
                $id = (string)$id;
                if ($allowed !== null && !isset($allowed[$id])) continue;
                if ($id === '') throw new \RuntimeException('Missing journal entry identifier');
                $json = json_encode($item, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
                if (isset($before[$id]) && $before[$id] === $json) continue;
                $qb = $this->dbConnection->getQueryBuilder();
                if (isset($before[$id])) {
                    $qb->update($table)->set('payload', $qb->createNamedParameter($json))
                        ->where($qb->expr()->eq('uid', $qb->createNamedParameter($uid)))
                        ->andWhere($qb->expr()->eq($key, $qb->createNamedParameter($id)));
                    if ($section === 'attacks') {
                        $old = json_decode($before[$id], true);
                        if (($old['start'] ?? '') !== ($item['start'] ?? '')) {
                            // Keep the indexed start time and JSON payload atomic.
                            $qb->set('start_at', $qb->createNamedParameter((string)($item['start'] ?? '')));
                        }
                    }
                } else {
                    $values = [
                        'uid' => $qb->createNamedParameter($uid),
                        $key => $qb->createNamedParameter($id),
                        'payload' => $qb->createNamedParameter($json),
                    ];
                    if ($section === 'attacks') $values['start_at'] = $qb->createNamedParameter((string)($item['start'] ?? ''));
                    $qb->insert($table)->values($values);
                }
                $qb->executeStatement();
            }
            foreach (array_diff(array_keys($before), array_map('strval', array_keys($after))) as $id) {
                if ($allowed !== null && !isset($allowed[(string)$id])) continue;
                $qb = $this->dbConnection->getQueryBuilder();
                $qb->delete($table)
                    ->where($qb->expr()->eq('uid', $qb->createNamedParameter($uid)))
                    ->andWhere($qb->expr()->eq($key, $qb->createNamedParameter((string)$id)));
                $qb->executeStatement();
            }
        }
    }

    /** Only create per-user metadata; no historical file/table reads or writes. */
    public function initialize(string $uid): void {
        if ($this->isReady($uid)) return;
        $this->dbConnection->beginTransaction();
        try {
            $qb = $this->dbConnection->getQueryBuilder();
            $qb->insert('hda_store_meta')->values([
                'uid' => $qb->createNamedParameter($uid),
                'format_version' => $qb->createNamedParameter(2),
                'revision' => $qb->createNamedParameter(0),
            ]);
            $qb->executeStatement();
            $this->dbConnection->commit();
        } catch (\Throwable $e) {
            $this->dbConnection->rollBack();
            // Concurrent first reads may initialize the same user once.
            if ($this->isReady($uid)) return;
            throw $e;
        }
    }

    public function write(string $uid, array $data, int $expectedRevision, ?array $changed = null): int {
        $this->dbConnection->beginTransaction();
        try {
            // A stale browser must never replace another session's changes.
            // Claim the revision atomically before touching any diary rows.
            $qb = $this->dbConnection->getQueryBuilder();
            $qb->update('hda_store_meta')
                ->set('revision', $qb->createNamedParameter($expectedRevision + 1))
                ->where($qb->expr()->eq('uid', $qb->createNamedParameter($uid)))
                ->andWhere($qb->expr()->eq('revision', $qb->createNamedParameter($expectedRevision)));
            if ($qb->executeStatement() !== 1) {
                throw new \RuntimeException('journal_revision_conflict');
            }
            // Check new interactive attacks while holding the user's revision lock.
            // Backup imports keep their original timestamps and are not interactive creates.
            if (!empty($changed['attacks'])) {
                $incoming = self::rows($data, 'attacks');
                foreach ($changed['attacks'] as $id) {
                    if (!isset($incoming[(string)$id]) || $this->readEntry($uid, 'attacks', (string)$id) !== null) continue;
                    $existing = array_map(static fn(string $json): array => json_decode($json, true, 512, JSON_THROW_ON_ERROR),
                        array_values($this->existing($uid, 'hda_attacks', 'attack_id')));
                    if (!AttackInputValidator::newAttackSpacing([$incoming[(string)$id]], $existing)) {
                        throw new \RuntimeException('attack_too_close');
                    }
                }
            }
            $this->writeRows($uid, $data, $changed);
            $this->dbConnection->commit();
            return $expectedRevision + 1;
        } catch (\Throwable $e) {
            $this->dbConnection->rollBack();
            throw $e;
        }
    }

    public function mergeGarmin(string $uid, array $items, string $timestamp): int {
        if ($items === []) return 0;
        // A concurrent cron run may have read the same pre-import row. Retry only
        // optimistic compare-and-swap conflicts or a competing first insert.
        // Re-reading in a fresh transaction preserves the other import's fields.
        for ($attempt = 0; $attempt < 3; $attempt++) {
            $this->dbConnection->beginTransaction();
            try {
                // A daily background import only needs the requested dates, not
                // the user's entire historical Garmin dataset.
                $before = $this->existing($uid, 'hda_garmin', 'entry_date', array_keys($items));
                $changed = 0;
                foreach ($items as $date => $values) {
                    $prior = isset($before[$date]) ? json_decode($before[$date], true, 512, JSON_THROW_ON_ERROR) : [];
                    if (!is_array($prior)) throw new \RuntimeException('invalid_garmin_payload');
                    // An older in-flight Garmin request must not undo a correction
                    // already persisted by a newer request for the same day.
                    // Missing or invalid legacy timestamps do not block imports.
                    $priorImportedAt = $prior['importedAt'] ?? null;
                    $priorTime = is_string($priorImportedAt) ? strtotime($priorImportedAt) : false;
                    $incomingTime = strtotime($timestamp);
                    if ($priorTime !== false && $incomingTime !== false && $priorTime > $incomingTime) continue;
                    $next = $prior;
                    foreach (array_merge(['sleep', 'stress', 'restingHr'], GarminResponseParser::SLEEP_FIELDS, GarminResponseParser::SLEEP_TIMING_FIELDS, GarminResponseParser::STRESS_FIELDS, GarminResponseParser::ACTIVITY_FIELDS) as $field) {
                        if (array_key_exists($field, $values)) $next[$field] = $values[$field];
                    }
                    if ($prior == $next) continue;
                    $next['source'] = 'garmin-personal-api';
                    $next['importedAt'] = $timestamp;
                    $json = json_encode($next, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
                    $qb = $this->dbConnection->getQueryBuilder();
                    if (isset($before[$date])) {
                        $qb->update('hda_garmin')->set('payload', $qb->createNamedParameter($json))
                            ->where($qb->expr()->eq('uid', $qb->createNamedParameter($uid)))
                            ->andWhere($qb->expr()->eq('entry_date', $qb->createNamedParameter($date)))
                            ->andWhere($qb->expr()->eq('payload', $qb->createNamedParameter($before[$date])));
                        if ($qb->executeStatement() !== 1) throw new \RuntimeException('garmin_concurrent_update');
                    } else {
                        $qb->insert('hda_garmin')->values([
                            'uid' => $qb->createNamedParameter($uid),
                            'entry_date' => $qb->createNamedParameter($date),
                            'payload' => $qb->createNamedParameter($json),
                        ]);
                        $qb->executeStatement();
                    }
                    $changed++;
                }
                $this->dbConnection->commit();
                return $changed;
            } catch (\Throwable $e) {
                $this->dbConnection->rollBack();
                $duplicate = ($e instanceof \OCP\DB\Exception
                        && $e->getReason() === \OCP\DB\Exception::REASON_UNIQUE_CONSTRAINT_VIOLATION)
                    || $e instanceof \Doctrine\DBAL\Exception\UniqueConstraintViolationException
                    || ($e instanceof \PDOException && in_array((string)$e->getCode(), ['23000', '23505'], true));
                if ($attempt === 2 || (!$duplicate && $e->getMessage() !== 'garmin_concurrent_update')) throw $e;
            }
        }
        throw new \RuntimeException('garmin_concurrent_update');
    }
}
