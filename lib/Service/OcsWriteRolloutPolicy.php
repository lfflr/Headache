<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Service;

use OCP\IConfig;
use OCP\IUserSession;

/**
 * Version-aware NC35 OCS POST policy. Development packages remain fail-closed.
 * Stable packages use the complete OCS route profile, except where an
 * administrator has explicitly overridden any switch (including emergency no).
 * Exact route allowlisting and session authentication are always mandatory.
 * Browser-controlled flags never grant server-side access.
 */
final class OcsWriteRolloutPolicy {
    private const APP = 'headache';
    private const ROUTES = [
        'save', 'save-entry', 'preferences',
        'emotions', 'emotions/delete', 'emotions/restore',
    ];

    public function __construct(
        private IConfig $config,
        private IUserSession $userSession,
    ) {}

    /** Only stable semantic versions select the release profile; pre-releases deny. */
    public static function releaseDefaults(string $packageVersion): array {
        $stable = preg_match('/^[0-9]+\\.[0-9]+\\.[0-9]+$/D', $packageVersion) === 1;
        return [
            'ocs_write_enabled' => $stable ? 'yes' : 'no',
            'ocs_write_scope' => $stable ? 'all-users' : 'test-user',
            'ocs_write_routes' => $stable ? implode(',', self::ROUTES) : '',
            'ocs_write_browser_default' => $stable ? 'yes' : 'no',
            'ocs_write_browser_mode' => $stable ? 'all' : 'single',
        ];
    }

    /** Deployed package, not the potentially cached installed version. */
    private function packageVersion(): string {
        $xml = @file_get_contents(__DIR__.'/../../appinfo/info.xml');
        if (is_string($xml) && preg_match('/<version>([0-9A-Za-z.+-]+)<\\/version>/', $xml, $m)) {
            return $m[1];
        }
        return ''; // Fail closed if package metadata is unavailable.
    }

    /** Explicit app settings always take precedence, including administrative no. */
    public function setting(string $key): string {
        $defaults = self::releaseDefaults($this->packageVersion());
        if (!array_key_exists($key, $defaults)) {
            throw new \InvalidArgumentException('Unknown OCS rollout setting');
        }
        return $this->config->getAppValue(self::APP, $key, $defaults[$key]);
    }

    public static function permitted(
        bool $enabled,
        ?string $currentUid,
        string $testUid,
        string $routeList,
        string $route,
    ): bool {
        if (!$enabled || $currentUid === null || $currentUid === ''
            || $testUid === '' || !hash_equals($testUid, $currentUid)
            || !in_array($route, self::ROUTES, true)) {
            return false;
        }
        $configured = array_map('trim', explode(',', $routeList));
        return in_array($route, $configured, true);
    }

    /** Apply the configured scope and exact route allowlist. */
    public static function permittedForScope(
        bool $enabled,
        ?string $currentUid,
        string $testUid,
        string $routeList,
        string $route,
        string $scope,
    ): bool {
        if ($scope !== 'all-users') {
            return $scope === 'test-user'
                && self::permitted($enabled, $currentUid, $testUid, $routeList, $route);
        }
        if (!$enabled || $currentUid === null || $currentUid === ''
            || !in_array($route, self::ROUTES, true)) {
            return false;
        }
        $configured = array_map('trim', explode(',', $routeList));
        return in_array($route, $configured, true);
    }

    public function allows(string $route): bool {
        try {
            return self::permittedForScope(
                $this->setting('ocs_write_enabled') === 'yes',
                $this->userSession->getUser()?->getUID(),
                $this->config->getAppValue(self::APP, 'ocs_write_test_user', ''),
                $this->setting('ocs_write_routes'),
                $route,
                $this->setting('ocs_write_scope'),
            );
        } catch (\Throwable $e) {
            return false;
        }
    }

    /** Routes granted to this authenticated user by the selected admin scope. */
    public function browserRoutes(): array {
        return array_values(array_filter(self::ROUTES, fn(string $route): bool => $this->allows($route)));
    }
}
