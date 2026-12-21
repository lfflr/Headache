<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Controller;

use OCA\Headache\Service\DayEditPolicy;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IDBConnection;
use OCP\IRequest;
use OCP\IUserSession;

final class EmotionController extends Controller {
    public function __construct(
        string $appName,
        IRequest $request,
        private IUserSession $userSession,
        private IDBConnection $dbConnection,
    ) {
        parent::__construct($appName, $request);
    }

    /** Reject writes from a tab rendered for a different account. */
    private function rejectStalePageOwner(): ?JSONResponse {
        $supplied = $this->request->getHeader('X-KST-Page-Owner');
        $expected = hash('sha256', $this->currentUid());
        if (!is_string($supplied) || !hash_equals($expected, $supplied)) {
            $response = new JSONResponse(['error' => 'account_changed',
                'message' => 'Die Anmeldung hat sich geändert. Bitte diese Seite neu laden.'], 403);
            $response->addHeader('Cache-Control', 'no-store');
            return $response;
        }
        return null;
    }

    private function currentUid(): string {
        $user = $this->userSession->getUser();
        if ($user === null) {
            throw new \RuntimeException('Nicht angemeldet');
        }
        return $user->getUID();
    }

    private function bodyInput(): array {
        $raw = file_get_contents('php://input');
        if ($raw === false || strlen($raw) > 131072) return [];
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? $decoded : [];
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function emotionEntries(): JSONResponse {
        $start = microtime(true);
        $since = $this->emotionSince();
        if ($since === false) return new JSONResponse(['error' => 'Ungültiger Zeitraum'], 400);
        $offset = filter_var($this->request->getParam('offset', '0'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => 100000]]);
        if ($offset === false) return new JSONResponse(['error' => 'Ungültiger Offset'], 400);
        $uid = $this->currentUid();
        $cutoff = $this->editCutoff();
        $qb = $this->dbConnection->getQueryBuilder();
        $qb->select('entry_id', 'occurred_at', 'payload')->from('hda_emotions')
            ->where($qb->expr()->eq('uid', $qb->createNamedParameter($uid)))
            ->orderBy('occurred_at', 'DESC')->addOrderBy('entry_id', 'DESC')
            ->setFirstResult($offset)->setMaxResults(31);
        if ($since !== null) $qb->andWhere($qb->expr()->gte('occurred_at', $qb->createNamedParameter($since)));
        try {
            $result = $qb->executeQuery();
            $entries = [];
            while ($row = $result->fetchAssociative()) {
                $payload = json_decode((string)$row['payload'], true);
                if (!is_array($payload)) continue;
                $entries[] = array_merge($payload, ['id' => $row['entry_id'], 'ts' => $row['occurred_at'],
                    'editVersion' => $row['occurred_at'] >= $cutoff ? $this->editVersion($row) : null]);
            }
            $result->closeCursor();
            $hasMore = count($entries) > 30;
            $entries = array_slice($entries, 0, 30);
            $response = new JSONResponse(['entries' => $entries, 'hasMore' => $hasMore,
                'nextOffset' => $offset + count($entries), 'queryMs' => round((microtime(true)-$start)*1000, 1)]);
            $response->addHeader('Cache-Control', 'no-store');
            return $response;
        } catch (\Throwable $e) {
            return new JSONResponse(['error' => 'Emotionstabelle fehlt; bitte die App-Migration ausführen.'], 503);
        }
    }

    /** Only indexed per-user/period rows are scanned; no full diary payload is returned. */
    private function emotionSince(): string|false|null {
        $period = (string)$this->request->getParam('period', '90');
        if ($period === 'all') return null;
        if (!in_array($period, ['14','30','90','180','365'], true)) return false;
        $date = new \DateTimeImmutable('now', new \DateTimeZone('Europe/Berlin'));
        return $date->modify('-'.((int)$period-1).' days')->setTime(0,0)
            ->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z');
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    #[UserRateLimit(limit: 60, period: 60)]
    public function emotionStats(): JSONResponse {
        $start = microtime(true);
        $since = $this->emotionSince();
        if ($since === false) return new JSONResponse(['error' => 'Ungültiger Zeitraum'], 400);
        $qb = $this->dbConnection->getQueryBuilder();
        $qb->select('payload')->from('hda_emotions')
            ->where($qb->expr()->eq('uid', $qb->createNamedParameter($this->currentUid())));
        if ($since !== null) $qb->andWhere($qb->expr()->gte('occurred_at', $qb->createNamedParameter($since)));
        try {
            $result = $qb->executeQuery();
            $total = 0; $withEmotions = 0; $mentions = 0; $totals = [];
            while ($row = $result->fetchAssociative()) {
                $entry = json_decode((string)$row['payload'], true);
                if (!is_array($entry)) continue;
                ++$total;
                $emotions = is_array($entry['emotions'] ?? null) ? $entry['emotions'] : [];
                if ($emotions) ++$withEmotions;
                foreach ($emotions as $emotion) {
                    $name = (string)($emotion['name'] ?? '');
                    if ($name === '') continue;
                    if (!isset($totals[$name])) $totals[$name] = ['name' => $name, 'count' => 0, 'sum' => 0];
                    $totals[$name]['count']++;
                    $totals[$name]['sum'] += (int)($emotion['pct'] ?? 0);
                    ++$mentions;
                }
            }
            $result->closeCursor();
            $response = new JSONResponse(['total' => $total, 'withEmotions' => $withEmotions,
                'mentions' => $mentions, 'feelings' => array_values($totals),
                'queryMs' => round((microtime(true)-$start)*1000, 1)]);
            $response->addHeader('Cache-Control', 'no-store');
            return $response;
        } catch (\Throwable $e) {
            return new JSONResponse(['error' => 'Emotionsstatistik nicht verfügbar'], 503);
        }
    }

    #[NoAdminRequired]
    #[UserRateLimit(limit: 10, period: 60)]
    public function emotionCreate(): JSONResponse {
        return $this->saveEmotion(false);
    }

    #[NoAdminRequired]
    #[UserRateLimit(limit: 10, period: 60)]
    public function emotionEdit(): JSONResponse {
        return $this->saveEmotion(true);
    }

    private function saveEmotion(bool $requireEdit): JSONResponse {
        if (($denied = $this->rejectStalePageOwner()) !== null) return $denied;
        $input = $this->bodyInput();
        $clean = [];
        foreach (['davor', 'situation', 'gedanken', 'verhalten'] as $field) {
            if (!is_string($input[$field] ?? '')) return new JSONResponse(['error' => 'Ungültiger Text'], 400);
            $clean[$field] = mb_substr(trim($input[$field] ?? ''), 0, 500);
        }
        $emotions = $input['emotions'] ?? [];
        if (!is_array($emotions) || count($emotions) > 40) return new JSONResponse(['error' => 'Zu viele Emotionen'], 400);
        $clean['emotions'] = [];
        foreach ($emotions as $emotion) {
            if (!is_array($emotion) || !is_string($emotion['name'] ?? null) || !is_numeric($emotion['pct'] ?? null)) {
                return new JSONResponse(['error' => 'Ungültige Emotion'], 400);
            }
            $name = mb_substr(trim($emotion['name']), 0, 80);
            $pct = (float)$emotion['pct'];
            if ($name === '' || $pct < 0 || $pct > 100 || !is_finite($pct)) return new JSONResponse(['error' => 'Ungültige Intensität'], 400);
            $clean['emotions'][] = ['name' => $name, 'pct' => (int)round($pct)];
        }
        if (!$clean['emotions'] && !array_filter(array_intersect_key($clean, array_flip(['davor', 'situation', 'gedanken', 'verhalten'])))) {
            return new JSONResponse(['error' => 'Bitte mindestens eine Angabe eintragen'], 400);
        }
        if ($requireEdit || array_key_exists('edit', $input)) {
            return $this->updateEmotion($input['edit'] ?? null, $clean);
        }
        // The browser reuses a per-entry ID for manual retries of uncertain POSTs.
        // The existing (uid, entry_id) unique key prevents duplicate inserts.
        $providedId = $input['entryId'] ?? null;
        if ($providedId !== null && (!is_string($providedId) || !preg_match('/^[a-f0-9]{32}$/D', $providedId))) {
            return new JSONResponse(['error' => 'Ungültige Eintrags-ID'], 400);
        }
        $selectedTime = null;
        if (array_key_exists('localTime', $input)) {
            $selectedTime = $this->parseEmotionLocalTime($input['localTime']);
            if ($selectedTime === null) {
                return new JSONResponse(['error' => 'Bitte ein gültiges Datum und eine gültige Uhrzeit wählen.'], 400);
            }
        }
        $id = $providedId ?? bin2hex(random_bytes(16));
        $time = $selectedTime ?? gmdate('Y-m-d\\TH:i:s\\Z');
        try {
            $uid = $this->currentUid();
            $payload = json_encode($clean, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
            $existing = $this->existingEmotionForCreate($uid, $id);
            if ($existing !== null) return $this->replayedEmotionCreate($existing, $clean, $id, $selectedTime);
            if ($selectedTime !== null && $selectedTime < $this->editCutoff()) {
                return new JSONResponse(['error' => 'Das gewählte Datum ist gesperrt.'], 409);
            }
            $qb = $this->dbConnection->getQueryBuilder();
            $qb->insert('hda_emotions')->values([
                'uid' => $qb->createNamedParameter($uid),
                'entry_id' => $qb->createNamedParameter($id),
                'occurred_at' => $qb->createNamedParameter($time),
                'payload' => $qb->createNamedParameter($payload),
            ])->executeStatement();
            return new JSONResponse(['entry' => array_merge($clean, ['id' => $id, 'ts' => $time])]);
        } catch (\Throwable $e) {
            // Concurrent identical POSTs can race at the composite unique key.
            // Read the winner and replay it, or report a conflict for changed data.
            if (isset($uid) && isset($id)) {
                try {
                    $existing = $this->existingEmotionForCreate($uid, $id);
                    if ($existing !== null) return $this->replayedEmotionCreate($existing, $clean, $id, $selectedTime);
                } catch (\Throwable $ignored) {}
            }
            return new JSONResponse(['error' => 'Emotionseintrag konnte nicht gespeichert werden.'], 503);
        }
    }

    private function editCutoff(): string {
        $berlin = new \DateTimeZone('Europe/Berlin');
        return (new \DateTimeImmutable(DayEditPolicy::cutoff(), $berlin))
            ->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z');
    }

    private function editVersion(array $row): string {
        return hash('sha256', $row['occurred_at'] . "\n" . $row['payload']);
    }

    /** Convert a Berlin wall-clock time to the stored UTC timestamp. */
    private function parseEmotionLocalTime(mixed $local): ?string {
        if (!is_string($local) || !preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/D', $local)) {
            return null;
        }
        $berlin = new \DateTimeZone('Europe/Berlin');
        $localTime = \DateTimeImmutable::createFromFormat('!Y-m-d\TH:i', $local, $berlin);
        if ($localTime === false || $localTime->format('Y-m-d\TH:i') !== $local
            || $localTime->getTimestamp() > time() + 300) {
            return null;
        }
        return $localTime->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z');
    }

    private function updateEmotion(mixed $edit, array $clean): JSONResponse {
        if (!is_array($edit)) return new JSONResponse(['error' => 'Ungültige Eintragsdaten.'], 400);
        $id = $edit['id'] ?? null;
        $version = $edit['version'] ?? null;
        $local = $edit['localTime'] ?? null;
        if (!is_string($id) || !preg_match('/^[a-f0-9]{32}$/D', $id)
            || !is_string($version) || !preg_match('/^[a-f0-9]{64}$/D', $version)) {
            return new JSONResponse(['error' => 'Ungültige Eintragsdaten.'], 400);
        }

        $time = $this->parseEmotionLocalTime($local);
        if ($time === null) {
            return new JSONResponse(['error' => 'Bitte ein gültiges Datum und eine gültige Uhrzeit wählen.'], 400);
        }
        $berlin = new \DateTimeZone('Europe/Berlin');
        $cutoff = $this->editCutoff();
        if ($time < $cutoff) return new JSONResponse(['error' => 'Das gewählte Datum ist gesperrt.'], 409);

        try {
            $uid = $this->currentUid();
            $existing = $this->existingEmotionForCreate($uid, $id);
            if ($existing === null) return new JSONResponse(['error' => 'Eintrag nicht gefunden.'], 404);
            if ($existing['occurred_at'] < $cutoff) return new JSONResponse(['error' => 'Eintrag gesperrt.'], 409);
            // Preserve the exact instant, including seconds and DST offset, when the field is unchanged.
            if ((new \DateTimeImmutable($existing['occurred_at']))->setTimezone($berlin)->format('Y-m-d\TH:i') === $local) {
                $time = $existing['occurred_at'];
            }
            $payload = json_encode($clean, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
            if ($existing['occurred_at'] === $time && json_decode($existing['payload'], true) === $clean) {
                return new JSONResponse(['updated' => true]);
            }
            if (!hash_equals($this->editVersion($existing), $version)) {
                return new JSONResponse(['error' => 'Der Eintrag wurde inzwischen geändert. Bitte neu laden.'], 409);
            }
            $qb = $this->dbConnection->getQueryBuilder();
            $affected = $qb->update('hda_emotions')
                ->set('occurred_at', $qb->createNamedParameter($time))
                ->set('payload', $qb->createNamedParameter($payload))
                ->where($qb->expr()->eq('uid', $qb->createNamedParameter($uid)))
                ->andWhere($qb->expr()->eq('entry_id', $qb->createNamedParameter($id)))
                ->andWhere($qb->expr()->eq('occurred_at', $qb->createNamedParameter($existing['occurred_at'])))
                ->andWhere($qb->expr()->gte('occurred_at', $qb->createNamedParameter($cutoff)))
                ->andWhere($qb->expr()->eq('payload', $qb->createNamedParameter($existing['payload'])))
                ->executeStatement();
            return $affected === 1
                ? new JSONResponse(['updated' => true])
                : new JSONResponse(['error' => 'Der Eintrag wurde inzwischen geändert. Bitte neu laden.'], 409);
        } catch (\Throwable $e) {
            return new JSONResponse(['error' => 'Emotionseintrag konnte nicht aktualisiert werden.'], 503);
        }
    }

    /** Read a single row inside the authenticated user's namespace. */
    private function existingEmotionForCreate(string $uid, string $id): ?array {
        $qb = $this->dbConnection->getQueryBuilder();
        $qb->select('occurred_at', 'payload')->from('hda_emotions')
            ->where($qb->expr()->eq('uid', $qb->createNamedParameter($uid)))
            ->andWhere($qb->expr()->eq('entry_id', $qb->createNamedParameter($id)));
        $result = $qb->executeQuery();
        $row = $result->fetchAssociative();
        $result->closeCursor();
        return $row === false ? null : $row;
    }

    private function replayedEmotionCreate(array $existing, array $clean, string $id, ?string $selectedTime = null): JSONResponse {
        if (json_decode((string)$existing['payload'], true) !== $clean
            || ($selectedTime !== null && $existing['occurred_at'] !== $selectedTime)) {
            return new JSONResponse(['error' => 'Eintrags-ID bereits mit anderem Inhalt verwendet'], 409);
        }
        return new JSONResponse(['entry' => array_merge($clean, [
            'id' => $id, 'ts' => $existing['occurred_at'],
        ])]);
    }

    /** Restore validated historic emotion entries without replacing existing rows. */
    #[NoAdminRequired]
    #[UserRateLimit(limit: 5, period: 300)]
    public function emotionRestore(): JSONResponse {
        $raw=file_get_contents('php://input');
        if (!is_string($raw) || strlen($raw)>8388608) {
            return new JSONResponse(['error'=>'Emotionssicherung zu groß (maximal 8 MB)'],400);
        }
        $request=json_decode($raw,true);
        if (!is_array($request) || !is_string($request['owner'] ?? null)
            || !hash_equals(hash('sha256',$this->currentUid()),$request['owner'])) {
            return new JSONResponse(['error'=>'Sitzung geändert; bitte neu anmelden'],403);
        }
        try {
            $validator=new \OCA\Headache\Service\EmotionBackupService();
            $rows=$validator->validate($request['backup'] ?? null);
        } catch (\InvalidArgumentException $e) {
            return new JSONResponse(['error'=>$e->getMessage()],400);
        }
        $started=false;
        try {
            $uid=$this->currentUid();
            $this->dbConnection->beginTransaction();$started=true;
            $imported=0;$skipped=0;
            foreach ($rows as $row) {
                $qb=$this->dbConnection->getQueryBuilder();
                $qb->select('uid','occurred_at','payload')->from('hda_emotions')
                    ->where($qb->expr()->eq('uid',$qb->createNamedParameter($uid)))
                    ->andWhere($qb->expr()->eq('entry_id',$qb->createNamedParameter($row['id'])));
                $result=$qb->executeQuery();
                $existing=$result->fetchAssociative();
                $result->closeCursor();
                $payload=json_encode($row['payload'],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);
                if ($existing!==false) {
                    $same=$existing['uid']===$uid
                        && $existing['occurred_at']===$row['ts']
                        && json_decode((string)$existing['payload'],true) === $row['payload'];
                    if (!$same) {
                        $this->dbConnection->rollBack();$started=false;
                        return new JSONResponse(['error'=>'ID-Konflikt: kein bestehender Emotionseintrag wird überschrieben. Nichts importiert.'],409);
                    }
                    ++$skipped;continue;
                }
                $qb=$this->dbConnection->getQueryBuilder();
                $qb->insert('hda_emotions')->values([
                    'uid'=>$qb->createNamedParameter($uid),
                    'entry_id'=>$qb->createNamedParameter($row['id']),
                    'occurred_at'=>$qb->createNamedParameter($row['ts']),
                    'payload'=>$qb->createNamedParameter($payload),
                ])->executeStatement();
                ++$imported;
            }
            $this->dbConnection->commit();$started=false;
            $response=new JSONResponse(['imported'=>$imported,'skipped'=>$skipped]);
            $response->addHeader('Cache-Control','no-store');
            return $response;
        } catch (\Throwable $e) {
            if ($started) $this->dbConnection->rollBack();
            if ($e instanceof \OCP\DB\Exception
                && $e->getReason()===\OCP\DB\Exception::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
                return new JSONResponse(['error'=>'ID-Konflikt; nichts importiert.'],409);
            }
            return new JSONResponse(['error'=>'Emotionen konnten nicht wiederhergestellt werden; nichts importiert.'],503);
        }
    }

    #[NoAdminRequired]
    #[UserRateLimit(limit: 30, period: 60)]
    public function emotionDelete(): JSONResponse {
        if (($denied = $this->rejectStalePageOwner()) !== null) return $denied;
        $input = $this->bodyInput();
        $id = $input['id'] ?? null;
        if (!is_string($id) || !preg_match('/^[a-f0-9]{32}$/', $id)) return new JSONResponse(['error' => 'Ungültige ID'], 400);
        try {
            $uid = $this->currentUid();
            $cutoff = $this->editCutoff();
            $qb = $this->dbConnection->getQueryBuilder();
            $affected = $qb->delete('hda_emotions')
                ->where($qb->expr()->eq('uid', $qb->createNamedParameter($uid)))
                ->andWhere($qb->expr()->eq('entry_id', $qb->createNamedParameter($id)))
                ->andWhere($qb->expr()->gte('occurred_at', $qb->createNamedParameter($cutoff)))
                ->executeStatement();
            if ($affected === 0 && $this->existingEmotionForCreate($uid, $id) !== null) {
                return new JSONResponse(['error' => 'Eintrag gesperrt.'], 409);
            }
            return new JSONResponse(['deleted' => $affected > 0]);
        } catch (\Throwable $e) {
            return new JSONResponse(['error' => 'Emotionseintrag konnte nicht gelöscht werden.'], 503);
        }
    }
}
