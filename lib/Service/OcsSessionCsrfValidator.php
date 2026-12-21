<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Service;

use OC\Security\CSRF\CsrfToken;
use OC\Security\CSRF\CsrfTokenManager;
use OCP\IRequest;
use OCP\Server;

/**
 * NC35-only adapter for explicit validation of cookie-session OCS writes.
 *
 * IRequest::passesCSRFCheck() is insufficient here because OCS-APIRequest
 * may bypass token validation. Do not replace this with an OCS header check.
 *
 * Only this adapter depends on the internal NC35 token classes. A future
 * supported replacement must pass authenticated-browser negative/positive
 * tests before the adapter is changed. Fail closed on all errors.
 */
final class OcsSessionCsrfValidator {
    public function __construct(private IRequest $request) {}

    public function isValid(): bool {
        $raw = $this->request->getHeader('requesttoken');
        if (!is_string($raw) || $raw === '' || strlen($raw) > 4096) {
            return false;
        }

        try {
            $manager = Server::get(CsrfTokenManager::class);
            return $manager->isTokenValid(new CsrfToken($raw));
        } catch (\Throwable $e) {
            return false;
        }
    }
}
