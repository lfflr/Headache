<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
namespace OCA\Headache\Service;

/** Validate exported emotion rows completely before beginning a transaction. */
final class EmotionBackupService {
    public function validate(mixed $backup): array {
        if (!is_array($backup) || ($backup['schema'] ?? null) !== 'kst-emotion-backup-v1'
            || !array_is_list($backup['entries'] ?? null) || count($backup['entries']) > 5000) {
            throw new \InvalidArgumentException('Ungültige Emotionssicherung (maximal 5000 Einträge).');
        }
        $rows=[]; $seen=[];
        foreach ($backup['entries'] as $entry) {
            if (!is_array($entry) || !is_string($entry['id'] ?? null)
                || !preg_match('/^[a-f0-9]{32}$/D', $entry['id']) || isset($seen[$entry['id']])
                || !is_string($entry['ts'] ?? null)
                || !($date=\DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s\Z', $entry['ts'], new \DateTimeZone('UTC')))
                || $date->format('Y-m-d\TH:i:s\Z') !== $entry['ts']
                || $date->getTimestamp() > time()+300) {
                throw new \InvalidArgumentException('Ungültige oder doppelte Emotionseintrags-ID bzw. Zeitstempel.');
            }
            $payload=[];
            foreach (['davor','situation','gedanken','verhalten'] as $field) {
                $value=$entry[$field] ?? null;
                if (!is_string($value) || mb_strlen($value)>500) {
                    throw new \InvalidArgumentException('Ungültiger Emotionstext.');
                }
                $payload[$field]=$value;
            }
            $feelings=$entry['emotions'] ?? null;
            if (!is_array($feelings) || !array_is_list($feelings) || count($feelings)>40) {
                throw new \InvalidArgumentException('Ungültige Emotionsliste.');
            }
            $payload['emotions']=[];
            foreach ($feelings as $item) {
                if (!is_array($item) || !is_string($item['name'] ?? null)
                    || trim($item['name']) === '' || mb_strlen($item['name'])>80
                    || !is_int($item['pct'] ?? null) || $item['pct']<0 || $item['pct']>100) {
                    throw new \InvalidArgumentException('Ungültige Emotionsintensität.');
                }
                $payload['emotions'][]=['name'=>$item['name'],'pct'=>$item['pct']];
            }
            if (!$payload['emotions'] && $payload['davor']==='' && $payload['situation']===''
                && $payload['gedanken']==='' && $payload['verhalten']==='') {
                throw new \InvalidArgumentException('Leerer Emotionseintrag.');
            }
            $rows[]=['id'=>$entry['id'],'ts'=>$entry['ts'],'payload'=>$payload];
            $seen[$entry['id']]=true;
        }
        return $rows;
    }
}
