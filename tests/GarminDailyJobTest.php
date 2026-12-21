<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

// Contract of the daily Garmin job: once a day, never in parallel, and not time-critical.
namespace OCP\AppFramework\Utility {
    interface ITimeFactory {}
}
namespace OCP\BackgroundJob {
    interface IJob {
        public const TIME_INSENSITIVE = 0;
        public const TIME_SENSITIVE = 1;
    }
    abstract class TimedJob implements IJob {
        public int $interval = 0;
        public bool $allowParallelRuns = true;
        public int $timeSensitivity = IJob::TIME_SENSITIVE;
        public function __construct(protected \OCP\AppFramework\Utility\ITimeFactory $time) {}
        public function setInterval(int $seconds): void { $this->interval = $seconds; }
        public function setAllowParallelRuns(bool $allow): void { $this->allowParallelRuns = $allow; }
        public function setTimeSensitivity(int $sensitivity): void {
            if ($sensitivity !== self::TIME_SENSITIVE && $sensitivity !== self::TIME_INSENSITIVE) throw new \InvalidArgumentException('Invalid sensitivity');
            $this->timeSensitivity = $sensitivity;
        }
        abstract protected function run($argument);
    }
}
namespace OCA\Headache\Service {
    // Attrappe statt der echten Klasse: der Test prüft nur den Aufruf.
    class GarminAutoImportService {
        public array $imported = [];
        public function importForUser(string $uid): void { $this->imported[] = $uid; }
    }
}
namespace {
    require_once __DIR__.'/../lib/Cron/GarminDailyJob.php';

    $fail = static function (string $message): never { throw new \LogicException($message); };
    $service = new \OCA\Headache\Service\GarminAutoImportService();
    $job = new \OCA\Headache\Cron\GarminDailyJob(new class implements \OCP\AppFramework\Utility\ITimeFactory {}, $service);

    if ($job->interval !== 24 * 3600) $fail('Interval must be 24 hours');
    if ($job->allowParallelRuns !== false) $fail('Parallel runs must stay disabled');
    if ($job->timeSensitivity !== \OCP\BackgroundJob\IJob::TIME_INSENSITIVE) $fail('Daily import must be marked time insensitive');

    $run = new \ReflectionMethod($job, 'run');
    $run->setAccessible(true);
    $run->invoke($job, ['uid' => 'alice']);
    $run->invoke($job, ['uid' => '']);
    $run->invoke($job, []);
    $run->invoke($job, ['uid' => ['x']]);
    if ($service->imported !== ['alice']) $fail('Job must import exactly for a valid uid argument');

    echo "GarminDailyJob: 24 h interval, no parallel runs, time insensitive, uid argument checks passed\n";
}
