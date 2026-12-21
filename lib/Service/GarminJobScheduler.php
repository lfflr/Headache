<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Service;

use OCA\Headache\Cron\GarminDailyJob;
use OCP\BackgroundJob\IJobList;

/**
 * Plans the per-user daily Garmin import.
 *
 * IJobList::add() is not a no-op for an existing job: in current Nextcloud versions
 * it resets last_run, last_checked and reserved_at. Calling it on every status request
 * would therefore re-trigger the daily import after each page view and clear the
 * reservation of a running job. Use ensureScheduled() for passive checks and
 * scheduleNow() only for explicit user actions such as saving a new API key.
 */
final class GarminJobScheduler {
    public function __construct(private IJobList $jobList) {}

    /** Adds the job only if it does not exist yet. Returns true when it was newly added. */
    public function ensureScheduled(string $uid): bool {
        $arguments = ['uid' => $uid];
        if ($this->jobList->has(GarminDailyJob::class, $arguments)) return false;
        $this->jobList->add(GarminDailyJob::class, $arguments);
        return true;
    }

    /** Explicit user action: (re)plan the job so the next cron run imports right away. */
    public function scheduleNow(string $uid): void {
        $this->jobList->add(GarminDailyJob::class, ['uid' => $uid]);
    }
}
