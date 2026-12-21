<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Controller;

use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\IConfig;
use OCP\IRequest;
use OCP\IUserSession;

final class PreferencesController extends Controller {
    public function __construct(
        string $appName,
        IRequest $request,
        private IConfig $config,
        private IUserSession $userSession,
    ) {
        parent::__construct($appName, $request);
    }

    /** Reject writes from a tab rendered for a different account. */
    private function rejectStalePageOwner(): ?JSONResponse {
        $supplied = $this->request->getHeader('X-KST-Page-Owner');
        $expected = hash('sha256', $this->currentUid());
        if (!is_string($supplied) || !hash_equals($expected, $supplied)) {
            $response = new JSONResponse(['error' => 'account_changed',
                'message' => 'Die Anmeldung hat sich geändert. Bitte diese Seite neu laden.'], 403);
            $response->addHeader('Cache-Control', 'no-store');
            return $response;
        }
        return null;
    }

    private function currentUid(): string {
        $user = $this->userSession->getUser();
        if ($user === null) {
            throw new \RuntimeException('Nicht angemeldet');
        }
        return $user->getUID();
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function preferences(): JSONResponse {
        $response = new JSONResponse([
            'emotionTab' => $this->config->getUserValue($this->currentUid(), $this->appName, 'emotion_tab', '0') === '1',
        ]);
        $response->addHeader('Cache-Control', 'no-store');
        return $response;
    }

    #[NoAdminRequired]
    #[UserRateLimit(limit: 20, period: 60)]
    public function savePreferences(): JSONResponse {
        if (($denied = $this->rejectStalePageOwner()) !== null) return $denied;
        $raw = file_get_contents('php://input');
        if ($raw === false || strlen($raw) > 131072) {
            return new JSONResponse(['error' => 'Ungültige Einstellung'], 400);
        }
        $input = json_decode($raw, true);
        $keys = ['emotionTab'=>'emotion_tab'];
        if (!is_array($input) || $input === [] || array_diff(array_keys($input), array_keys($keys))) {
            return new JSONResponse(['error' => 'Ungültige Einstellung'], 400);
        }
        foreach ($input as $value) {
            if (!is_bool($value)) return new JSONResponse(['error' => 'Ungültige Einstellung'], 400);
        }
        $uid = $this->currentUid();
        foreach ($input as $name=>$enabled) {
            $this->config->setUserValue($uid, $this->appName, $keys[$name], $enabled ? '1' : '0');
        }
        return $this->preferences();
    }
}
