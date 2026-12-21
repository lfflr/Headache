<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
namespace OCA\Headache\Controller;

use OCP\AppFramework\OCSController;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\IRequest;
use OCA\Headache\Service\OcsSessionCsrfValidator;
use OCA\Headache\Service\OcsWriteRolloutPolicy;

/**
 * OCS write façade. Legacy controllers remain the sole source of write
 * validation, user ownership, 409 revision locks, and DB I/O.
 * OCS-APIRequest can bypass the traditional browser requesttoken middleware:
 * that does NOT prove equivalent CSRF semantics for cookie-authenticated POSTs.
 * All OCS POST actions independently validate a Nextcloud session requesttoken.
 * Stable packages enable the configured OCS route profile by default. Admin
 * settings take precedence and pre-release packages default to disabled.
 * Never add NoCSRFRequired or PublicPage to POST routes.
 *
 * Browser selection never grants permission. The server checks the session,
 * configured user scope and exact route. Failed POSTs are not retried.
 */
final class OcsWriteController extends OCSController {
    public function __construct(
        string $appName,
        IRequest $request,
        private ApiController $diary,
        private PreferencesController $prefs,
        private EmotionController $emotions,
        private OcsSessionCsrfValidator $csrfValidator,
        private OcsWriteRolloutPolicy $writeRollout,
    ) {
        parent::__construct($appName, $request);
    }

    private function wrap(JSONResponse $result): DataResponse {
        $response = new DataResponse($result->getData(), $result->getStatus());
        $response->addHeader('Cache-Control', 'no-store');
        return $response;
    }

    /**
     * Validate the actual browser session token independent of OCS-APIRequest.
     * The NC35-specific classes live only in OcsSessionCsrfValidator.
     */
    private function rejectInvalidCsrf(): ?DataResponse {
        return $this->csrfValidator->isValid() ? null : $this->csrfDenied();
    }

    private function csrfDenied(): DataResponse {
        $response = new DataResponse(['error' => 'invalid_csrf_token'], 403);
        $response->addHeader('Cache-Control', 'no-store');
        return $response;
    }

    private function rejectDisabledRoute(string $route): ?DataResponse {
        if ($this->writeRollout->allows($route)) {
            return null;
        }
        $response = new DataResponse(['error' => 'ocs_write_not_enabled'], 403);
        $response->addHeader('Cache-Control', 'no-store');
        return $response;
    }

    #[NoAdminRequired]
    #[UserRateLimit(limit: 30, period: 60)]
    public function save(): DataResponse {
        if (($denied = $this->rejectInvalidCsrf()) !== null) return $denied;
        if (($denied = $this->rejectDisabledRoute('save')) !== null) return $denied;
        return $this->wrap($this->diary->save());
    }


    #[NoAdminRequired]
    #[UserRateLimit(limit: 120, period: 60)]
    public function saveEntry(): DataResponse {
        if (($denied = $this->rejectInvalidCsrf()) !== null) return $denied;
        if (($denied = $this->rejectDisabledRoute('save-entry')) !== null) return $denied;
        return $this->wrap($this->diary->saveEntry());
    }


    #[NoAdminRequired]
    #[UserRateLimit(limit: 20, period: 60)]
    public function savePreferences(): DataResponse {
        if (($denied = $this->rejectInvalidCsrf()) !== null) return $denied;
        if (($denied = $this->rejectDisabledRoute('preferences')) !== null) return $denied;
        return $this->wrap($this->prefs->savePreferences());
    }




    #[NoAdminRequired]
    #[UserRateLimit(limit: 10, period: 60)]
    public function emotionCreate(): DataResponse {
        if (($denied = $this->rejectInvalidCsrf()) !== null) return $denied;
        if (($denied = $this->rejectDisabledRoute('emotions')) !== null) return $denied;
        return $this->wrap($this->emotions->emotionCreate());
    }


    #[NoAdminRequired]
    #[UserRateLimit(limit: 30, period: 60)]
    public function emotionDelete(): DataResponse {
        if (($denied = $this->rejectInvalidCsrf()) !== null) return $denied;
        if (($denied = $this->rejectDisabledRoute('emotions/delete')) !== null) return $denied;
        return $this->wrap($this->emotions->emotionDelete());
    }


    #[NoAdminRequired]
    #[UserRateLimit(limit: 5, period: 300)]
    public function emotionRestore(): DataResponse {
        if (($denied = $this->rejectInvalidCsrf()) !== null) return $denied;
        if (($denied = $this->rejectDisabledRoute('emotions/restore')) !== null) return $denied;
        return $this->wrap($this->emotions->emotionRestore());
    }

}
