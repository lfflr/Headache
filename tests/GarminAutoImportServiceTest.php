<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCP\Files {
    class NotFoundException extends \Exception {}
}
namespace OCP {
    interface IDBConnection {}
    interface IConfig {}
}
namespace OCP\Security {
    interface ICrypto { public function decrypt(string $cipher, string $password = ''): string; }
}
namespace Psr\Log {
    interface LoggerInterface {
        public function warning(string $message, array $context = []): void;
        public function debug(string $message, array $context = []): void;
    }
}
namespace OCA\Headache\Service {
    class FixtureFile {
        public function __construct(public string $data) {}
        public function getContent(): string { return $this->data; }
        public function putContent(string $data): void { $this->data = $data; }
    }
    class FixtureFolder {
        public array $files = [];
        public function getFile(string $name): FixtureFile {
            if (!isset($this->files[$name])) throw new \OCP\Files\NotFoundException();
            return $this->files[$name];
        }
        public function newFile(string $name, string $data): FixtureFile {
            return $this->files[$name] = new FixtureFile($data);
        }
    }
    class UserAppDataService {
        public FixtureFolder $folder;
        public function __construct() { $this->folder = new FixtureFolder(); }
        public function folder(string $uid): FixtureFolder { return $this->folder; }
    }
    class GarminClient {
        public bool $failOptional = false;
        public bool $failCore = false;
        public bool $rateLimited = false;
        public array $paths = [];
        public function accessToken(string $key): string {
            if ($key !== 'test-key') throw new \RuntimeException('bad key');
            return 'fake.token.value';
        }
        public function get(string $path, string $token): array {
            $this->paths[] = $path;
            if ($this->rateLimited) throw new \RuntimeException('HTTP 429 SECRET_RATE_LIMIT_BODY');
            if ($this->failCore && str_contains($path, 'sleep-service')) throw new \RuntimeException('SECRET_REMOTE_RESPONSE');
            if ($this->failOptional && str_contains($path, 'dailysummaries')) throw new \RuntimeException('SECRET_OPTIONAL_RESPONSE');
            $date=(new \DateTimeImmutable('today',new \DateTimeZone('Europe/Berlin')))->format('Y-m-d');
            if (str_contains($path, 'sleep-service')) return ['results'=>[['calendarDate'=>$date,'sleepTimeSeconds'=>25200]]];
            if (str_contains($path, 'stats/stress')) return ['results'=>[['calendarDate'=>$date,'overallStressLevel'=>36]]];
            return ['results'=>[['data'=>['calendarDate'=>$date,'heartRate'=>['restingValue'=>59]]]]];
        }
    }
    class NormalizedStore {
        public bool $ready = true;
        public array $history = [];
        public int $calls = 0;
        public function isReady(string $uid): bool { return $this->ready; }
        public function mergeGarmin(string $uid, array $items, string $timestamp): int {
            ++$this->calls;
            $this->history[$uid]=$items;
            return count($items);
        }
    }
}
namespace {
    require_once __DIR__.'/../lib/Service/GarminResponseParser.php';
    require_once __DIR__.'/../lib/Service/GarminHistoryMapper.php';
    require_once __DIR__.'/../lib/Service/GarminAutoImportService.php';

    $appdata=new \OCA\Headache\Service\UserAppDataService();
    $appdata->folder->newFile('garmin-personal-key.enc','encrypted-key');
    $crypto=new class implements \OCP\Security\ICrypto {
        public function decrypt(string $cipher, string $password=''): string {
            if ($password!=='headache:garmin:ci-user') throw new \RuntimeException('UID isolation failed');
            return 'test-key';
        }
    };
    $logger=new class implements \Psr\Log\LoggerInterface {
        public array $logs=[];
        public function warning(string $message, array $context=[]): void { $this->logs[]=[$message,$context]; }
        public function debug(string $message, array $context=[]): void { $this->logs[]=[$message,$context]; }
    };
    $db=new class implements \OCP\IDBConnection {};
    $client=new \OCA\Headache\Service\GarminClient();
    $store=new \OCA\Headache\Service\NormalizedStore();
    $config = new class implements \OCP\IConfig {
        public string $uid = '';
        public function getAppValue(string $app, string $key, string $default): string {
            if ($app !== 'headache' || $key !== 'garmin_personal_uid' || $default !== '') {
                throw new \RuntimeException('Unexpected Garmin policy');
            }
            return $this->uid;
        }
    };
    $service=new \OCA\Headache\Service\GarminAutoImportService($appdata,$db,$crypto,$client,$store,$logger,$config);

    $service->importForUser('ci-user');
    if ($service->allowed('ci-user') || $service->status('ci-user') !== []) throw new \RuntimeException('Expected offline default');
    $config->uid='ci-user';
    $service->importForUser('other');
    if ($service->allowed('other') || $service->status('other') !== []) throw new \RuntimeException('Wrong account');
    $service->importForUser('ci-user');
    $status=$service->status('ci-user');
    $date=(new \DateTimeImmutable('today',new \DateTimeZone('Europe/Berlin')))->format('Y-m-d');
    if (($status['state'] ?? null)!=='ok' || ($status['updatedDays'] ?? null)!==1
        || ($store->history['ci-user'][$date] ?? null)!==['sleep'=>7.0,'stress'=>36.0,'restingHr'=>59]) {
        throw new \RuntimeException('Cron import mapping or status failed');
    }
    // Every daily run must re-fetch today and three previous Berlin dates.
    $from=(new \DateTimeImmutable('today',new \DateTimeZone('Europe/Berlin')))->modify('-3 days')->format('Y-m-d');
    $to=(new \DateTimeImmutable('today',new \DateTimeZone('Europe/Berlin')))->format('Y-m-d');
    if (($status['checkedFrom'] ?? null)!==$from || ($status['checkedTo'] ?? null)!==$to
        || !in_array('/sleep-service/sleep/dailySleepSummariesByDate?startDate='.$from.'&endDate='.$to, $client->paths, true)
        || !in_array('/usersummary-service/stats/stress/daily/'.$from.'/'.$to, $client->paths, true)) {
        throw new \RuntimeException('Cron must recheck today and previous three local days');
    }
    $lastSuccess=$status['lastSuccess'];
    $client->failOptional=true;
    $service->importForUser('ci-user');
    if (($service->status('ci-user')['state'] ?? null)!=='ok') throw new \RuntimeException('Optional Garmin failure blocked import');
    $client->failCore=true;
    $service->importForUser('ci-user');
    $failed=$service->status('ci-user');
    if (($failed['state'] ?? null)!=='failed' || ($failed['lastSuccess'] ?? null)===null
        || ($store->calls ?? null)!==2) throw new \RuntimeException('Failure must preserve previous import and last success');
    // A throttled Garmin provider must not create partial measurements, leak its
    // response body, or discard the last successful import. A later retry works.
    $client->failCore=false;
    $client->failOptional=false;
    $client->rateLimited=true;
    $lastSuccessfulBefore429=$service->status('ci-user')['lastSuccess'];
    $before429=$store->history['ci-user'];
    $callsBefore429=$store->calls;
    $service->importForUser('ci-user');
    $throttled=$service->status('ci-user');
    if (($throttled['state'] ?? null)!=='failed'
        || ($throttled['lastSuccess'] ?? null)!==$lastSuccessfulBefore429
        || $store->calls!==$callsBefore429
        || $store->history['ci-user']!==$before429) {
        throw new \RuntimeException('HTTP 429 must leave previous Garmin measurements unchanged');
    }
    $client->rateLimited=false;
    $service->importForUser('ci-user');
    if (($service->status('ci-user')['state'] ?? null)!=='ok'
        || $store->calls!==$callsBefore429+1) {
        throw new \RuntimeException('Garmin import did not recover after HTTP 429');
    }
    $logs=json_encode($logger->logs, JSON_THROW_ON_ERROR);
    if (str_contains($logs,'SECRET_') || str_contains(json_encode($failed),'SECRET_')) {
        throw new \RuntimeException('Remote response leaked into logs or status');
    }
    echo "GarminAutoImportService: success, optional failure, retry safety and redaction passed\n";
}
