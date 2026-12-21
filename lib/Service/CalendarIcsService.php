<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Service;

/** Deterministic calendar event identity for headache attacks only. */
final class CalendarIcsService {
    private static function escape(string $value): string {
        return str_replace(["\\", ';', ',', "\r\n", "\r", "\n"], ["\\\\", '\\;', '\\,', '\\n', '\\n', '\\n'], $value);
    }

    public function build(array $data, string $uid): string {
        $lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Headache//Nextcloud//DE',
            'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Headache', 'X-WR-TIMEZONE:Europe/Berlin'];
        $stamp = gmdate('Ymd\THis\Z');
        $owner = hash('sha256', $uid);
        foreach (($data['attacks'] ?? []) as $attack) {
            if (!is_array($attack)) continue;
            $start = (string)($attack['start'] ?? '');
            if (!preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/', $start)) continue;
            $dt = \DateTimeImmutable::createFromFormat('!Y-m-d\TH:i', $start, new \DateTimeZone('Europe/Berlin'));
            if (!$dt || $dt->format('Y-m-d\TH:i') !== $start) continue;
            $unknownTime = substr($start, 11) === '00:00' && (
                !empty($attack['nt']) || str_starts_with((string)($attack['id'] ?? ''), 'dmkg-') ||
                str_contains((string)($attack['onsetNote'] ?? ''), 'Startuhrzeit unbekannt')
            );
            if ($unknownTime) $dt = $dt->setTime(5, 0);
            $minutes = max(1, (int)round(max(0.01, (float)($attack['hours'] ?? 1)) * 60));
            $id = (string)($attack['id'] ?? '');
            $notes = $unknownTime
                ? ['Beginn: 05:00 Uhr (Ersatzzeit, tatsächlicher Beginn unbekannt)']
                : ['Beginn: '.substr($start, 11).' Uhr'];
            $notes = array_merge($notes, ['Stärke: '.(isset($attack['pain']) ? $attack['pain'].'/10' : '–'),
                'Dauer: '.($attack['hours'] ?? '').' Stunden',
                'Schmerzcharakter: '.implode(', ', $attack['characters'] ?? []),
                'Schmerzverlauf: '.implode('; ', array_map(static fn($p)=>($p['at'] ?? '').' '.($p['pain'] ?? '').'/10', $attack['painProgress'] ?? [])),
                'Beendet: '.($attack['endedAt'] ?? ''),
                'Ort: '.implode(', ', $attack['orte'] ?? []),
                'Symptome: '.implode(', ', $attack['sym'] ?? []),
                'Medikamente: '.implode(', ', array_map(static fn($m) => ($m['n'] ?? '').' ('.($m['c'] ?? 1).'x)', $attack['meds'] ?? [])),
                'Auftreten: '.implode(', ', $attack['onset'] ?? []),
                'Anmerkung: '.($attack['onsetNote'] ?? '')]);
            $medNames = implode(', ', array_map(static fn($m) => trim((string)($m['n'] ?? '')), $attack['meds'] ?? []));
            $summary = 'Kopfschmerzattacke'.(isset($attack['pain']) ? ' – Stärke '.$attack['pain'] : '');
            if ($medNames !== '') $summary .= ' | Medikamente: '.$medNames;
            array_push($lines, 'BEGIN:VEVENT',
                'UID:headache-attack-'.hash('sha256', $owner.'|'.$start.'|'.$id).'@nextcloud',
                'DTSTAMP:'.$stamp,
                'DTSTART;TZID=Europe/Berlin:'.$dt->format('Ymd\THis'),
                'DTEND;TZID=Europe/Berlin:'.$dt->modify('+'.$minutes.' minutes')->format('Ymd\THis'),
                'SUMMARY:'.self::escape($summary),
                'DESCRIPTION:'.self::escape(implode("\n", $notes)), 'END:VEVENT');
        }
        $lines[] = 'END:VCALENDAR';
        $folded = [];
        foreach ($lines as $line) {
            while (strlen($line) > 73) {
                $chunk = mb_strcut($line, 0, 73, 'UTF-8');
                $folded[] = $chunk;
                $line = ' '.substr($line, strlen($chunk));
            }
            $folded[] = $line;
        }
        return implode("\r\n", $folded)."\r\n";
    }
}
