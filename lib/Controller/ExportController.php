<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Controller;

use OCA\Headache\Service\CsvExportService;
use OCA\Headache\Service\JournalReader;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\DataDisplayResponse;
use OCP\IRequest;
use OCP\IUserSession;

final class ExportController extends Controller {
    public function __construct(
        string $AppName,
        IRequest $request,
        private IUserSession $userSession,
        private JournalReader $journalReader,
    ) {
        parent::__construct($AppName, $request);
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    #[UserRateLimit(limit: 30, period: 60)]
    public function csv(string $f): DataDisplayResponse {
        // Reject unknown export formats before reading or migrating journal data.
        if (!in_array($f, ['attacks', 'days'], true)) {
            return new DataDisplayResponse('', 404);
        }
        $user = $this->userSession->getUser();
        if ($user === null) {
            return new DataDisplayResponse('', 401);
        }
        try {
            $data = $this->journalReader->read($user->getUID());
            $export = CsvExportService::render($data, $f);
        } catch (\Throwable $e) {
            // Never return a misleading empty backup on storage failure.
            return new DataDisplayResponse('', 503);
        }
        if ($export === null) {
            return new DataDisplayResponse('', 404);
        }
        [$csv, $filename] = $export;
        $response = new DataDisplayResponse($csv);
        $response->addHeader('Content-Type', 'text/csv; charset=utf-8');
        $response->addHeader('Content-Disposition', 'attachment; filename="'.$filename.'"');
        $response->addHeader('Cache-Control', 'no-store');
        return $response;
    }
}
