<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Controller;

use OCA\Headache\Service\NormalizedStore;

use OCA\Headache\Cron\GarminDailyJob;
use OCA\Headache\Service\GarminAutoImportService;
use OCA\Headache\Service\GarminClient;
use OCA\Headache\Service\GarminHistoryMapper;
use OCA\Headache\Service\GarminJobScheduler;
use OCA\Headache\Service\GarminResponseParser;
use OCA\Headache\Service\UserAppDataService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\BackgroundJob\IJobList;
use OCP\Files\NotFoundException;
use OCP\IRequest;
use OCP\IUserSession;
use OCP\Security\ICrypto;
use Psr\Log\LoggerInterface;

final class GarminController extends Controller {
    public function __construct(
        string $appName,
        IRequest $request,
        private UserAppDataService $userAppData,
        private IUserSession $userSession,
        private ICrypto $crypto,
        private GarminClient $garminClient,
        private IJobList $jobList,
        private GarminAutoImportService $garminAutoImport,
        private LoggerInterface $logger,
        private NormalizedStore $normalizedStore,
        private GarminJobScheduler $jobScheduler,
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

    private function bodyInput(): array {
        $raw = file_get_contents('php://input');
        if ($raw === false || strlen($raw) > 131072) return [];
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? $decoded : [];
    }

    /** Garmin secrets are kept outside the journal and encrypted with Nextcloud's server secret. */
    private function garminKey(): ?string {
        try {
            $ciphertext = $this->userFolder()->getFile('garmin-personal-key.enc')->getContent();
            $key = $this->crypto->decrypt($ciphertext, 'headache:garmin:'.$this->currentUid());
            return trim($key) !== '' ? $key : null;
        } catch (NotFoundException $e) {
            return null;
        }
    }

    #[NoAdminRequired]
    public function garminStatus(): JSONResponse {
        try {
            if (!$this->garminAutoImport->allowed($this->currentUid())) {
                $response = new JSONResponse(['allowed' => false, 'configured' => false]);
                $response->addHeader('Cache-Control', 'no-store');
                return $response;
            }
            $configured = $this->garminKey() !== null;
            // Existing keys from earlier app versions get scheduled on first open.
            if ($configured) $this->jobScheduler->ensureScheduled($this->currentUid());
            $auto = $this->garminAutoImport->status($this->currentUid());
            $lastSuccess = $this->normalizedStore->lastGarminImport($this->currentUid());
            $autoSuccess = $auto['lastSuccess'] ?? null;
            if (is_string($autoSuccess) && strtotime($autoSuccess) !== false
                && ($lastSuccess === null || strtotime($autoSuccess) > strtotime($lastSuccess))) {
                $lastSuccess = $autoSuccess;
            }
            $response = new JSONResponse(['allowed' => true, 'configured' => $configured, 'autoImport' => $auto, 'lastSuccess' => $lastSuccess]);
            $response->addHeader('Cache-Control', 'no-store');
            return $response;
        }
        catch (\Throwable $e) { return new JSONResponse(['error' => 'Garmin-Konfiguration kann nicht gelesen werden'], 500); }
    }

    #[NoAdminRequired]
    public function garminConfig(): JSONResponse {
        $input = $this->bodyInput();
        $remove = ($input['remove'] ?? false) === true;
        $folder = $this->userFolder();
        if ($remove) {
            try { $folder->getFile('garmin-personal-key.enc')->delete(); } catch (NotFoundException $e) {}
            $this->jobList->remove(GarminDailyJob::class, ['uid' => $this->currentUid()]);
            return new JSONResponse(['configured' => false]);
        }
        if (!$this->garminAutoImport->allowed($this->currentUid())) {
            return new JSONResponse(['error' => 'Garmin ist für dieses Konto deaktiviert.'], 403);
        }
        $key = trim((string)($input['apiKey'] ?? ''));
        if (strlen($key) < 16 || strlen($key) > 4096 || preg_match('/[\r\n]/', $key)) {
            return new JSONResponse(['error' => 'Ungültiger API-Schlüssel'], 400);
        }
        $encrypted = $this->crypto->encrypt($key, 'headache:garmin:'.$this->currentUid());
        try { $folder->getFile('garmin-personal-key.enc')->putContent($encrypted); }
        catch (NotFoundException $e) { $folder->newFile('garmin-personal-key.enc', $encrypted); }
        $this->jobScheduler->scheduleNow($this->currentUid());
        return new JSONResponse(['configured' => true]);
    }

    /** Restrict all outbound calls to the two documented fixed Garmin endpoints. */
    private function garminGet(string $path, string $token): array {
        return $this->garminClient->get($path, $token);
    }

    private function garminAccessToken(): string {
        $key = $this->garminKey();
        if ($key === null) throw new \RuntimeException('Garmin-Schlüssel fehlt');
        return $this->garminClient->accessToken($key);
    }

    private static function garminRows(array $response): array {
        return GarminResponseParser::rows($response);
    }

    /** Import one inclusive range of at most 28 days; the browser iterates longer histories. */
    #[NoAdminRequired]
    #[UserRateLimit(limit: 30, period: 600)]
    public function garminImportRange(): JSONResponse {
        if (!$this->garminAutoImport->allowed($this->currentUid())) {
            return new JSONResponse(['error' => 'Garmin ist für dieses Konto deaktiviert.'], 403);
        }
        $input = $this->bodyInput();
        $from = (string)($input['from'] ?? ''); $to = (string)($input['to'] ?? '');
        $first = \DateTimeImmutable::createFromFormat('!Y-m-d', $from);
        $last = \DateTimeImmutable::createFromFormat('!Y-m-d', $to);
        if (!$first || !$last || $first->format('Y-m-d') !== $from || $last->format('Y-m-d') !== $to
            || $first > $last || $first->diff($last)->days > 27) {
            return new JSONResponse(['error' => 'Ungültiger Zeitraum (maximal 28 Tage)'], 400);
        }
        $stage = 'token';
        try {
            $token = $this->garminAccessToken();
            $stage = 'sleep';
            $sleepResponse = $this->garminGet('/sleep-service/sleep/dailySleepSummariesByDate?startDate='.$from.'&endDate='.$to, $token);
            $stage = 'stress';
            $stressResponse = $this->garminGet('/usersummary-service/stats/stress/daily/'.$from.'/'.$to, $token);
            // Some Garmin accounts do not expose daily summaries; preserve sleep/stress imports.
            $summaryResponse = [];
            try { $summaryResponse = $this->garminGet('/usersummary-service/v2/dailysummaries?startDate='.$from.'&endDate='.$to, $token); }
            catch (\Throwable $ignored) {}
            $items = GarminHistoryMapper::map($sleepResponse, $stressResponse, $summaryResponse, $from, $to);
            return new JSONResponse(['from' => $from, 'to' => $to, 'items' => $items, 'importedAt' => gmdate('c')]);
        } catch (\Throwable $e) {
            $status = null;
            if (method_exists($e, 'getResponse')) {
                $response = $e->getResponse();
                if ($response && method_exists($response, 'getStatusCode')) $status = (int)$response->getStatusCode();
            }
            $this->logger->warning('Garmin history request failed', ['stage' => $stage, 'remoteStatus' => $status, 'errorType' => get_class($e)]);
            return new JSONResponse(['error' => 'Historischer Garmin-Abruf fehlgeschlagen bei '.$stage.($status ? ' (HTTP '.$status.')' : '')], 502);
        }
    }

    #[NoAdminRequired]
    #[UserRateLimit(limit: 20, period: 300)]
    public function garminImport(): JSONResponse {
        if (!$this->garminAutoImport->allowed($this->currentUid())) {
            return new JSONResponse(['error' => 'Garmin ist für dieses Konto deaktiviert.'], 403);
        }
        $input = $this->bodyInput();
        $date = (string)($input['date'] ?? '');
        $parsed = \DateTimeImmutable::createFromFormat('!Y-m-d', $date);
        if (!$parsed || $parsed->format('Y-m-d') !== $date) return new JSONResponse(['error' => 'Ungültiges Datum'], 400);
        $stage = 'key';
        try {
            $key = $this->garminKey();
            if ($key === null) return new JSONResponse(['error' => 'Garmin-Schlüssel fehlt'], 409);
            $stage = 'token';
            $token = $this->garminClient->accessToken($key);
            $stage = 'sleep';
            $sleep = $this->garminGet('/sleep-service/sleep/dailySleep?date='.$date, $token);
            $stage = 'stress';
            $stress = $this->garminGet('/usersummary-service/stats/stress/daily/'.$date.'/'.$date, $token);
            $summary = [];
            try { $summary = $this->garminGet('/usersummary-service/v2/dailysummaries?startDate='.$date.'&endDate='.$date, $token); }
            catch (\Throwable $ignored) {}
            $sleepHours = GarminResponseParser::sleepHours($sleep);
            $stressRow = $stress['results'][0] ?? $stress['data'][0] ?? $stress['data'] ?? $stress[0] ?? $stress;
            $stressValue = is_array($stressRow) ? GarminResponseParser::stressLevel($stressRow) : null;
            $restingHr = null;
            foreach (self::garminRows($summary) as $row) {
                $restingHr = GarminResponseParser::restingHeartRate($row);
                if ($restingHr !== null) break;
            }
            $details = GarminHistoryMapper::map(['results' => [array_merge($sleep, ['calendarDate' => $date])]], $stress, $summary, $date, $date)[$date] ?? [];
            $details = array_merge($details, GarminResponseParser::durationDetails($sleep), is_array($stressRow) ? GarminResponseParser::durationDetails($stressRow) : []);
            $details = array_intersect_key($details, array_flip(array_merge(GarminResponseParser::SLEEP_FIELDS, GarminResponseParser::SLEEP_TIMING_FIELDS, GarminResponseParser::STRESS_FIELDS, GarminResponseParser::ACTIVITY_FIELDS)));
            return new JSONResponse(array_merge($details, ['date' => $date, 'sleep' => $sleepHours, 'stress' => $stressValue, 'restingHr' => $restingHr, 'source' => 'garmin-personal-api', 'importedAt' => gmdate('c')]));
        } catch (\Throwable $e) {
            // Deliberately never return exception messages, headers, URLs, tokens, keys or raw response bodies.
            $status = null;
            if (method_exists($e, 'getResponse')) {
                $response = $e->getResponse();
                if ($response && method_exists($response, 'getStatusCode')) $status = (int)$response->getStatusCode();
            }
            if ($status === null && $e->getCode() >= 400 && $e->getCode() <= 599) $status = (int)$e->getCode();
            $this->logger->warning('Garmin daily request failed', ['stage' => $stage, 'remoteStatus' => $status, 'errorType' => get_class($e)]);
            $labels = ['key' => 'Schlüssel entschlüsseln', 'token' => 'Garmin-Authentifizierung', 'sleep' => 'Schlafdaten abrufen', 'stress' => 'Stressdaten abrufen'];
            return new JSONResponse([
                'error' => 'Garmin-Abruf bei „'.$labels[$stage].'“ fehlgeschlagen'.($status ? ' (HTTP '.$status.')' : ' (Verbindungs-/Antwortfehler)'),
                'stage' => $stage,
                'remoteStatus' => $status,
            ], 502);
        }
    }
}
