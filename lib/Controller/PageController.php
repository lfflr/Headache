<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
namespace OCA\Headache\Controller;

use OCP\App\IAppManager;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\IConfig;
use OCP\IRequest;
use OCP\IURLGenerator;
use OCP\IUserSession;
use OCP\Util;

class PageController extends Controller {
    public function __construct(
        string $AppName,
        IRequest $request,
        private IURLGenerator $urlGenerator,
        private IAppManager $appManager,
        private IConfig $config,
        private IUserSession $userSession,
        private \OCA\Headache\Service\OcsWriteRolloutPolicy $ocsWriteRollout,
    ) {
        parent::__construct($AppName, $request);
    }

    /** Read the deployed package version, not Nextcloud's potentially stale installed-version cache. */
    private function packageVersion(): string {
        $xml = @file_get_contents(__DIR__.'/../../appinfo/info.xml');
        if (is_string($xml) && preg_match('/<version>([0-9A-Za-z.+-]+)<\/version>/', $xml, $matches)) {
            return $matches[1];
        }
        return $this->appManager->getAppVersion($this->appName);
    }

    private function browserOcsWriteRoute(): string {
        if ($this->ocsWriteRollout->setting('ocs_write_browser_default') !== 'yes') {
            return '';
        }
        $route = $this->config->getAppValue($this->appName, 'ocs_write_browser_route', 'preferences');
        return $this->ocsWriteRollout->allows($route) ? $route : '';
    }

    /** Server-filtered route choices; never trust browser-provided permission. */
    private function browserOcsWriteRoutes(): string {
        if ($this->ocsWriteRollout->setting('ocs_write_browser_default') !== 'yes') {
            return '';
        }
        if ($this->ocsWriteRollout->setting('ocs_write_browser_mode') !== 'all') {
            return $this->browserOcsWriteRoute();
        }
        return implode(',', $this->ocsWriteRollout->browserRoutes());
    }

    /** No diary data: check whether the rendered page still belongs to this session. */
    #[NoAdminRequired]
    #[NoCSRFRequired]
    #[UserRateLimit(limit: 120, period: 60)]
    public function sessionCheck(): JSONResponse {
        $uid = $this->userSession->getUser()?->getUID();
        $owner = $this->request->getHeader('X-KST-Page-Owner');
        $matches = $uid !== null && is_string($owner) && hash_equals(hash('sha256', $uid), $owner);
        $response = new JSONResponse($matches ? ['valid' => true] : ['error' => 'account_changed'], $matches ? 200 : 403);
        $response->addHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        return $response;
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function index(): TemplateResponse {
        Util::addStyle($this->appName, 'style');
        Util::addStyle($this->appName, 'emotion');
        Util::addScript($this->appName, 'backup-import');
        Util::addScript($this->appName, 'complete-backup');
        Util::addScript($this->appName, 'helpers');
        Util::addScript($this->appName, 'clinical-details');
        Util::addScript($this->appName, 'medication-analysis');
        Util::addScript($this->appName, 'medication-dose-suggestion');
        Util::addScript($this->appName, 'ocs-routes');
        Util::addScript($this->appName, 'ocs-transport');
        Util::addScript($this->appName, 'pwa-session');
        Util::addScript($this->appName, 'api-client');
        Util::addScript($this->appName, 'ocs-read-controls');
        Util::addScript($this->appName, 'garmin-analysis');
        Util::addScript($this->appName, 'pain-progression');
        Util::addScript($this->appName, 'pain-period-analysis');
        Util::addScript($this->appName, 'pain-period-view');
        Util::addScript($this->appName, 'attack-progress-validation');
        Util::addScript($this->appName, 'chart-renderers');
        Util::addScript($this->appName, 'attack-detail-renderers');
        Util::addScript($this->appName, 'save-coordinator');
        Util::addScript($this->appName, 'entry-drafts');
        Util::addScript($this->appName, 'read-task-coordinator');
        Util::addScript($this->appName, 'diary-read-model');
        Util::addScript($this->appName, 'medication-plans');
        Util::addScript($this->appName, 'daily-medication');
        Util::addScript($this->appName, 'day-view');
        Util::addScript($this->appName, 'calendar-renderers');
        Util::addScript($this->appName, 'analysis-details');
        Util::addScript($this->appName, 'pwa-install');
        Util::addScript($this->appName, 'calendar-dav');
        Util::addScript($this->appName, 'main');
        Util::addScript($this->appName, 'emotion');
        $response = new TemplateResponse($this->appName, 'main', [
            'appIconUrl' => $this->urlGenerator->imagePath($this->appName, 'app.svg'),
            'appVersion' => $this->packageVersion(),
            // Browser transport follows the admin settings and the package's write defaults.
            'ocsReadDefault' => $this->config->getAppValue($this->appName, 'ocs_read_default', 'no') === 'yes',
            // Exactly one administrator-selected route may use the browser OCS canary.
            // The server policy separately checks account, global switch and route list.
            'ocsWriteDefaultRoute' => $this->browserOcsWriteRoute(),
            'ocsWriteDefaultRoutes' => $this->browserOcsWriteRoutes(),
            'pageOwner' => hash('sha256', $this->userSession->getUser()?->getUID() ?? ''),
            'csvAttacksUrl' => $this->urlGenerator->linkToRoute('headache.export.csv', ['f' => 'attacks']),
            'calendarUrl' => $this->urlGenerator->linkToRoute('headache.calendar.calendar'),
            'csvDaysUrl' => $this->urlGenerator->linkToRoute('headache.export.csv', ['f' => 'days']),
        ]);
        $response->addHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        return $response;
    }
}
