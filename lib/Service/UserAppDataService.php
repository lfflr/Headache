<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Service;

use OCP\Files\AppData\IAppDataFactory;
use OCP\Files\NotFoundException;
use OCP\Lock\ILockingProvider;

/** Isolates per-user integration appdata; no implicit legacy import. */
final class UserAppDataService {
    public const APP_ID = 'headache';

    public function __construct(private IAppDataFactory $appDataFactory, private ILockingProvider $locks) {}

    public static function folderName(string $uid): string {
        return 'user-'.hash('sha256', $uid);
    }

    public static function legacyFolderName(string $uid): string {
        return preg_replace('/[^a-zA-Z0-9_.@-]/', '_', $uid);
    }

    public static function legacyNameIsUnambiguous(string $uid): bool {
        // Keep reserved paths and names that could belong to a different user.
        return $uid !== '.' && $uid !== '..'
            && preg_match('/^[a-zA-Z0-9.@-]+$/D', $uid) === 1
            && preg_match('/^user-[a-f0-9]{64}$/iD', $uid) === 0;
    }

    /** Uses the existing hash-based folder or creates one for new users. */
    public function folder(string $uid) {
        $root = $this->appDataFactory->get(self::APP_ID);
        $name = self::folderName($uid);
        try {
            return $root->getFolder($name);
        } catch (NotFoundException $e) {
            // The lock protects parallel first use without consulting legacy paths.
        }
        $lockPath = 'headache:appdata-folder:'.hash('sha256', $uid);
        $this->locks->acquireLock($lockPath, ILockingProvider::LOCK_EXCLUSIVE);
        try {
            try { return $root->getFolder($name); }
            catch (NotFoundException $e) { return $root->newFolder($name); }
        } finally {
            $this->locks->releaseLock($lockPath, ILockingProvider::LOCK_EXCLUSIVE);
        }
    }

    public function deleteForUser(string $uid): void {
        $root = $this->appDataFactory->get(self::APP_ID);
        try { $root->getFolder(self::folderName($uid))->delete(); }
        catch (NotFoundException $e) {}
        // Only remove legacy folders with an unambiguous owner.
        if (self::legacyNameIsUnambiguous($uid)) {
            try { $root->getFolder(self::legacyFolderName($uid))->delete(); }
            catch (NotFoundException $e) {}
        }
    }
}
