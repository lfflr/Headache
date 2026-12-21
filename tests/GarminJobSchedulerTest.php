<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

// The daily Garmin job must not be re-planned on every status request:
// IJobList::add() resets last_run/reserved_at of an existing job.
namespace OCP\BackgroundJob {
    interface IJobList {
        public function has($job, $argument): bool;
        public function add($job, $argument = null): void;
        public function remove($job, $argument = null): void;
    }
}
namespace {
    require_once __DIR__.'/../lib/Service/GarminJobScheduler.php';

    final class RecordingJobList implements \OCP\BackgroundJob\IJobList {
        /** @var array<string,true> */ public array $jobs = [];
        public array $adds = [];
        public array $hasCalls = [];
        private function key($job, $argument): string { return $job.'|'.json_encode($argument); }
        public function has($job, $argument): bool { $this->hasCalls[] = [$job, $argument]; return isset($this->jobs[$this->key($job, $argument)]); }
        public function add($job, $argument = null): void { $this->adds[] = [$job, $argument]; $this->jobs[$this->key($job, $argument)] = true; }
        public function remove($job, $argument = null): void { unset($this->jobs[$this->key($job, $argument)]); }
    }

    $fail = static function (string $message): never { throw new \LogicException($message); };
    $jobClass = 'OCA\\Headache\\Cron\\GarminDailyJob';

    // 1. Missing job: planned exactly once, further status checks do not touch it.
    $list = new RecordingJobList();
    $scheduler = new \OCA\Headache\Service\GarminJobScheduler($list);
    if ($scheduler->ensureScheduled('alice') !== true) $fail('New job was not reported as added');
    if (count($list->adds) !== 1 || $list->adds[0] !== [$jobClass, ['uid' => 'alice']]) $fail('Job added with wrong class or arguments');
    for ($i = 0; $i < 5; $i++) {
        if ($scheduler->ensureScheduled('alice') !== false) $fail('Existing job reported as newly added');
    }
    if (count($list->adds) !== 1) $fail('Status checks re-planned an existing job (add() resets last_run)');

    // 2. Existing job (planned earlier, e.g. by an earlier app version): never touched.
    $list = new RecordingJobList();
    $list->jobs[$jobClass.'|'.json_encode(['uid' => 'bob'])] = true;
    $scheduler = new \OCA\Headache\Service\GarminJobScheduler($list);
    if ($scheduler->ensureScheduled('bob') !== false || $list->adds !== []) $fail('Pre-existing job was modified');

    // 3. Users are independent.
    $scheduler->ensureScheduled('carol');
    if (count($list->adds) !== 1 || $list->adds[0][1] !== ['uid' => 'carol']) $fail('User isolation failed');

    // 4. Explicit action (new API key) re-plans even an existing job.
    $before = count($list->adds);
    $scheduler->scheduleNow('bob');
    if (count($list->adds) !== $before + 1 || end($list->adds) !== [$jobClass, ['uid' => 'bob']]) $fail('scheduleNow did not re-plan');

    // 5. Regression guard: the controller must go through the scheduler for add().
    $source = file_get_contents(__DIR__.'/../lib/Controller/GarminController.php');
    if (!is_string($source)) $fail('Cannot read GarminController.php');
    if (str_contains($source, 'jobList->add(')) $fail('GarminController must plan the job via GarminJobScheduler, not IJobList::add()');
    if (!str_contains($source, 'jobScheduler->ensureScheduled(')) $fail('Status endpoint must use ensureScheduled()');
    echo "GarminJobScheduler: add only when missing, explicit re-plan, user isolation passed\n";
}
