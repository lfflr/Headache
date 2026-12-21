<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
$source=file_get_contents(__DIR__.'/../lib/Controller/PreferencesController.php');
if (!is_string($source)) throw new RuntimeException('PreferencesController missing');
if (!str_contains($source,'use OCP\\AppFramework\\Http\\Attribute\\NoCSRFRequired;')) {
    throw new RuntimeException('NoCSRFRequired import missing');
}
if (!preg_match('/#\[NoAdminRequired\]\s*#\[NoCSRFRequired\]\s*public function preferences\(\)/', $source)) {
    throw new RuntimeException('Authenticated GET must not require CSRF token');
}
if (preg_match('/#\[NoCSRFRequired\][\s\S]{0,120}public function savePreferences\(\)/', $source)) {
    throw new RuntimeException('POST preferences must still require CSRF token');
}
if (!preg_match('/#\[NoAdminRequired\]\s*#\[UserRateLimit\(limit:\s*20,\s*period:\s*60\)\]\s*public function savePreferences\(\)/', $source)) {
    throw new RuntimeException('POST rate limit removed');
}
echo "PreferencesGetCsrfContractTest: GET exempt; POST CSRF and rate limit preserved\n";
