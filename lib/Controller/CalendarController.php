<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Controller;

use OCP\Calendar\ICalendarIsShared;
use OCP\Calendar\ICalendarIsWritable;
use OCP\Calendar\IManager;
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
use OCP\IRequest;
use OCP\IUserSession;

final class CalendarController extends Controller {
    public function __construct(
        string $appName,
        IRequest $request,
        private UserAppDataService $userAppData,
        private IUserSession $userSession,
        private IManager $calendars,
        private CalendarIcsService $calendarIcs,
        private JournalReader $journalReader,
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
        $out = [];
        foreach ($this->calendars->getCalendarsForPrincipal($principal) as $calendar) {
            if (!$calendar instanceof ICalendarIsWritable || !$calendar->isWritable()
                || !$calendar instanceof ICalendarIsShared || $calendar->isShared() || $calendar->isDeleted()) {
                continue;
            }
            $uri = $calendar->getUri();
            if (!preg_match('/^[a-zA-Z0-9_.-]{1,180}$/D', $uri) || $uri === '.' || $uri === '..') continue;
            $out[] = ['uri' => $uri, 'name' => $calendar->getDisplayName() ?: $uri];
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

    private function available(string $uri): bool {
        return in_array($uri, array_column($this->ownedCalendars(), 'uri'), true);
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
        if ($enabled && !$this->available($uri)) {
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

    #[NoAdminRequired]
    #[UserRateLimit(limit: 30, period: 60)]
    public function calendarSyncRun(): JSONResponse {
        $settings = $this->syncSettings();
        if (!$settings['enabled']) return new JSONResponse(['error' => 'Synchronisierung ist deaktiviert'], 409);
        $calendar = (string)$settings['calendar'];
        if (!$this->available($calendar)) return new JSONResponse(['error' => 'Kalender nicht verfügbar'], 409);
        $input = $this->bodyInput();
        $journal = $this->readData();
        $items = self::calendarSyncEvents($this->buildCalendarIcs($journal));
        if (count($items) !== count($journal['attacks'] ?? [])) {
            return new JSONResponse(['error' => 'Unvollständige Kalenderdaten. Abgleich abgebrochen.'], 409);
        }
        $managed = $settings['managed'] ?? [];
        $generation = hash('sha256', json_encode([$this->currentUid(), $calendar, $managed,
            array_map(static fn($item) => self::eventFingerprint($item['ics']), $items)], JSON_THROW_ON_ERROR));
        if (isset($input['ack'])) {
            if ($input['ack'] !== $generation) {
                return new JSONResponse(['error' => 'Daten geändert. Bitte erneut synchronisieren.'], 409);
            }
            // Only record the server-computed inventory after the browser confirms all DAV operations.
            $settings['managed'] = array_map(static fn($item) => $item['uid'], $items);
            $this->writeSyncSettings($settings);
            return new JSONResponse(['ok' => true]);
        }
        $response = new JSONResponse(['ok' => true, 'generation' => $generation,
            'user' => $this->currentUid(), 'calendar' => $calendar, 'items' => $items,
            'obsolete' => CalendarSyncPlanner::obsolete($managed, $items)]);
        $response->addHeader('Cache-Control', 'no-store');
        return $response;
    }
}
