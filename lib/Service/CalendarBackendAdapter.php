<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Service;

/**
 * Isolates the non-public Nextcloud DAV backend used for managed event updates.
 *
 * The adapter is intentionally small: the sync planner retains ownership and
 * UID verification. Replacing these calls with a public API can happen here,
 * without changing the calendar controller or synchronization semantics.
 */
final class CalendarBackendAdapter {
    private ?object $resolvedBackend = null;

    private function backend(): object {
        if ($this->resolvedBackend !== null) {
            return $this->resolvedBackend;
        }
        $backendClass = '\\OCA\\DAV\\CalDAV\\CalDavBackend';
        if (!class_exists($backendClass)) {
            throw new \RuntimeException('Nextcloud CalDAV-App fehlt');
        }
        return $this->resolvedBackend = \OC::$server->get($backendClass);
    }

    public function getCalendarObject(int $calendarId, string $name): mixed {
        return $this->backend()->getCalendarObject($calendarId, $name);
    }

    public function createCalendarObject(int $calendarId, string $name, string $ics): void {
        $this->backend()->createCalendarObject($calendarId, $name, $ics);
    }

    public function updateCalendarObject(int $calendarId, string $name, string $ics): void {
        $this->backend()->updateCalendarObject($calendarId, $name, $ics);
    }

    public function deleteCalendarObject(int $calendarId, string $name): void {
        $this->backend()->deleteCalendarObject($calendarId, $name);
    }
}
