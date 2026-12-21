<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

// Guard critical endpoint security attributes against accidental regressions.
// Runtime CSRF, auth and integration behavior is separately covered in NC35 CI.
$controllers = [
    'ApiController.php' => [
        'load' => [30, 60],
        'save' => [30, 60],
        'saveEntry' => [120, 60],
    ],
    'CalendarController.php' => [
        'calendarSyncRun' => [30, 60],
    ],
    'EmotionController.php' => [
        'emotionStats' => [60, 60],
    ],
    'GarminController.php' => [
        'garminImportRange' => [30, 600],
        'garminImport' => [20, 300],
    ],
];
foreach ($controllers as $file => $methods) {
    $source = file_get_contents(__DIR__.'/../lib/Controller/'.$file);
    if (!is_string($source)) throw new RuntimeException('Cannot read '.$file);
    foreach ($methods as $method => [$limit, $period]) {
        $pattern = '/#\\[UserRateLimit\\(limit:\\s*'. $limit . ',\\s*period:\\s*' . $period .
            '\\)\\]\\s*public function ' . preg_quote($method, '/') . '\\s*\\(/';
        if (!preg_match($pattern, $source)) {
            throw new RuntimeException('Missing per-user limit on '.$file.'::'.$method);
        }
    }
}
foreach (['save', 'saveEntry'] as $method) {
    $source = file_get_contents(__DIR__.'/../lib/Controller/ApiController.php');
    $begin = strpos($source, 'public function '.$method.'(');
    $prior = $begin === false ? '' : substr($source, max(0, $begin - 180), min(180, $begin));
    if ($begin === false || str_contains($prior, '#[NoCSRFRequired]')) {
        throw new RuntimeException('Write action has missing method or disabled CSRF: '.$method);
    }
}
echo "Rate-limit contracts: critical writes, stats and existing Garmin limits verified\n";
