<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
require_once __DIR__.'/../lib/Service/OcsWriteRolloutPolicy.php';

use OCA\Headache\Service\OcsWriteRolloutPolicy as Policy;

$routes = ['save','save-entry','preferences',
    'emotions','emotions/delete','emotions/restore'];
$list = implode(', ', $routes);
foreach ($routes as $route) {
    if (!Policy::permitted(true, 'hda_test_a', 'hda_test_a', $list, $route)) {
        throw new RuntimeException('Allowed test-account route incorrectly denied: '.$route);
    }
    if (Policy::permitted(false, 'hda_test_a', 'hda_test_a', $list, $route)
        || Policy::permitted(true, 'hda_test_b', 'hda_test_a', $list, $route)
        || Policy::permitted(true, null, 'hda_test_a', $list, $route)
        || Policy::permitted(true, 'hda_test_a', '', $list, $route)
        || Policy::permitted(true, 'hda_test_a', 'hda_test_a', '', $route)
        || Policy::permitted(true, 'hda_test_a', 'hda_test_a', ' save ', 'save-entry')
        || Policy::permitted(true, 'hda_test_a', 'hda_test_a', $list, $route.'?extra=true')) {
        throw new RuntimeException('Server rollout must deny non-approved route or user: '.$route);
    }
}
foreach (['garmin/status','calendar-sync/run','../save','emotions/stats','save/other'] as $route) {
    if (Policy::permitted(true,'hda_test_a','hda_test_a',$list.','.$route,$route)) {
        throw new RuntimeException('Unexpected OCS POST route: '.$route);
    }
}
// Production scope must be an explicit, exact administrator-selected value.
// Its own route allowlist remains mandatory; 'test-user' is unchanged by default.
foreach ($routes as $route) {
    if (!Policy::permittedForScope(true, 'hda_test_b', '', $list, $route, 'all-users')
        || !Policy::permittedForScope(true, 'hda_test_a', '', $list, $route, 'all-users')) {
        throw new RuntimeException('Explicit production scope incorrectly denied: '.$route);
    }
    foreach (['', 'everyone', 'all', 'ALL-USERS', 'test-user'] as $scope) {
        if (Policy::permittedForScope(true, 'hda_test_b', 'hda_test_a', $list, $route, $scope)) {
            throw new RuntimeException('Unapproved scope granted access: '.$scope);
        }
    }
    if (Policy::permittedForScope(false, 'hda_test_b', '', $list, $route, 'all-users')
        || Policy::permittedForScope(true, null, '', $list, $route, 'all-users')
        || Policy::permittedForScope(true, '', '', $list, $route, 'all-users')
        || Policy::permittedForScope(true, 'hda_test_b', '', '', $route, 'all-users')
        || Policy::permittedForScope(true, 'hda_test_b', '', 'save', 'save-entry', 'all-users')
        || Policy::permittedForScope(true, 'hda_test_b', '', $list, $route.'?bad=1', 'all-users')) {
        throw new RuntimeException('Production scope failed closed: '.$route);
    }
}
foreach (['garmin/status', 'calendar-sync/run', '../save', 'emotions/stats'] as $bad) {
    if (Policy::permittedForScope(true, 'hda_test_a', '', $list.','.$bad, $bad, 'all-users')) {
        throw new RuntimeException('Unknown route allowed in production scope: '.$bad);
    }
}
$devDefaults = Policy::releaseDefaults('2.13.9-dev.12');
$stableDefaults = Policy::releaseDefaults('2.13.9');
foreach (['2.13.9-dev.13', '2.13.9-rc.1', '2.13.9+build', '', 'bad-version'] as $version) {
    if (Policy::releaseDefaults($version)['ocs_write_enabled'] !== 'no') {
        throw new RuntimeException('Prerelease or invalid package enabled OCS: '.$version);
    }
}
if ($devDefaults['ocs_write_enabled'] !== 'no'
    || $devDefaults['ocs_write_browser_default'] !== 'no'
    || $devDefaults['ocs_write_scope'] !== 'test-user'
    || $devDefaults['ocs_write_routes'] !== ''
    || $stableDefaults['ocs_write_enabled'] !== 'yes'
    || $stableDefaults['ocs_write_browser_default'] !== 'yes'
    || $stableDefaults['ocs_write_browser_mode'] !== 'all'
    || $stableDefaults['ocs_write_scope'] !== 'all-users'
    || array_map('trim', explode(',', $stableDefaults['ocs_write_routes'])) !== $routes) {
    throw new RuntimeException('Stable/prerelease operating defaults mismatch');
}
$policySource = file_get_contents(__DIR__.'/../lib/Service/OcsWriteRolloutPolicy.php');
if (!is_string($policySource)
    || !str_contains($policySource, 'getAppValue(self::APP, $key, $defaults[$key])')
    || !str_contains($policySource, "setting('ocs_write_enabled')")
    || !str_contains($policySource, "setting('ocs_write_scope')")
    || !str_contains($policySource, "setting('ocs_write_routes')")) {
    throw new RuntimeException('App-level admin overrides must win over stable profile');
}
$source = file_get_contents(__DIR__.'/../lib/Controller/PageController.php');
$template = file_get_contents(__DIR__.'/../templates/main.php');
$client = file_get_contents(__DIR__.'/../js/api-client.js');
if (!is_string($source) || !str_contains($source, "\$this->ocsWriteRollout->setting('ocs_write_browser_mode')")
    || substr_count($source, "\$this->ocsWriteRollout->setting('ocs_write_browser_default')") !== 2
    || str_contains($source, "getAppValue(\$this->appName, 'ocs_write_browser_default', 'no')")
    || !str_contains($source, 'browserRoutes()')
    || !is_string($template) || !str_contains($template, 'data-ocs-write-default-routes')
    || !is_string($client) || !str_contains($client, 'adminWriteRoutes.includes(a)')) {
    throw new RuntimeException('Explicit multi-route browser rollout contract missing');
}
$controller=file_get_contents(__DIR__.'/../lib/Controller/OcsWriteController.php');
if (!is_string($controller) || !str_contains($controller, 'private OcsWriteRolloutPolicy $writeRollout')) {
    throw new RuntimeException('Server rollout policy not injected');
}
$methods=[
 'save'=>'save','saveEntry'=>'save-entry','savePreferences'=>'preferences',
 'emotionCreate'=>'emotions','emotionDelete'=>'emotions/delete',
 'emotionRestore'=>'emotions/restore',
];
foreach($methods as $method=>$route) {
    $needle="if ((\$denied = \$this->rejectDisabledRoute('".$route."')) !== null) return \$denied;";
    if (!str_contains($controller,$needle)) {
        throw new RuntimeException('Server feature gate missing for '.$method);
    }
}
echo "OcsWriteRolloutPolicyTest: 6 routes, default deny, test-user and explicit all-users scope, browser multi-route and server guards passed\n";
