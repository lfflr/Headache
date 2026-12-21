<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Service;

use OCP\Files\NotFoundException;
use OCP\IDBConnection;
use OCP\Security\ICrypto;
use Psr\Log\LoggerInterface;

/** Background imports use the explicit UID; cron has no authenticated user session. */
final class GarminAutoImportService {
    private const APP_ID = 'headache';

    public function __construct(
        private UserAppDataService $userAppData,
        private IDBConnection $dbConnection,
        private ICrypto $crypto,
        private GarminClient $garminClient,
        private NormalizedStore $normalizedStore,
        private LoggerInterface $logger,
        private \OCP\IConfig $config,
    ) {}

    private function folder(string $uid) {
        return $this->userAppData->folder($uid);
    }

    public function status(string $uid): array {
        try {
            $data = json_decode($this->folder($uid)->getFile('garmin-auto-status.json')->getContent(), true);
            return is_array($data) ? $data : [];
        } catch (NotFoundException $e) { return []; }
    }

    private function saveStatus(string $uid, array $status): void {
        $folder = $this->folder($uid);
        $json = json_encode($status, JSON_THROW_ON_ERROR);
        try { $folder->getFile('garmin-auto-status.json')->putContent($json); }
        catch (NotFoundException $e) { $folder->newFile('garmin-auto-status.json', $json); }
    }

    private static function rows(array $response): array {
        return GarminResponseParser::rows($response);
    }

    /** Never return API keys, JWTs, headers or Garmin response bodies in status. */
    /** An administrator can opt in one personal account. Empty means offline. */
    public function allowed(string $uid): bool {
        return $uid !== '' && $this->config->getAppValue(self::APP_ID, 'garmin_personal_uid', '') === $uid;
    }

    public function importForUser(string $uid): void {
        if (!$this->allowed($uid)) return;
        $started = gmdate('c');
        try {
            $cipher = $this->folder($uid)->getFile('garmin-personal-key.enc')->getContent();
            $key = trim($this->crypto->decrypt($cipher, self::APP_ID.':garmin:'.$uid));
            if ($key === '') return;
            $token = $this->garminClient->accessToken($key);
            unset($key);

            // Recheck today plus the three preceding local calendar dates.
            $today = new \DateTimeImmutable('today', new \DateTimeZone('Europe/Berlin'));
            $from = $today->modify('-3 days')->format('Y-m-d');
            $to = $today->format('Y-m-d');
            $sleep = $this->garminClient->get('/sleep-service/sleep/dailySleepSummariesByDate?startDate='.$from.'&endDate='.$to, $token);
            $stress = $this->garminClient->get('/usersummary-service/stats/stress/daily/'.$from.'/'.$to, $token);
            $summary = [];
            try { $summary = $this->garminClient->get('/usersummary-service/v2/dailysummaries?startDate='.$from.'&endDate='.$to, $token); }
            catch (\Throwable $ignored) {
                $this->logger->debug('Optional Garmin daily summaries unavailable', ['errorType' => get_class($ignored)]);
            } // An optional endpoint must not prevent core imports.
            $items = GarminHistoryMapper::map($sleep, $stress, $summary, $from, $to);
            $changed = $this->mergeHistory($uid, $items, $started);
            $this->saveStatus($uid, [
                'lastAttempt' => $started, 'lastSuccess' => gmdate('c'),
                'state' => 'ok', 'checkedFrom' => $from, 'checkedTo' => $to,
                'daysWithData' => count($items), 'updatedDays' => $changed,
            ]);
        } catch (\Throwable $e) {
            // No exception message here: remote errors may contain sensitive data.
            $this->logger->warning('Automatic Garmin import failed', ['errorType' => get_class($e)]);
            $old = $this->status($uid);
            $this->saveStatus($uid, [
                'lastAttempt' => $started, 'lastSuccess' => $old['lastSuccess'] ?? null,
                'state' => 'failed', 'checkedFrom' => null, 'checkedTo' => null,
                'daysWithData' => 0, 'updatedDays' => 0,
            ]);
        }
    }

    private function mergeHistory(string $uid, array $items, string $timestamp): int {
        if (!$items) return 0;
        if (!$this->normalizedStore->isReady($uid)) {
            throw new \RuntimeException('normalized_storage_not_initialized');
        }
        return $this->normalizedStore->mergeGarmin($uid, $items, $timestamp);
    }
}
