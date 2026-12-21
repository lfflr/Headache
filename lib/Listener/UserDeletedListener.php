<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Listener;

use OCA\Headache\Cron\GarminDailyJob;
use OCA\Headache\Service\UserAppDataService;
use OCP\BackgroundJob\IJobList;
use OCP\EventDispatcher\Event;
use OCP\EventDispatcher\IEventListener;
use OCP\IConfig;
use OCP\IDBConnection;
use OCP\User\Events\UserDeletedEvent;

/** Remove only the deleted user's journal and private integration material. */
final class UserDeletedListener implements IEventListener {
    public function __construct(
        private IDBConnection $db,
        private UserAppDataService $appData,
        private IConfig $config,
        private IJobList $jobList,
    ) {}

    public function handle(Event $event): void {
        if (!$event instanceof UserDeletedEvent) return;
        $uid = $event->getUser()->getUID();
        if ($uid === '') return;

        $tables = ['hda_days', 'hda_attacks', 'hda_garmin', 'hda_legacy',
            'hda_emotions', 'hda_store_meta'];
        // Fresh installations deliberately do not create this historical table.
        if ($this->db->tableExists('hda_journal')) $tables[] = 'hda_journal';
        $this->db->beginTransaction();
        try {
            foreach ($tables as $table) {
                $qb = $this->db->getQueryBuilder();
                $qb->delete($table)->where($qb->expr()->eq('uid', $qb->createNamedParameter($uid)));
                $qb->executeStatement();
            }
            $this->db->commit();
        } catch (\Throwable $e) {
            $this->db->rollBack();
            throw $e;
        }

        $this->jobList->remove(GarminDailyJob::class, ['uid' => $uid]);
        $this->config->deleteUserValue($uid, UserAppDataService::APP_ID, 'emotion_tab');
        if ($this->config->getAppValue(UserAppDataService::APP_ID, 'garmin_personal_uid', '') === $uid) {
            $this->config->deleteAppValue(UserAppDataService::APP_ID, 'garmin_personal_uid');
        }
        $this->appData->deleteForUser($uid);
    }
}
