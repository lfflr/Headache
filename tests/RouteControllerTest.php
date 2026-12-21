<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

// A lightweight routing contract test without a running Nextcloud instance.
$routes = (require __DIR__ . '/../appinfo/routes.php')['routes'] ?? [];
$seen = [];
$checked = 0;

foreach ($routes as $route) {
    $name = (string)($route['name'] ?? '');
    $verb = (string)($route['verb'] ?? '');
    $url = (string)($route['url'] ?? '');
    if (!preg_match('/^([a-z][a-z0-9]*)#([a-zA-Z][a-zA-Z0-9]*)$/', $name, $parts)) {
        throw new RuntimeException('Invalid route action: ' . $name);
    }

    $key = $verb . ' ' . $url;
    if (isset($seen[$key])) {
        throw new RuntimeException('Duplicate route: ' . $key);
    }
    $seen[$key] = true;

    $controller = ucfirst($parts[1]) . 'Controller';
    $file = __DIR__ . '/../lib/Controller/' . $controller . '.php';
    if (!is_file($file)) {
        throw new RuntimeException('Missing controller file: ' . $controller);
    }
    $source = file_get_contents($file);
    if ($source === false || !preg_match('/\bpublic\s+function\s+' . preg_quote($parts[2], '/') . '\s*\(/', $source)) {
        throw new RuntimeException('Missing route action: ' . $name);
    }
    // Every POST route must retain Nextcloud's built-in CSRF validation.
    // NoCSRFRequired is legitimate for certain GET reads only.
    if ($verb === 'POST') {
        $method = preg_quote($parts[2], '/');
        if (!preg_match('/((?:\\s*#\\[[^\\]]+\\])*)\\s*public\\s+function\\s+' . $method . '\\s*\\(/', $source, $match)) {
            throw new RuntimeException('Cannot inspect POST action: ' . $name);
        }
        if (str_contains($match[1], 'NoCSRFRequired')) {
            throw new RuntimeException('POST action bypasses CSRF protection: ' . $name);
        }
    }
    ++$checked;
}

foreach (['GET /api/storage/status', 'GET /api/migration/preflight'] as $removed) {
    if (isset($seen[$removed])) {
        throw new RuntimeException('Obsolete diagnostics route reintroduced: '.$removed);
    }
}

foreach (['GET /api/preferences', 'POST /api/preferences', 'GET /api/emotions',
    'GET /api/emotions/stats', 'POST /api/emotions', 'POST /api/emotions/delete',
    'GET /api/garmin/status', 'POST /api/garmin/config', 'POST /api/garmin/import',
    'POST /api/garmin/import-range', 'GET /api/calendar',
    'GET /api/calendar-sync/status', 'POST /api/calendar-sync/config',
    'POST /api/calendar-sync/run'] as $required) {
    if (!isset($seen[$required])) {
        throw new RuntimeException('Missing existing public endpoint: ' . $required);
    }
}


$routeNames = array_map(static fn($route) => str_replace('#', '.', (string)$route['name']), $routes);
$pageSource = file_get_contents(__DIR__.'/../lib/Controller/PageController.php');
if ($pageSource === false) throw new RuntimeException('Cannot inspect PageController');
preg_match_all("/linkToRoute\\('headache\\.([a-zA-Z0-9_.]+)'/", $pageSource, $references);
foreach ($references[1] as $action) {
    if (!in_array($action, $routeNames, true)) {
        throw new RuntimeException('PageController references missing route: '.$action);
    }
}

echo 'RouteControllerTest: ' . $checked . " routes verified\n";
