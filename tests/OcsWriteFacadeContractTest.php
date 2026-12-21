<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

/**
 * Static contract on the OCS POST facade, intentionally independent of
 * Nextcloud, the database, and customer data.
 *
 * The contract is deliberately strict about ordering: an OCS request must
 * validate the cookie-session CSRF token and the authenticated user's
 * exact route policy before delegating to the existing Legacy controller.
 */
$base = dirname(__DIR__);
$controller = file_get_contents($base.'/lib/Controller/OcsWriteController.php');
$policy = file_get_contents($base.'/lib/Service/OcsWriteRolloutPolicy.php');
$csrf = file_get_contents($base.'/lib/Service/OcsSessionCsrfValidator.php');
$routes = file_get_contents($base.'/appinfo/routes.php');
if (!is_string($controller) || !is_string($policy)
    || !is_string($csrf) || !is_string($routes)) {
    throw new RuntimeException('Required OCS contract source unavailable');
}
if (str_contains($controller, 'NoCSRFRequired')
    && preg_match('/^\s*#\[NoCSRFRequired\]/m', $controller)) {
    throw new RuntimeException('NoCSRFRequired on OCS write controller');
}
if (preg_match('/^\s*#\[PublicPage\]/m', $controller)) {
    throw new RuntimeException('PublicPage on OCS write controller');
}
if (!str_contains($csrf, "getHeader('requesttoken')")
    || !str_contains($csrf, 'CsrfTokenManager')
    || !str_contains($csrf, 'return false;')) {
    throw new RuntimeException('Explicit fail-closed OCS session CSRF validation missing');
}
// The stable profile supplies defaults through setting(), but explicitly
// stored app config (including emergency 'no') must always win.
if (!str_contains($policy, "setting('ocs_write_enabled')")
    || !str_contains($policy, "setting('ocs_write_scope')")
    || !str_contains($policy, "setting('ocs_write_routes')")
    || !str_contains($policy, "getAppValue(self::APP, 'ocs_write_test_user', '')")
    || !str_contains($policy, 'getAppValue(self::APP, $key, $defaults[$key])')
    || !str_contains($policy, "permittedForScope(")
    || !str_contains($policy, "return false;")) {
    throw new RuntimeException('Required admin/UID/scope/route gates missing');
}
$methods = [
    'save' => ['save', 'diary->save()'],
    'saveEntry' => ['save-entry', 'diary->saveEntry()'],
    'savePreferences' => ['preferences', 'prefs->savePreferences()'],
    'emotionCreate' => ['emotions', 'emotions->emotionCreate()'],
    'emotionDelete' => ['emotions/delete', 'emotions->emotionDelete()'],
    'emotionRestore' => ['emotions/restore', 'emotions->emotionRestore()'],
];
foreach ($methods as $method => [$path, $delegate]) {
    $pattern = '/public function '.preg_quote($method, '/')
        .'\(\): DataResponse\s*\{(?<body>.*?)\n    \}/s';
    if (!preg_match($pattern, $controller, $match)) {
        throw new RuntimeException('Missing OCS write action: '.$method);
    }
    $body = $match['body'];
    $csrfNeedle = '$this->rejectInvalidCsrf()';
    $gateNeedle = '$this->rejectDisabledRoute(\''.$path.'\')';
    $delegateNeedle = '$this->wrap($this->'.$delegate.')';
    $csrfPos = strpos($body, $csrfNeedle);
    $gatePos = strpos($body, $gateNeedle);
    $delegatePos = strpos($body, $delegateNeedle);
    $routeDefinition = "['name' => 'ocsWrite#".$method."', 'url' => '/api/v1/".$path."', 'verb' => 'POST']";
    if (!str_contains($routes, $routeDefinition)) {
        throw new RuntimeException('OCS POST route registration mismatches facade: '.$method);
    }
    if ($csrfPos === false || $gatePos === false || $delegatePos === false
        || !($csrfPos < $gatePos && $gatePos < $delegatePos)) {
        throw new RuntimeException('OCS CSRF > route gate > Legacy delegation order invalid: '.$method);
    }
    if (substr_count($body, $delegateNeedle) !== 1) {
        throw new RuntimeException('OCS must delegate exactly once: '.$method);
    }
    if (preg_match('/\$this->db|executeStatement|beginTransaction|file_put_contents/i', $body)) {
        throw new RuntimeException('OCS write facade must not duplicate persistence: '.$method);
    }
}
if (!str_contains($controller, "addHeader('Cache-Control', 'no-store')")) {
    throw new RuntimeException('OCS write response cache prevention missing');
}
if (!str_contains($controller, 'new DataResponse($result->getData(), $result->getStatus())')) {
    throw new RuntimeException('Legacy HTTP status propagation missing');
}
echo 'OcsWriteFacadeContractTest: 6 ordered CSRF/policy/delegations, no persistence duplication and no-store passed'.PHP_EOL;
