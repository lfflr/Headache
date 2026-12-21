<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

require_once __DIR__.'/../lib/Service/CalendarSyncPlanner.php';

use OCA\Headache\Service\CalendarSyncPlanner;

$managed = ['headache-sync-first.ics' => 'uid-first', 'headache-sync-second.ics' => 'uid-second',
    'unrelated.ics' => 'unrelated-uid'];
$remaining = ['headache-sync-second.ics' => ['uid' => 'uid-second']];
$obsolete = CalendarSyncPlanner::obsolete($managed, $remaining);
if ($obsolete !== ['headache-sync-first.ics' => 'uid-first']) {
    throw new RuntimeException('Deleted attack not scheduled for cleanup');
}
$none = CalendarSyncPlanner::obsolete($managed, []);
if (count($none) !== 2 || isset($none['unrelated.ics'])) {
    throw new RuntimeException('Last attack cleanup should affect only managed events');
}
echo "CalendarSyncPlanner: 2 checks passed\n";
