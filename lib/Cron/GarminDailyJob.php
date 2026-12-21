<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Cron;

use OCA\Headache\Service\GarminAutoImportService;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJob;
use OCP\BackgroundJob\TimedJob;

final class GarminDailyJob extends TimedJob {
    public function __construct(ITimeFactory $time, private GarminAutoImportService $service) {
        parent::__construct($time);
        $this->setInterval(24 * 3600);
        $this->setAllowParallelRuns(false);
        // A daily import can wait while the server is busy (available since Nextcloud 24).
        $this->setTimeSensitivity(IJob::TIME_INSENSITIVE);
    }

    protected function run($arguments): void {
        $uid = $arguments['uid'] ?? null;
        if (is_string($uid) && $uid !== '') {
            $this->service->importForUser($uid);
        }
    }
}
