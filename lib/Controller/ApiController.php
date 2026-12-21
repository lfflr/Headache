<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
namespace OCA\Headache\Controller;

use OCA\Headache\Service\GarminResponseParser;

use OCA\Headache\Service\NormalizedStore;
use OCA\Headache\Service\JournalReader;
use OCA\Headache\Service\AttackInputValidator;
use OCA\Headache\Service\DayEditPolicy;
use OCA\Headache\Service\DailyMedicationValidator;
use OCA\Headache\Service\MedicationPlanValidator;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
use OCP\IUserSession;

class ApiController extends Controller {
    public function __construct(
        string $AppName,
        IRequest $request,
        private IUserSession $userSession,
        private NormalizedStore $normalizedStore,
        private JournalReader $journalReader
    ) {
        parent::__construct($AppName, $request);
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
        if ($user === null) throw new \RuntimeException('Nicht angemeldet');
        return $user->getUID();
    }


    private function readData(): array {
        return $this->journalReader->read($this->currentUid());
    }

    private function writeData(array $data, ?int $expectedRevision = null, ?array $changed = null): int {
        $uid = $this->currentUid();
        if (!$this->normalizedStore->isReady($uid)) {
            throw new \RuntimeException('normalized_storage_not_initialized');
        }
        return $this->normalizedStore->write($uid, $data,
            $expectedRevision ?? $this->normalizedStore->revision($uid), $changed);
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    #[UserRateLimit(limit: 30, period: 60)]
    public function load(): JSONResponse {
        try {
            $data = $this->readData();
            $data['_revision'] = $this->normalizedStore->revision($this->currentUid());
        }
        catch (\Throwable $e) {
            return new JSONResponse(['error' => 'storage_unavailable',
                'message' => 'Tagebuchdaten sind vorübergehend nicht erreichbar. Es werden keine Ersatzdaten angezeigt.'], 503);
        }
        // JSON must expose days as an object even when it has no keys.
        $data['days'] = (object)($data['days'] ?? []);
        $response = new JSONResponse($data);
        $response->addHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        return $response;
    }

    /** One owner-scoped bootstrap response instead of separate day and month HTTP requests. */
    #[NoAdminRequired]
    #[NoCSRFRequired]
    #[UserRateLimit(limit: 120, period: 60)]
    public function bootstrap(string $date): JSONResponse {
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/D', $date)) {
            return new JSONResponse(['error' => 'invalid_day'], 400);
        }
        [$year, $month, $day] = array_map('intval', explode('-', $date));
        if (!checkdate($month, $day, $year)) {
            return new JSONResponse(['error' => 'invalid_day'], 400);
        }
        try {
            $uid = $this->currentUid();
            if (!$this->normalizedStore->isReady($uid)) {
                $this->normalizedStore->initialize($uid);
            }
            $entry = $this->normalizedStore->readEntry($uid, 'days', $date);
            $garmin = $this->normalizedStore->readEntry($uid, 'garminHistory', $date);
            $markers = $this->normalizedStore->monthMarkers($uid, substr($date, 0, 7));
            $revision = $this->normalizedStore->revision($uid);
        } catch (\Throwable $e) {
            return new JSONResponse(['error' => 'storage_unavailable'], 503);
        }
        $response = new JSONResponse([
            'date' => $date, 'month' => substr($date, 0, 7),
            'entry' => $entry, 'garmin' => $garmin,
            'days' => $markers['days'], 'attacks' => $markers['attacks'], 'complaints' => $markers['complaints'],
            '_revision' => $revision,
        ]);
        $response->addHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        return $response;
    }

    /**
     * Lightweight, owner-scoped read for a single calendar day.
     * The complete snapshot API remains available for exports and upgrades.
     */
    #[NoAdminRequired]
    #[NoCSRFRequired]
    #[UserRateLimit(limit: 120, period: 60)]
    public function loadDay(string $date): JSONResponse {
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/D', $date)) {
            return new JSONResponse(['error' => 'invalid_day'], 400);
        }
        [$year, $month, $day] = array_map('intval', explode('-', $date));
        if (!checkdate($month, $day, $year)) {
            return new JSONResponse(['error' => 'invalid_day'], 400);
        }
        try {
            $uid = $this->currentUid();
            if (!$this->normalizedStore->isReady($uid)) {
                $this->normalizedStore->initialize($uid);
            }
            $entry = $this->normalizedStore->readEntry($uid, 'days', $date);
            $garmin = $this->normalizedStore->readEntry($uid, 'garminHistory', $date);
            $revision = $this->normalizedStore->revision($uid);
        } catch (\Throwable $e) {
            return new JSONResponse(['error' => 'storage_unavailable'], 503);
        }
        $response = new JSONResponse([
            'date' => $date, 'entry' => $entry, 'garmin' => $garmin, '_revision' => $revision,
        ]);
        $response->addHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        return $response;
    }

    /** Lightweight calendar coloring without reading private day/attack payloads. */
    #[NoAdminRequired]
    #[NoCSRFRequired]
    #[UserRateLimit(limit: 120, period: 60)]
    public function loadMonth(string $month): JSONResponse {
        if (!preg_match('/^\d{4}-(0[1-9]|1[0-2])$/D', $month)) {
            return new JSONResponse(['error' => 'invalid_month'], 400);
        }
        try {
            $uid = $this->currentUid();
            if (!$this->normalizedStore->isReady($uid)) {
                $this->normalizedStore->initialize($uid);
            }
            $markers = $this->normalizedStore->monthMarkers($uid, $month);
            $revision = $this->normalizedStore->revision($uid);
        } catch (\Throwable $e) {
            return new JSONResponse(['error' => 'storage_unavailable'], 503);
        }
        $response = new JSONResponse(['month' => $month, 'days' => $markers['days'],
            'attacks' => $markers['attacks'], 'complaints' => $markers['complaints'], '_revision' => $revision]);
        $response->addHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        return $response;
    }

    /** Paginated, user-scoped attack read; never loads unrelated diary sections. */
    #[NoAdminRequired]
    #[NoCSRFRequired]
    #[UserRateLimit(limit: 120, period: 60)]
    public function loadAttacks(string $month, string $offset): JSONResponse {
        if (!preg_match('/^\d{4}-(0[1-9]|1[0-2])$/D', $month)
            || !preg_match('/^(0|[1-9]\d{0,5})$/D', $offset) || (int)$offset > 100000) {
            return new JSONResponse(['error' => 'invalid_attack_page'], 400);
        }
        try {
            $uid = $this->currentUid();
            if (!$this->normalizedStore->isReady($uid)) {
                $this->normalizedStore->initialize($uid);
            }
            $page = $this->normalizedStore->monthAttacks($uid, $month, (int)$offset);
            $revision = $this->normalizedStore->revision($uid);
        } catch (\Throwable $e) {
            return new JSONResponse(['error' => 'storage_unavailable'], 503);
        }
        $response = new JSONResponse([
            'month' => $month, 'offset' => (int)$offset,
            'items' => $page['items'], 'hasMore' => $page['hasMore'],
            '_revision' => $revision,
        ]);
        $response->addHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        return $response;
    }

    /** Stable, newest-first attack list for the existing ten-items-per-page UI. */
    #[NoAdminRequired]
    #[NoCSRFRequired]
    #[UserRateLimit(limit: 120, period: 60)]
    public function loadAttackPage(string $offset): JSONResponse {
        if (!preg_match('/^(0|[1-9]\d{0,5})$/D', $offset) || (int)$offset > 100000) {
            return new JSONResponse(['error' => 'invalid_attack_offset'], 400);
        }
        try {
            $uid = $this->currentUid();
            if (!$this->normalizedStore->isReady($uid)) {
                $this->normalizedStore->initialize($uid);
            }
            $result = $this->normalizedStore->pagedAttacks($uid, (int)$offset);
            $revision = $this->normalizedStore->revision($uid);
        } catch (\Throwable $e) {
            return new JSONResponse(['error' => 'storage_unavailable'], 503);
        }
        $response = new JSONResponse([
            'offset' => (int)$offset,
            'items' => $result['items'],
            'total' => $result['total'],
            '_revision' => $revision,
        ]);
        $response->addHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        return $response;
    }

    #[NoAdminRequired]
    #[UserRateLimit(limit: 30, period: 60)]
    public function save(): JSONResponse {
        if (($denied = $this->rejectStalePageOwner()) !== null) return $denied;
        // Nextcloud 35 does not expose Request::getContent() publicly.
        // Read the JSON request body directly from PHP's input stream.
        $raw = file_get_contents('php://input');
        if ($raw === false) {
            return new JSONResponse(['error' => 'request_body_unavailable'], 400);
        }
        if (strlen($raw) > 5000000) {
            return new JSONResponse(['error' => 'zu gross'], 413);
        }
        $input = json_decode($raw, true);
        return $this->saveSnapshot($input);
    }

    /** Partial diary writes still use the same input sanitization and revision lock. */
    #[NoAdminRequired]
    #[UserRateLimit(limit: 120, period: 60)]
    public function saveEntry(): JSONResponse {
        if (($denied = $this->rejectStalePageOwner()) !== null) return $denied;
        $input = $this->bodyInput();
        $section = $input['section'] ?? null;
        $id = $input['id'] ?? null;
        $revision = $input['_revision'] ?? null;
        if (!in_array($section, ['days', 'attacks'], true) || !is_string($id)
            || $id === '' || strlen($id) > ($section === 'attacks' ? 20 : 10)
            || !is_int($revision) || $revision < 0) {
            return new JSONResponse(['error' => 'invalid_entry'], 400);
        }
        $value = $input['value'] ?? null;
        if ($value !== null && !is_array($value)) return new JSONResponse(['error' => 'invalid_entry'], 400);
        if ($section === 'attacks' && $value !== null
            && AttackInputValidator::entryDuration($value) === null) {
            return new JSONResponse(['error' => 'invalid_attack_duration'], 400);
        }
        if ($section === 'days') {
            if (!preg_match('/^\d{4}-\d{2}-\d{2}$/D', $id)) {
                return new JSONResponse(['error' => 'invalid_day'], 400);
            }
            [$year, $month, $day] = array_map('intval', explode('-', $id));
            if (!checkdate($month, $day, $year)) {
                return new JSONResponse(['error' => 'invalid_day'], 400);
            }
        }
        // An unknown ID is not a successful deletion. Check within the
        // authenticated user's namespace before claiming a new revision.
        // A foreign ID intentionally receives the same result as a missing ID.
        if ($value === null) {
            try {
                if ($this->normalizedStore->readEntry($this->currentUid(), $section, $id) === null) {
                    return new JSONResponse(['error' => 'entry_not_found'], 404);
                }
            } catch (\Throwable $e) {
                return new JSONResponse(['error' => 'storage_unavailable'], 503);
            }
        }
        // Only the edited row is needed. The revision is checked atomically by write().
        $snapshot = ['days' => [], 'attacks' => [], '_revision' => $revision];
        if ($section === 'days') {
            if ($value !== null) $snapshot['days'][$id] = $value;
        } else {
            if ($value !== null) {
                $value['id'] = $id;
                $snapshot['attacks'][] = $value;
            }
        }
        return $this->saveSnapshot($snapshot, [$section => [$id]]);
    }

    private function saveSnapshot(mixed $input, ?array $changed = null): JSONResponse {
        if (!is_array($input) || !is_array($input['days'] ?? null) || !is_array($input['attacks'] ?? null)) {
            return new JSONResponse(['error' => 'bad'], 400);
        }
        // Reject malformed nested values before any coercion or database access.
        // JSON permits arrays where the diary schema expects scalar fields.
        foreach ($input['days'] as $entry) {
            if (!is_array($entry)) return new JSONResponse(['error' => 'invalid_day'], 400);
            foreach (['wellbeing', 'sleep', 'mo', 'mi', 'ab', 'note'] as $field) {
                if (isset($entry[$field]) && !is_scalar($entry[$field])) {
                    return new JSONResponse(['error' => 'invalid_day_field'], 400);
                }
            }
        }
        foreach ($input['attacks'] as $entry) {
            if (!is_array($entry)) return new JSONResponse(['error' => 'invalid_attack'], 400);
            foreach (['id', 'start', 'hours', 'pain', 'onsetNote'] as $field) {
                if (isset($entry[$field]) && !is_scalar($entry[$field])) {
                    return new JSONResponse(['error' => 'invalid_attack_field'], 400);
                }
            }
            $start = $entry['start'] ?? null;
            if (!is_string($start) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/D', $start, $parts)
                || !checkdate((int)$parts[2], (int)$parts[3], (int)$parts[1])
                || (int)$parts[4] > 23 || (int)$parts[5] > 59) {
                return new JSONResponse(['error' => 'invalid_attack_start'], 400);
            }
        }
        $expectedRevision = $input['_revision'] ?? null;
        if (!is_int($expectedRevision) || $expectedRevision < 0) {
            return new JSONResponse(['error' => 'missing_revision'], 400);
        }

        $s = static fn($v, int $n = 4000): string => mb_substr(is_scalar($v) ? (string)$v : '', 0, $n);
        $list = static function ($v) use ($s): array {
            return array_values(array_map(
                static fn($x) => str_replace('|', '/', $s($x, 60)),
                array_slice(is_array($v) ? $v : [], 0, 30)
            ));
        };
        $i = static fn($v, int $lo, int $hi): int => max($lo, min($hi, (int)$v));
        $scale = static fn($v): float => round(max(0, min(10, is_numeric($v) ? (float)$v : 0)), 1);
        $nullableNumber = static function ($v, float $max): ?float {
            return is_numeric($v) && is_finite((float)$v) && (float)$v >= 0 && (float)$v <= $max
                ? round((float)$v, 2) : null;
        };
        $days = [];
        foreach ($input['days'] as $date => $entry) {
            if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$date) || !is_array($entry)) {
                continue;
            }
            $dailyMedications = array_key_exists('dailyMedications', $entry) ? DailyMedicationValidator::sanitize($entry['dailyMedications']) : [];
            if ($dailyMedications === null) return new JSONResponse(['error' => 'invalid_daily_medications'], 400);
            $planChanges = MedicationPlanValidator::sanitize($entry['medicationPlanChanges'] ?? []);
            if ($planChanges === null) return new JSONResponse(['error' => 'invalid_medication_plan'], 400);
            $parts = [];
            foreach (['m', 'n', 'a'] as $key) {
                $part = $entry['parts'][$key] ?? null;
                if (!is_array($part)) continue;
                $mood = $i($part['mood'] ?? 0, 0, 5);
                $stress = $i($part['stress'] ?? 0, 0, 10);
                $emo = array_map(static fn($x) => $s($x, 60), array_slice(is_array($part['emo'] ?? null) ? $part['emo'] : [], 0, 30));
                $stressSet = ($part['stressSet'] ?? false) === true;
                $fatSet = ($part['fatSet'] ?? false) === true;
                $fat = $nullableNumber($part['fat'] ?? null, 10);
                if ($mood || $stress || $emo || $stressSet || $fatSet || $fat !== null) {
                    $parts[$key] = [
                        'mood' => $mood,
                        'stress' => $stress,
                        'stressSet' => $stressSet,
                        'fat' => $fat,
                        'fatSet' => $fatSet,
                        'emo' => array_values($emo),
                    ];
                }
            }
            $garminInput = is_array($entry['garmin'] ?? null) ? $entry['garmin'] : [];
            $garmin = [
                'sleep' => $nullableNumber($garminInput['sleep'] ?? null, 24),
                'stress' => $nullableNumber($garminInput['stress'] ?? null, 100),
                'restingHr' => $nullableNumber($garminInput['restingHr'] ?? null, 240),
                'source' => in_array($garminInput['source'] ?? '', ['manual', 'garmin-personal-api'], true) ? $garminInput['source'] : 'manual',
                'importedAt' => is_string($garminInput['importedAt'] ?? null) && preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/', $garminInput['importedAt'])
                    ? $s($garminInput['importedAt'], 32) : null,
            ];
            $garmin += GarminResponseParser::durationDetails($garminInput);
            $garmin += GarminResponseParser::activityDetails($garminInput);
            $wellbeing = (string)($entry['wellbeing'] ?? '');
            $days[$date] = [
                'mood' => $i($entry['mood'] ?? 0, 0, 5),
                'wellbeing' => in_array($wellbeing, ['Top', 'Gut', 'Normal', 'Müde', 'Erschöpft'], true) ? $wellbeing : '',
                'healthFlags' => array_values(array_intersect(['Krank', 'Verletzt'], is_array($entry['healthFlags'] ?? null) ? $entry['healthFlags'] : [])),
                'stress' => $scale($entry['stress'] ?? 0),
                'stressSetDaily' => ($entry['stressSetDaily'] ?? false) === true,
                'fat' => $scale($entry['fat'] ?? 3),
                'sleep' => $s($entry['sleep'] ?? '', 20),
                'garmin' => $garmin,
                'emo' => $list($entry['emo'] ?? []),
                'tag' => $list($entry['tag'] ?? []),
                'mo' => $s($entry['mo'] ?? ''),
                'mi' => $s($entry['mi'] ?? ''),
                'ab' => $s($entry['ab'] ?? ''),
                'note' => $s($entry['note'] ?? ''),
                'imp' => $list($entry['imp'] ?? []),
                'parts' => $parts,
            ];
            if (array_key_exists('dailyMedications', $entry)) $days[$date]['dailyMedications'] = $dailyMedications;
            if (array_key_exists('medicationPlanChanges', $entry)) $days[$date]['medicationPlanChanges'] = $planChanges;
        }

        $attacks = [];
        $invalidLegacyAttackIds = [];
        foreach ($input['attacks'] as $entry) {
            if (!is_array($entry) || !preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/', (string)($entry['start'] ?? ''))) {
                continue;
            }
            $rawHours = $entry['hours'] ?? null;
            // Full snapshots can include older imported measurements with other
            // increments; strict half-hour steps apply to newly edited attacks.
            $duration = is_numeric($rawHours) && is_finite((float)$rawHours)
                && (float)$rawHours > 0 && (float)$rawHours <= 168
                ? round((float)$rawHours, 2) : null;
            $attackId = trim((string)($entry['id'] ?? ''));
            if ($attackId === '' || strlen($attackId) > 20) {
                return new JSONResponse(['error' => 'invalid_attack'], 400);
            }
            if ($duration === null) {
                // Defer only old, untouched durations until the persisted row
                // can be compared. Never let a new malformed entry through.
                if ($changed !== null) return new JSONResponse(['error' => 'invalid_attack_duration'], 400);
                $invalidLegacyAttackIds[$attackId] = true;
                $attacks[] = $entry;
                continue;
            }
            $details = AttackInputValidator::details($entry);
            if ($details === null || (($entry['endedAt'] ?? null) !== null && AttackInputValidator::entryDuration($entry) === null)) return new JSONResponse(['error'=>'invalid_attack_progress'], 400);
            $meds = [];
            foreach (array_slice(is_array($entry['meds'] ?? null) ? $entry['meds'] : [], 0, 12) as $med) {
                if (!is_array($med)) continue;
                $name = trim(str_replace(['|', '~'], ' ', $s($med['n'] ?? '', 60)));
                if ($name === '') continue;
                $effect = in_array($med['e'] ?? '', ['g', 'm', 's'], true) ? $med['e'] : '';
                $intakes = AttackInputValidator::medicationIntakes($med);
                if ($intakes === null) return new JSONResponse(['error' => 'invalid_medication_intakes'], 400);
                $sanitized = ['n' => $name, 'c' => max(1, min(9, (int)($med['c'] ?? 1))), 'e' => $effect];
                if (array_key_exists('intakes', $med)) $sanitized['intakes'] = $intakes;
                if (array_key_exists('group', $med)) $sanitized['group'] = $med['group'];
                $meds[] = $sanitized;
            }
            $attacks[] = [
                'id' => $s($entry['id'] ?? 0, 20),
                'start' => $s($entry['start'], 16),
                'hours' => $duration,
                'pain' => AttackInputValidator::pain($entry['pain'] ?? null),
                'orte' => $list($entry['orte'] ?? []),
                'sym' => $list($entry['sym'] ?? []),
                'meds' => $meds,
                'onset' => $list($entry['onset'] ?? []),
                'onsetNote' => $s($entry['onsetNote'] ?? '', 300),
                ...$details,
            ];
        }

        // The client sends a complete snapshot. Check the persisted snapshot so
        // a forged request cannot edit or remove an older attack by bypassing UI.
        $cutoff = (new \DateTimeImmutable('today', new \DateTimeZone('Europe/Berlin')))
            ->modify('-3 days')->format('Y-m-d');
        $existingData = null;
        try {
            if ($changed !== null) {
                if (isset($changed['days'][0])) {
                    $date = (string)$changed['days'][0];
                    $prior = $this->normalizedStore->readEntry($this->currentUid(), 'days', $date);
                    $existingData = ['days' => $prior === null ? [] : [$date => $prior], 'attacks' => [], 'garminHistory' => []];
                } elseif (isset($changed['attacks'][0])) {
                    $prior = $this->normalizedStore->readEntry($this->currentUid(), 'attacks', (string)$changed['attacks'][0]);
                    $existingData = ['days' => [], 'attacks' => $prior === null ? [] : [$prior], 'garminHistory' => []];
                } else {
                    $existingData = ['days' => [], 'attacks' => [], 'garminHistory' => []];
                }
            } else {
                $existingData = $this->readData();
            }
        } catch (\Throwable $e) {
            return new JSONResponse(['error' => 'storage_unavailable'], 503);
        }
        $changedDay = isset($changed['days'][0]) ? (string)$changed['days'][0] : null;
        // Historical backups can be restored exactly once into an entirely empty
        // diary. Ordinary writes and merges remain subject to the edit lock.
        $restoreAllowed = $changed === null && ($input['_restoreHistorical'] ?? false) === true
            && empty($existingData['days']) && empty($existingData['attacks'])
            && empty($existingData['legacy']) && empty($existingData['garminHistory']);
        // A cross-account backup may add older dates to a nonempty test diary.
        // Unlike ordinary edits, this opt-in mode allows *new* historical rows,
        // never changing or removing existing rows (including recent ones).
        $restoreMissing = $changed === null && ($input['_restoreMissingHistorical'] ?? false) === true;
        if ($restoreMissing) {
            foreach (($existingData['days'] ?? []) as $date => $prior) {
                if (!isset($days[$date]) || $days[$date] != $prior) {
                    return new JSONResponse(['error' => 'restore_existing_day_conflict',
                        'message' => 'Vorhandene Tagesdaten dürfen beim Import nicht verändert oder gelöscht werden.'], 409);
                }
            }
        }
        if (!DayEditPolicy::allows($days, $existingData['days'] ?? [], DayEditPolicy::cutoff(), $changedDay, $restoreAllowed, $restoreMissing)) {
            return new JSONResponse(['error' => 'day_locked',
                'message' => 'Tagesdaten können nur für heute und die letzten drei Kalendertage bearbeitet werden.'], 409);
        }
        if ($invalidLegacyAttackIds) {
            $persisted = [];
            foreach ($existingData['attacks'] ?? [] as $prior) {
                if (is_array($prior)) $persisted[(string)($prior['id'] ?? '')] = $prior;
            }
            foreach ($attacks as $index => $candidate) {
                $id = (string)($candidate['id'] ?? '');
                if (!isset($invalidLegacyAttackIds[$id])) continue;
                $prior = $persisted[$id] ?? null;
                // Historical outliers are read-only. Edits must first correct
                // the duration via a deliberate migration, never by snapshot.
                if ($prior === null || $prior != $candidate) {
                    return new JSONResponse(['error' => 'invalid_legacy_attack',
                        'message' => 'Historischer Eintrag mit ungültiger Dauer darf nicht verändert werden.'], 409);
                }
                $attacks[$index] = $prior;
            }
        }
        $existingById = [];
        foreach (($existingData['attacks'] ?? []) as $previous) {
            if (is_array($previous)) $existingById[(string)($previous['id'] ?? '')] = $previous;
        }
        foreach ($attacks as $attack) {
            $prior = $existingById[(string)$attack['id']] ?? null;
            if ($changed !== null && $prior !== null && ($attack['endedAt'] ?? null) !== ($prior['endedAt'] ?? null)) {
                if (!AttackInputValidator::allowsEndChange($prior, $attack)) {
                    return new JSONResponse(['error' => 'attack_end_locked'], 422);
                }
            }
        }
        $incomingById = [];
        foreach ($attacks as $attack) $incomingById[(string)$attack['id']] = $attack;
        foreach ($existingById as $id => $previous) {
            if (!$restoreMissing && substr((string)($previous['start'] ?? ''), 0, 10) >= $cutoff) continue;
            if (!isset($incomingById[$id])) {
                return new JSONResponse(['error' => 'attack_locked', 'message' => 'Ältere Attacken können nicht gelöscht werden.'], 409);
            }
            $incoming = $incomingById[$id];
            foreach (['start', 'hours', 'pain', 'orte', 'sym', 'meds', 'onset', 'onsetNote', 'characters', 'painProgress', 'endedAt', 'phases', 'functionalImpact'] as $field) {
                $default = in_array($field, ['characters','painProgress'], true) ? [] : null;
                $different = $field === 'pain'
                    ? AttackInputValidator::pain($previous[$field] ?? null) !== ($incoming[$field] ?? null)
                    : ($previous[$field] ?? $default) != ($incoming[$field] ?? $default);
                if ($different) {
                    return new JSONResponse(['error' => 'attack_locked', 'message' => 'Ältere Attacken können nicht geändert werden.'], 409);
                }
            }
        }

        $legacy = [];
        foreach (array_slice(is_array($input['legacy'] ?? null) ? $input['legacy'] : [], 0, 240) as $entry) {
            if (!is_array($entry) || !preg_match('/^\d{4}-\d{2}$/', (string)($entry['month'] ?? ''))) continue;
            $imp = is_array($entry['imp'] ?? null) ? array_values($entry['imp']) : [];
            $legacy[] = [
                'month' => $entry['month'],
                'ks' => $i($entry['ks'] ?? 0, 0, 31),
                'sm' => $i($entry['sm'] ?? 0, 0, 31),
                'pain' => round((float)($entry['pain'] ?? 0), 1),
                'hrs' => round((float)($entry['hrs'] ?? 0), 1),
                'rec' => $i($entry['rec'] ?? 0, 0, 100),
                'imp' => array_map(static fn($x) => $i($x, 0, 31), array_slice($imp, 0, 5)),
            ];
        }

        // Keep imported wearable data independent of diary entries. This avoids
        // treating a Garmin-only date as a manually recorded headache diary day.
        $garminHistory = [];
        foreach ((is_array($input['garminHistory'] ?? null) ? $input['garminHistory'] : []) as $date => $item) {
            if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$date) || !is_array($item)) continue;
            $garminHistory[$date] = [
                'sleep' => $nullableNumber($item['sleep'] ?? null, 24),
                'stress' => $nullableNumber($item['stress'] ?? null, 100),
                'restingHr' => $nullableNumber($item['restingHr'] ?? null, 240),
                'source' => 'garmin-personal-api',
                'importedAt' => is_string($item['importedAt'] ?? null) ? $s($item['importedAt'], 32) : null,
            ];
            $garminHistory[$date] += GarminResponseParser::durationDetails($item);
            $garminHistory[$date] += GarminResponseParser::activityDetails($item);
            $garminHistory[$date] += GarminResponseParser::sleepTiming($item);
        }
        // A background import can finish while a user has an older page open.
        // Preserve newer server-side Garmin measurements on subsequent saves.
        foreach (($existingData['garminHistory'] ?? []) as $date => $serverItem) {
            if (!is_array($serverItem)) continue;
            foreach (array_merge(GarminResponseParser::SLEEP_FIELDS, GarminResponseParser::SLEEP_TIMING_FIELDS, GarminResponseParser::STRESS_FIELDS, GarminResponseParser::ACTIVITY_FIELDS) as $field) {
                if (isset($garminHistory[$date]) && isset($serverItem[$field]) && !array_key_exists($field, $garminHistory[$date] ?? [])) {
                    $garminHistory[$date][$field] = $serverItem[$field];
                }
            }
            $incomingAt = (string)($garminHistory[$date]['importedAt'] ?? '');
            $serverAt = (string)($serverItem['importedAt'] ?? '');
            if (!isset($garminHistory[$date]) || ($serverAt !== '' && $serverAt > $incomingAt)) {
                $garminHistory[$date] = $serverItem;
            }
        }
        try {
            $revision = $this->writeData(['days' => $days, 'attacks' => $attacks,
                'legacy' => $legacy, 'garminHistory' => $garminHistory], $expectedRevision, $changed);
            return new JSONResponse(['ok' => true, 'revision' => $revision]);
        } catch (\Throwable $e) {
            if ($e->getMessage() === 'attack_too_close') {
                return new JSONResponse(['error' => 'attack_too_close',
                    'message' => 'Zwischen zwei Attackenbeginnen muss mindestens eine Stunde liegen. Bitte die vorhandene Attacke bearbeiten.'], 422);
            }
            if ($e->getMessage() === 'journal_revision_conflict') {
                return new JSONResponse(['error' => 'revision_conflict',
                    'message' => 'Eine andere Sitzung hat Daten gespeichert. Bitte neu laden.'], 409);
            }
            return new JSONResponse(['error' => 'storage_unavailable'], 503);
        }
    }

    private function bodyInput(): array {
        $raw = file_get_contents('php://input');
        if ($raw === false || strlen($raw) > 131072) return [];
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? $decoded : [];
    }

}
