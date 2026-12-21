<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Middleware;

use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\AppFramework\Middleware;
use OCP\AppFramework\OCSController;
use OCP\IRequest;
use OCP\IUserSession;

final class PageOwnerMiddleware extends Middleware {
    public function __construct(private IRequest $request, private IUserSession $session) {}

    public function beforeController(Controller $controller, string $methodName): void {
        $owner = $this->request->getHeader('X-KST-Page-Owner');
        // Existing clients and direct hyperlinks need no browser page binding.
        if ($owner === '') {
            return;
        }
        $uid = $this->session->getUser()?->getUID();
        if ($uid === null || !hash_equals(hash('sha256', $uid), $owner)) {
            throw new PageOwnerMismatch();
        }
    }

    public function afterException(Controller $controller, string $methodName, \Exception $exception): Response {
        if (!$exception instanceof PageOwnerMismatch) {
            throw $exception;
        }
        $data = ['error' => 'account_changed'];
        $response = $controller instanceof OCSController
            ? new DataResponse($data, 403)
            : new JSONResponse($data, 403);
        $response->addHeader('Cache-Control', 'no-store');
        $response->addHeader('X-KST-Session', 'account-changed');
        return $response;
    }
}
