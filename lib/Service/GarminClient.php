<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Service;

use OCP\Http\Client\IClientService;

/** Single outbound Garmin HTTP implementation shared by browser and cron imports. */
final class GarminClient {
    private const ORIGIN = 'https://personal.connectapi.garmin.com';

    public function __construct(private IClientService $httpClientService) {}

    public function accessToken(string $key): string {
        $response = $this->httpClientService->newClient()->post(
            self::ORIGIN.'/personalapitoken-service/personal-api/personal-api-key/token',
            ['timeout' => 15, 'headers' => ['Authorization' => 'ApiKey '.$key]]
        );
        $token = trim((string)$response->getBody());
        if (!preg_match('/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/', $token)) {
            throw new \RuntimeException('invalid_garmin_token');
        }
        return $token;
    }

    public function get(string $path, string $token): array {
        // Only fixed API paths are permitted. Never accept user-supplied URLs.
        if (!preg_match('~^/(sleep-service/sleep/|usersummary-service/stats/stress/daily/|usersummary-service/v2/dailysummaries\?)~', $path)) {
            throw new \InvalidArgumentException('Unsupported Garmin endpoint');
        }
        $response = $this->httpClientService->newClient()->get(self::ORIGIN.$path, [
            'timeout' => 15,
            'headers' => ['Authorization' => 'Bearer '.$token, 'Accept' => 'application/json'],
        ]);
        $data = json_decode((string)$response->getBody(), true);
        return is_array($data) ? $data : [];
    }
}
