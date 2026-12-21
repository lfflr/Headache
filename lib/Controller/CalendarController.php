<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Controller;

use OCA\Headache\Service\CalendarBackendAdapter;
use OCA\Headache\Service\CalendarIcsService;
use OCA\Headache\Service\CalendarSyncPlanner;
use OCA\Headache\Service\JournalReader;
use OCA\Headache\Service\UserAppDataService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\DataDisplayResponse;
use OCP\AppFramework\Http\JSONResponse;
use OCP\Files\NotFoundException;
use OCP\IDBConnection;
use OCP\IRequest;
use OCP\IUserSession;
use Psr\Log\LoggerInterface;

final class CalendarController extends Controller {
    public function __construct(
        string $appName,
        IRequest $request,
        private UserAppDataService $userAppData,
        private IUserSession $userSession,
        private IDBConnection $dbConnection,
        private CalendarIcsService $calendarIcs,
        private CalendarBackendAdapter $calendarBackend,
        private JournalReader $journalReader,
        private LoggerInterface $logger,
    ) {
        parent::__construct($appName, $request);
    }

    private function currentUid(): string {
        $user = $this->userSession->getUser();
        if ($user === null) {
            throw new \RuntimeException('Nicht angemeldet');
        }
        return $user->getUID();
    }

    private function userFolder() {
        return $this->userAppData->folder($this->currentUid());
    }

    private function readData(): array {
        return $this->journalReader->read($this->currentUid());
    }

    private function buildCalendarIcs(array $data): string {
        return $this->calendarIcs->build($data, $this->currentUid());
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    #[UserRateLimit(limit: 30, period: 60)]
    public function calendar(): DataDisplayResponse {
        $response = new DataDisplayResponse($this->buildCalendarIcs($this->readData()));
        $response->addHeader('Content-Type', 'text/calendar; charset=utf-8');
        $response->addHeader('Content-Disposition', 'attachment; filename="headache.ics"');
        $response->addHeader('Cache-Control', 'no-store');
        return $response;
    }


    /** This synchronization deliberately only targets calendars owned by the user. */
    private function ownedCalendars(): array {
        $principal = 'principals/users/' . $this->currentUid();
        $qb = $this->dbConnection->getQueryBuilder();
        $qb->select('id', 'uri', 'displayname')->from('calendars')
            ->where($qb->expr()->eq('principaluri', $qb->createNamedParameter($principal)))
            ->andWhere($qb->expr()->isNull('deleted_at'));
        $rows = $qb->executeQuery()->fetchAllAssociative();
        $out = [];
        foreach ($rows as $row) {
            $uri = (string)$row['uri'];
            if (!preg_match('/^[a-zA-Z0-9_.-]{1,180}$/', $uri)) continue;
            $out[] = ['uri' => $uri, 'name' => (string)($row['displayname'] ?: $uri)];
        }
        return $out;
    }

    private function syncSettings(): array {
        try {
            $json = $this->userFolder()->getFile('calendar-sync.json')->getContent();
            $data = json_decode($json, true);
            if (is_array($data)) return array_merge(['enabled' => false, 'calendar' => '', 'managed' => []], $data);
        } catch (NotFoundException $e) {
            // No calendar selected yet.
        }
        return ['enabled' => false, 'calendar' => '', 'managed' => []];
    }

    private function writeSyncSettings(array $settings): void {
        $json = json_encode($settings, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
        try {
            $this->userFolder()->getFile('calendar-sync.json')->putContent($json);
        } catch (NotFoundException $e) {
            $this->userFolder()->newFile('calendar-sync.json', $json);
        }
    }


    private function bodyInput(): array {
        $raw = file_get_contents('php://input');
        // Emotion diary text fields may contain up to four 500-character UTF-8 texts.
        if ($raw === false || strlen($raw) > 131072) return [];
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? $decoded : [];
    }

    private function selectedCalendarId(string $uri): ?int {
        if ($uri === '') return null;
        $principal = 'principals/users/' . $this->currentUid();
        $qb = $this->dbConnection->getQueryBuilder();
        $qb->select('id')->from('calendars')
            ->where($qb->expr()->eq('uri', $qb->createNamedParameter($uri)))
            ->andWhere($qb->expr()->eq('principaluri', $qb->createNamedParameter($principal)))
            ->andWhere($qb->expr()->isNull('deleted_at'));
        $r = $qb->executeQuery();
        $id = $r->fetchOne();
        $r->closeCursor();
        return $id === false ? null : (int)$id;
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function calendarSyncStatus(): JSONResponse {
        try {
            $settings = $this->syncSettings();
            $response = new JSONResponse([
                'enabled' => (bool)$settings['enabled'],
                'calendar' => (string)$settings['calendar'],
                'calendars' => $this->ownedCalendars(),
                'managedCount' => count($settings['managed'] ?? []),
            ]);
            $response->addHeader('Cache-Control', 'no-store');
            return $response;
        } catch (\Throwable $e) {
            return new JSONResponse(['error' => 'Kalender können nicht abgerufen werden'], 500);
        }
    }

    #[NoAdminRequired]
    public function calendarSyncConfig(): JSONResponse {
        $input = $this->bodyInput();
        $enabled = ($input['enabled'] ?? false) === true;
        $uri = (string)($input['calendar'] ?? '');
        if ($enabled && $this->selectedCalendarId($uri) === null) {
            return new JSONResponse(['error' => 'Bitte einen eigenen Kalender auswählen'], 400);
        }
        $settings = $this->syncSettings();
        if ($enabled && (bool)$settings['enabled'] && $settings['calendar'] !== '' && $uri !== $settings['calendar']) {
            // Stopping sync with the old calendar must not accidentally delete events there.
            return new JSONResponse(['error' => 'Kalenderwechsel nicht direkt möglich: Synchronisierung zuerst deaktivieren; bisherige Termine bleiben im alten Kalender.'], 409);
        }
        if ($enabled && $uri !== $settings['calendar']) {
            // The old calendar retains its previous managed events; never delete them on switch.
            $settings['managed'] = [];
        }
        $settings['enabled'] = $enabled;
        if ($enabled) $settings['calendar'] = $uri;
        $this->writeSyncSettings($settings);
        return new JSONResponse(['ok' => true, 'enabled' => $enabled, 'calendar' => $settings['calendar']]);
    }

    private static function calendarSyncEvents(string $ics): array {
        // Unfold the RFC 5545 continuation lines so that UID and content compare safely.
        $unfolded = preg_replace("/\\r\\n[ \\t]/", '', $ics);
        if (!is_string($unfolded)) return [];
        preg_match_all('/BEGIN:VEVENT\\r\\n.*?END:VEVENT\\r\\n/s', $unfolded, $matches);
        $result = [];
        foreach ($matches[0] as $event) {
            if (!preg_match('/^UID:([^\\r\\n]+)/m', $event, $m)) continue;
            $uid = trim($m[1]);
            $filename = 'headache-sync-' . substr(hash('sha256', $uid), 0, 48) . '.ics';
            $whole = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Headache//Nextcloud//DE\r\nCALSCALE:GREGORIAN\r\n" . $event . "END:VCALENDAR\r\n";
            $result[$filename] = ['uid' => $uid, 'ics' => $whole];
        }
        ksort($result);
        return $result;
    }

    private static function eventFingerprint(string $ics): string {
        // DTSTAMP is regenerated at export time and must not cause an update every time.
        $unfolded = preg_replace("/\\r\\n[ \\t]/", '', $ics);
        $stable = preg_replace('/^DTSTAMP:[^\\r\\n]+\\r?\\n/m', '', (string)$unfolded);
        return hash('sha256', (string)$stable);
    }

    /** Only an exact, unique UID may authorize updating or deleting an app event. */
    private static function hasExactEventUid(string $ics, string $expectedUid): bool {
        $unfolded = preg_replace("/\r\n[ \t]/", '', $ics);
        if (!is_string($unfolded)) return false;
        preg_match_all('/^UID:([^\r\n]+)/m', $unfolded, $matches);
        return count($matches[1]) === 1 && hash_equals($expectedUid, trim($matches[1][0]));
    }

    #[NoAdminRequired]
    #[UserRateLimit(limit: 30, period: 60)]
    public function calendarSyncRun(): JSONResponse {
        $settings = $this->syncSettings();
        if (!$settings['enabled']) return new JSONResponse(['error' => 'Synchronisierung ist deaktiviert'], 409);
        $calendarId = $this->selectedCalendarId((string)$settings['calendar']);
        if ($calendarId === null) return new JSONResponse(['error' => 'Der ausgewählte Kalender ist nicht mehr vorhanden'], 409);
        $input = $this->bodyInput();
        $offset = filter_var($input['offset'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0]]);
        if ($offset === false) return new JSONResponse(['error' => 'Ungültiger Offset'], 400);
        $limit = 20;
        $journal = $this->readData();
        $items = self::calendarSyncEvents($this->buildCalendarIcs($journal));
        $names = array_keys($items);
        $total = count($names);
        $generation = hash('sha256', json_encode(array_map(
            static fn($item) => self::eventFingerprint($item['ics']), $items), JSON_THROW_ON_ERROR));
        $expectedGeneration = $input['generation'] ?? null;
        if ($offset > 0 && (!is_string($expectedGeneration) || !hash_equals($generation, $expectedGeneration))) {
            return new JSONResponse(['error' => 'Tagebuch während der Synchronisierung geändert. Bitte erneut synchronisieren.'], 409);
        }
        if ($total === 0 && !empty($journal['attacks'])) {
            return new JSONResponse(['error' => 'Attackendaten konnten nicht exportiert werden; bestehende Kalendertermine bleiben erhalten.'], 409);
        }
        try {
            $backend = $this->calendarBackend;
            $created = 0; $updated = 0; $unchanged = 0; $deleted = 0;
            foreach (array_slice($names, $offset, $limit) as $name) {
                $item = $items[$name];
                $existing = $backend->getCalendarObject($calendarId, $name);
                if ($existing === null) {
                    $backend->createCalendarObject($calendarId, $name, $item['ics']);
                    $created++;
                } else {
                    $oldData = $existing['calendardata'] ?? '';
                    if (is_resource($oldData)) $oldData = stream_get_contents($oldData);
                    $oldData = (string)$oldData;
                    if (self::eventFingerprint($oldData) === self::eventFingerprint($item['ics'])) {
                        $unchanged++;
                    } else {
                        // Never overwrite a manually replaced event at the same filename.
                        if (!self::hasExactEventUid($oldData, $item['uid'])) {
                            throw new \DomainException('calendar_uid_conflict');
                        }
                        $backend->updateCalendarObject($calendarId, $name, $item['ics']);
                        $updated++;
                    }
                }
            }
            $nextOffset = min($total, $offset + $limit);
            if ($nextOffset >= $total) {
                $previous = is_array($settings['managed'] ?? null) ? $settings['managed'] : [];
                // Deletion only concerns events created/managed by this app; never the user's other events.
                // A genuinely empty attack list must also remove the last managed event.
                // An unreadable/non-exportable nonempty list is guarded above.
                foreach (CalendarSyncPlanner::obsolete($previous, $items) as $filename => $uid) {
                    $old = $backend->getCalendarObject($calendarId, $filename);
                    if ($old === null) continue;
                    $content = $old['calendardata'] ?? '';
                    if (is_resource($content)) $content = stream_get_contents($content);
                    $content = preg_replace("/\\r\\n[ \\t]/", '', (string)$content);
                    if (!self::hasExactEventUid((string)$content, $uid)) {
                        $this->logger->warning('Skipped non-owned calendar object during cleanup');
                        continue;
                    }
                    $backend->deleteCalendarObject($calendarId, $filename);
                    $deleted++;
                }
                // Do not silently re-enable sync if a user disabled it during a batch.
                $freshSettings = $this->syncSettings();
                if (!$freshSettings['enabled'] || $freshSettings['calendar'] !== $settings['calendar']) {
                    throw new \RuntimeException('Kalender wurde während der Synchronisierung geändert');
                }
                $freshSettings['managed'] = array_map(static fn($x) => $x['uid'], $items);
                $this->writeSyncSettings($freshSettings);
            }
            return new JSONResponse(['ok'=>true,'offset'=>$nextOffset,'total'=>$total,'generation'=>$generation,
                'done'=>$nextOffset >= $total, 'created'=>$created,'updated'=>$updated,
                'unchanged'=>$unchanged,'deleted'=>$deleted]);
        } catch (\DomainException $e) {
            return new JSONResponse(['error' => 'Kalendertermin wurde außerhalb der App verändert. Bitte den Konflikt im Kalender prüfen.'], 409);
        } catch (\Throwable $e) {
            // Keep partial progress safe and resumable by re-checking the event URI on retry.
            // Do not expose backend exception details or other calendar metadata.
            $this->logger->error('Calendar synchronization failed', ['errorType' => get_class($e)]);
            return new JSONResponse(['error'=>'CalDAV-Synchronisierung fehlgeschlagen. Bitte Nextcloud-Protokoll prüfen.'], 500);
        }
    }
}
