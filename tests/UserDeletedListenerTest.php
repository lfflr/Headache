<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCP\Files { class NotFoundException extends \Exception {} }
namespace OCP\Files\AppData { interface IAppDataFactory { public function get(string $appId); } }
namespace OCP\Lock {
    interface ILockingProvider {
        public const LOCK_EXCLUSIVE = 2;
        public function acquireLock(string $path, int $type, ?string $readablePath = null): void;
        public function releaseLock(string $path, int $type): void;
    }
}
namespace OCP\EventDispatcher {
    class Event {}
    interface IEventListener { public function handle(Event $event): void; }
}
namespace OCP\User\Events {
    class UserDeletedEvent extends \OCP\EventDispatcher\Event {
        public function __construct(private object $user) {}
        public function getUser(): object { return $this->user; }
    }
}
namespace OCP\BackgroundJob {
    interface IJobList { public function remove(string $class, ?array $argument = null): void; }
}
namespace OCP {
    interface IDBConnection {
        public function tableExists(string $table): bool;
        public function beginTransaction(): void;
        public function commit(): void;
        public function rollBack(): void;
        public function getQueryBuilder();
    }
    interface IConfig { public function deleteUserValue(string $userId, string $appName, string $key): void; }
}
namespace {
    require_once __DIR__.'/../lib/Service/UserAppDataService.php';
    require_once __DIR__.'/../lib/Listener/UserDeletedListener.php';

    final class DeleteQuery {
        public string $table = '';
        public string $uid = '';
        public function __construct(private FakeDb $db) {}
        public function delete(string $table): self { $this->table = $table; return $this; }
        public function where($condition): self { $this->uid = $condition; return $this; }
        public function expr(): self { return $this; }
        public function createNamedParameter(string $uid): string { return $uid; }
        public function eq(string $column, string $value): string {
            if ($column !== 'uid') throw new \LogicException('Missing UID filter');
            return $value;
        }
        public function executeStatement(): void {
            $this->db->deleted[] = [$this->table, $this->uid];
            if ($this->db->failOn === $this->table) throw new \RuntimeException('database failure');
        }
    }
    final class FakeDb implements \OCP\IDBConnection {
        public array $deleted = [];
        public bool $begun = false;
        public bool $committed = false;
        public bool $rolledBack = false;
        public ?string $failOn = null;
        public bool $legacyExists = true;
        public function tableExists(string $table): bool { return $table !== 'hda_journal' || $this->legacyExists; }
        public function beginTransaction(): void { $this->begun = true; }
        public function commit(): void { $this->committed = true; }
        public function rollBack(): void { $this->rolledBack = true; }
        public function getQueryBuilder(): DeleteQuery { return new DeleteQuery($this); }
    }
    final class FakeConfig implements \OCP\IConfig {
        public array $removed = [];
        public string $allowed = 'person-one';
        public function getAppValue(string $app, string $key, string $default): string {
            return $app === 'headache' && $key === 'garmin_personal_uid' ? $this->allowed : $default;
        }
        public function deleteAppValue(string $app, string $key): void {
            if ($app === 'headache' && $key === 'garmin_personal_uid') $this->allowed = '';
        }
        public function deleteUserValue(string $userId, string $appName, string $key): void {
            $this->removed[] = [$userId, $appName, $key];
        }
    }
    final class FakeJobs implements \OCP\BackgroundJob\IJobList {
        public array $removed = [];
        public function remove(string $class, ?array $argument = null): void { $this->removed[] = [$class, $argument]; }
    }
    final class FakeFolder {
        public function __construct(private FakeRoot $root, private string $name) {}
        public function delete(): void { unset($this->root->folders[$this->name]); }
    }
    final class FakeRoot {
        public array $folders = [];
        public function getFolder(string $name): FakeFolder {
            if (!isset($this->folders[$name])) throw new \OCP\Files\NotFoundException();
            return $this->folders[$name];
        }
        public function newFolder(string $name): FakeFolder {
            return $this->folders[$name] = new FakeFolder($this, $name);
        }
    }
    final class FakeFactory implements \OCP\Files\AppData\IAppDataFactory {
        public FakeRoot $root;
        public function __construct() { $this->root = new FakeRoot(); }
        public function get(string $appId): FakeRoot { return $this->root; }
    }
    final class NoopLocks implements \OCP\Lock\ILockingProvider {
        public function acquireLock(string $path, int $type, ?string $readablePath = null): void {}
        public function releaseLock(string $path, int $type): void {}
    }

    $user = new class { public function getUID(): string { return 'person-one'; } };
    $event = new \OCP\User\Events\UserDeletedEvent($user);
    $factory = new FakeFactory();
    $factory->root->newFolder('person-one');
    $factory->root->newFolder(\OCA\Headache\Service\UserAppDataService::folderName('person-one'));
    $appdata = new \OCA\Headache\Service\UserAppDataService($factory, new NoopLocks());
    $db = new FakeDb(); $config = new FakeConfig(); $jobs = new FakeJobs();
    $listener = new \OCA\Headache\Listener\UserDeletedListener($db, $appdata, $config, $jobs);
    $listener->handle(new \OCP\EventDispatcher\Event());
    if ($db->begun) throw new \LogicException('Ignored event triggered deletion');
    $listener->handle($event);
    if (!$db->begun || !$db->committed || $db->rolledBack || count($db->deleted) !== 7) {
        throw new \LogicException('Expected seven committed table deletions');
    }
    foreach ($db->deleted as [$table, $uid]) {
        if ($uid !== 'person-one') throw new \LogicException('Unsafe cross-user deletion');
    }
    if ($config->allowed !== '' || count($jobs->removed) !== 1 || $jobs->removed[0][1] !== ['uid' => 'person-one']
        || $config->removed !== [['person-one', 'headache', 'emotion_tab']]
        || $factory->root->folders !== []) throw new \LogicException('User cleanup incomplete');

    $freshDb = new FakeDb(); $freshDb->legacyExists = false;
    $otherConfig = new FakeConfig(); $otherConfig->allowed = 'person-two';
    $freshListener = new \OCA\Headache\Listener\UserDeletedListener($freshDb, $appdata, $otherConfig, new FakeJobs());
    $freshListener->handle($event);
    if ($otherConfig->allowed !== 'person-two' || !$freshDb->committed || count($freshDb->deleted) !== 6
        || in_array('hda_journal', array_column($freshDb->deleted, 0), true)) {
        throw new \LogicException('Fresh-schema user cleanup failed');
    }
    $failedDb = new FakeDb(); $failedDb->failOn = 'hda_emotions';
    $factory->root->newFolder('person-one');
    $failedConfig = new FakeConfig(); $failedJobs = new FakeJobs();
    $failedListener = new \OCA\Headache\Listener\UserDeletedListener($failedDb, $appdata, $failedConfig, $failedJobs);
    try {
        $failedListener->handle($event);
        throw new \LogicException('Expected deletion failure');
    } catch (\RuntimeException $e) {
        if ($e->getMessage() !== 'database failure') throw $e;
    }
    if (!$failedDb->rolledBack || $failedDb->committed || $failedJobs->removed !== []
        || $failedConfig->removed !== [] || $factory->root->folders === []) {
        throw new \LogicException('Failed deletion did not abort safely');
    }
    echo "UserDeletedListener: scoped deletion and rollback cases passed\n";
}
