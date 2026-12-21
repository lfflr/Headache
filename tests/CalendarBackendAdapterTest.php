<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\DAV\CalDAV {
    class CalDavBackend {
        public array $objects = [];

        public function getCalendarObject(int $id, string $name): ?array {
            return $this->objects[$id][$name] ?? null;
        }

        public function createCalendarObject(int $id, string $name, string $ics): void {
            $this->objects[$id][$name] = ['calendardata' => $ics];
        }

        public function updateCalendarObject(int $id, string $name, string $ics): void {
            $this->objects[$id][$name] = ['calendardata' => $ics];
        }

        public function deleteCalendarObject(int $id, string $name): void {
            unset($this->objects[$id][$name]);
        }
    }
}

namespace {
    class OC {
        public static object $server;
    }

    require_once __DIR__ . '/../lib/Service/CalendarBackendAdapter.php';

    $backend = new \OCA\DAV\CalDAV\CalDavBackend();
    $container = new class($backend) {
        public int $lookups = 0;
        public function __construct(private object $backend) {}
        public function get(string $class): object {
            if ($class !== '\\OCA\\DAV\\CalDAV\\CalDavBackend') {
                throw new \RuntimeException('Unexpected backend class');
            }
            ++$this->lookups;
            return $this->backend;
        }
    };
    \OC::$server = $container;

    $adapter = new \OCA\Headache\Service\CalendarBackendAdapter();
    if ($adapter->getCalendarObject(1, 'event.ics') !== null) throw new \RuntimeException('Unexpected existing event');
    $adapter->createCalendarObject(1, 'event.ics', 'one');
    if (($adapter->getCalendarObject(1, 'event.ics')['calendardata'] ?? null) !== 'one') throw new \RuntimeException('Create failed');
    $adapter->updateCalendarObject(1, 'event.ics', 'two');
    if (($adapter->getCalendarObject(1, 'event.ics')['calendardata'] ?? null) !== 'two') throw new \RuntimeException('Update failed');
    $adapter->deleteCalendarObject(1, 'event.ics');
    if ($adapter->getCalendarObject(1, 'event.ics') !== null) throw new \RuntimeException('Delete failed');
    if ($container->lookups !== 1) throw new \RuntimeException('Backend was not cached');

    echo "CalendarBackendAdapterTest: 5 checks passed\n";
}
