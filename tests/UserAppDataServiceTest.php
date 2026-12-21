<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCP\Files {
    class NotFoundException extends \Exception {}
}

namespace OCP\Files\AppData {
    interface IAppDataFactory { public function get(string $appId); }
}
namespace OCP\Lock {
    interface ILockingProvider {
        public const LOCK_EXCLUSIVE = 2;
        public function acquireLock(string $path, int $type, ?string $readablePath = null): void;
        public function releaseLock(string $path, int $type): void;
    }
}

namespace {
    require_once __DIR__.'/../lib/Service/UserAppDataService.php';

    use OCA\Headache\Service\UserAppDataService as Paths;
    use OCP\Files\AppData\IAppDataFactory;
    use OCP\Files\NotFoundException;

    function check(bool $valid, string $message): void {
        if (!$valid) throw new \RuntimeException($message);
    }

    final class FakeFile {
        public function __construct(public string $content) {}
        public function getContent(): string { return $this->content; }
        public function putContent(string $value): void { $this->content = $value; }
    }
    final class FakeFolder {
        public array $files = [];
        public function __construct(private FakeRoot $root, private string $name) {}
        public function getFile(string $name): FakeFile {
            if (!isset($this->files[$name])) throw new NotFoundException();
            return $this->files[$name];
        }
        public function newFile(string $name, string $bytes): FakeFile {
            if (isset($this->files[$name])) throw new \RuntimeException('Duplicate file');
            return $this->files[$name] = new FakeFile($bytes);
        }
        public function delete(): void { unset($this->root->folders[$this->name]); }
    }
    final class FakeRoot {
        public array $folders = [];
        public function getFolder(string $name): FakeFolder {
            if (!isset($this->folders[$name])) throw new NotFoundException();
            return $this->folders[$name];
        }
        public function newFolder(string $name): FakeFolder {
            if (isset($this->folders[$name])) throw new \RuntimeException('Duplicate folder');
            return $this->folders[$name] = new FakeFolder($this, $name);
        }
    }
    final class FakeFactory implements IAppDataFactory {
        public FakeRoot $root;
        public function __construct() { $this->root = new FakeRoot(); }
        public function get(string $appId): FakeRoot { return $this->root; }
    }
    final class FakeLocks implements \OCP\Lock\ILockingProvider {
        public array $active = [];
        public int $acquired = 0;
        public function acquireLock(string $path, int $type, ?string $readablePath = null): void {
            if (isset($this->active[$path])) throw new \RuntimeException('migration_locked');
            $this->active[$path] = true;
            ++$this->acquired;
        }
        public function releaseLock(string $path, int $type): void { unset($this->active[$path]); }
    }

    check(Paths::folderName('max muster') !== Paths::folderName('max_muster'), 'No UID collision');
    check(Paths::folderName('max_muster') !== Paths::folderName('max?muster'), 'No punctuation collision');
    check(Paths::folderName('Anna') !== Paths::folderName('anna'), 'Case-sensitive IDs');
    check(Paths::folderName('abc') === Paths::folderName('abc'), 'Stable UID mapping');
    check(preg_match('/^user-[a-f0-9]{64}$/', Paths::folderName('abc')) === 1, 'Safe folder name');
    check(Paths::legacyNameIsUnambiguous('test-user'), 'Safe legacy UID');
    check(!Paths::legacyNameIsUnambiguous('max_muster'), 'Ambiguous underscore');
    check(!Paths::legacyNameIsUnambiguous('max muster'), 'Ambiguous whitespace');
    check(!Paths::legacyNameIsUnambiguous('max?muster'), 'Ambiguous punctuation');

    $factory = new FakeFactory(); $locks = new FakeLocks(); $service = new Paths($factory, $locks);
    $old = $factory->root->newFolder('test-user');
    $old->newFile('data.json', '{"days":{"2026-11-08":{}}}');
    $old->newFile('garmin-personal-key.enc', "encrypted\\0bytes");

    // A fresh hash folder must not silently import legacy diary or credentials.
    $new = $service->folder('test-user');
    check($new !== $old, 'Hashed and legacy folders remain distinct');
    check($new->files === [], 'No legacy files copied into current folder');
    check($old->getFile('data.json')->getContent() !== '', 'Old file left intact');
    check($locks->active === [] && $locks->acquired === 1, 'First-use lock released');

    $lockPath = 'headache:appdata-folder:'.hash('sha256', 'test-user');
    $locks->active[$lockPath] = true;
    check($service->folder('test-user') === $new, 'Existing folder available despite stale lock');
    check($locks->acquired === 1, 'Existing folder needs no lock');
    unset($locks->active[$lockPath]);

    $blocked = 'headache:appdata-folder:'.hash('sha256', 'racing-user');
    $locks->active[$blocked] = true;
    try {
        $service->folder('racing-user');
        throw new \LogicException('Expected concurrent creation lock');
    } catch (\RuntimeException $e) {
        check($e->getMessage() === 'migration_locked', 'Concurrent creation stopped');
    }
    check(!isset($factory->root->folders[Paths::folderName('racing-user')]), 'No folder created during lock failure');
    unset($locks->active[$blocked]);
    check($service->folder('racing-user') !== null, 'Retry creates folder');
    check($locks->active === [], 'Retry releases lock');

    // Existing hashed integration files are kept exactly as stored.
    $new->newFile('calendar-sync.json', '{"enabled":true}');
    $new->newFile('garmin-personal-key.enc', "current\\0key");
    check($service->folder('test-user')->getFile('garmin-personal-key.enc')->getContent() === "current\\0key", 'Existing Garmin key preserved');
    check($service->folder('test-user')->getFile('calendar-sync.json')->getContent() === '{"enabled":true}', 'Existing calendar config preserved');

    $shared = $factory->root->newFolder('max_muster');
    $shared->newFile('data.json', 'unattributed');
    check($service->folder('max muster')->files === [], 'Ambiguous legacy folders never read');
    $service->deleteForUser('max muster');
    check(isset($factory->root->folders['max_muster']), 'Ambiguous old folder preserved on deletion');
    check(!Paths::legacyNameIsUnambiguous('.'), 'Current directory is reserved');
    check(!Paths::legacyNameIsUnambiguous('..'), 'Parent directory is reserved');

    $currentFolderName = Paths::folderName('test-user');
    $service->folder($currentFolderName);
    $service->deleteForUser($currentFolderName);
    check(isset($factory->root->folders[$currentFolderName]), 'Another user\'s current folder is preserved');
    check(!isset($factory->root->folders[Paths::folderName($currentFolderName)]), 'Deleted user\'s current folder is removed');

    $service->deleteForUser('test-user');
    check(!isset($factory->root->folders['test-user']), 'Unambiguous legacy folder removed on user deletion');
    check(!isset($factory->root->folders[Paths::folderName('test-user')]), 'Current folder removed on user deletion');
    echo "UserAppDataService: isolation and first-use cases passed\\n";
}
