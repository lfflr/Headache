<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

require_once __DIR__.'/../lib/Service/CalendarIcsService.php';

use OCA\Headache\Service\CalendarIcsService;

$service = new CalendarIcsService();
$entry = [
    'id' => 'att-1', 'start' => '2026-11-08T09:30', 'hours' => 1.5, 'pain' => 6,
    'orte' => ['Stirn'], 'sym' => ['Übelkeit'], 'meds' => [['n' => 'Ibuprofen', 'c' => 1]],
    'onset' => ['Plötzlich'], 'onsetNote' => '',
];
$data = ['days' => ['2026-11-08' => ['note' => 'Privater Tageskommentar']], 'attacks' => [$entry]];
$ics = $service->build($data, 'test-user');

function contains(string $haystack, string $needle, string $label): void {
    if (!str_contains($haystack, $needle)) throw new RuntimeException($label.' missing: '.$needle);
}

contains($ics, 'BEGIN:VEVENT', 'event');
contains($ics, 'DTSTART;TZID=Europe/Berlin:20261108T093000', 'start');
contains($ics, 'DTEND;TZID=Europe/Berlin:20261108T110000', 'duration');
contains($ics, "SUMMARY:Tagebucheintrag\r\n", 'neutral title');
contains($ics, 'CLASS:PRIVATE', 'privacy');
contains(str_replace("\r\n ", '', $ics), 'Medikamente: Ibuprofen', 'description');
if (str_contains($ics, 'Privater Tageskommentar')) throw new RuntimeException('Day notes leaked into calendar');

$historical = $entry;
$historical['id'] = 'dmkg-2026-11-08-001';
$historical['start'] = '2026-11-08T00:00';
$legacyIcs = $service->build(['attacks' => [$historical]], 'test-user');
contains($legacyIcs, 'DTSTART;TZID=Europe/Berlin:20261108T050000', 'unknown start placeholder');

preg_match('/UID:([^\r\n]+)/', $ics, $m1);
preg_match('/UID:([^\r\n]+)/', $service->build($data, 'test-user'), $m2);
if (($m1[1] ?? '') !== ($m2[1] ?? '')) throw new RuntimeException('Event UID changed');
// RFC 5545 injection guard: user notes must not break out of DESCRIPTION.
$injected = $entry;
$injected['id'] = 'att-injection';
$injected['onsetNote'] = "Zeile 1\r\nBEGIN:VEVENT\r\nUID:forged@attacker\r\nZeile 2";
$injected['meds'] = [['n' => 'Aspirin, extra; strong', 'c' => 1]];
$unsafeIcs = $service->build(['attacks' => [$injected]], 'test-user');
if (substr_count($unsafeIcs, "BEGIN:VEVENT\r\n") !== 1
    || preg_match_all('/^UID:/m', $unsafeIcs) !== 1
    || str_contains($unsafeIcs, "\r\nUID:forged@attacker")) {
    throw new RuntimeException('ICS user text injected a forged calendar field or event');
}
contains(str_replace("\r\n ", '', $unsafeIcs), 'Aspirin\\, extra\\; strong', 'escaped medication text');
contains($unsafeIcs, 'BEGIN:VEVENT', 'escaped note retained as text');
echo "CalendarIcsService: injection, escaping and deterministic UID checks passed\n";
