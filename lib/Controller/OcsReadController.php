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

/**
 * Compatibility-first OCS read façade, no new SQL paths or writes.
 * The authenticated legacy controller remains the sole read implementation.
 * Response HTTP status and data stay unchanged inside the OCS envelope.
 * OCS-APIRequest header and a real Nextcloud session are still required.
 */
final class OcsReadController extends OCSController {
    public function __construct(
        string $appName,
        IRequest $request,
        private ApiController $diary,
        private PreferencesController $prefs,
        private EmotionController $emotions,
    ) {
        parent::__construct($appName, $request);
    }

    private function wrap(JSONResponse $result): DataResponse {
        $response = new DataResponse($result->getData(), $result->getStatus());
        $response->addHeader('Cache-Control', 'no-store');
        return $response;
    }

    #[NoAdminRequired]
    #[UserRateLimit(limit: 30, period: 60)]
    public function load(): DataResponse {
        return $this->wrap($this->diary->load());
    }

    #[NoAdminRequired]
    #[UserRateLimit(limit: 120, period: 60)]
    public function bootstrap(string $date): DataResponse {
        return $this->wrap($this->diary->bootstrap($date));
    }

    #[NoAdminRequired]
    #[UserRateLimit(limit: 120, period: 60)]
    public function loadDay(string $date): DataResponse {
        return $this->wrap($this->diary->loadDay($date));
    }

    #[NoAdminRequired]
    #[UserRateLimit(limit: 120, period: 60)]
    public function loadMonth(string $month): DataResponse {
        return $this->wrap($this->diary->loadMonth($month));
    }

    #[NoAdminRequired]
    #[UserRateLimit(limit: 120, period: 60)]
    public function loadAttackPage(string $offset): DataResponse {
        return $this->wrap($this->diary->loadAttackPage($offset));
    }

    #[NoAdminRequired]
    #[UserRateLimit(limit: 120, period: 60)]
    public function loadAttacks(string $month, string $offset): DataResponse {
        return $this->wrap($this->diary->loadAttacks($month, $offset));
    }

    #[NoAdminRequired]
    public function preferences(): DataResponse {
        return $this->wrap($this->prefs->preferences());
    }


    #[NoAdminRequired]
    public function emotionEntries(): DataResponse {
        return $this->wrap($this->emotions->emotionEntries());
    }

    #[NoAdminRequired]
    #[UserRateLimit(limit: 60, period: 60)]
    public function emotionStats(): DataResponse {
        return $this->wrap($this->emotions->emotionStats());
    }
}
