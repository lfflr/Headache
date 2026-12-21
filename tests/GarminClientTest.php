<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCP\Http\Client {
    interface IClientService {
        public function newClient();
    }
}

namespace {
    require_once __DIR__.'/../lib/Service/GarminClient.php';

    final class GarminFakeResponse {
        public function __construct(private string $body) {}
        public function getBody(): string { return $this->body; }
    }
    final class GarminFakeHttp {
        public array $calls = [];
        public string $response = '';
        public function post(string $url, array $options): GarminFakeResponse {
            $this->calls[] = ['POST', $url, $options];
            return new GarminFakeResponse($this->response);
        }
        public function get(string $url, array $options): GarminFakeResponse {
            $this->calls[] = ['GET', $url, $options];
            return new GarminFakeResponse($this->response);
        }
    }
    final class GarminFakeClientService implements \OCP\Http\Client\IClientService {
        public function __construct(public GarminFakeHttp $fake) {}
        public function newClient(): GarminFakeHttp { return $this->fake; }
    }
    function ensure(bool $ok, string $case): void {
        if (!$ok) throw new \RuntimeException($case);
    }

    $http = new GarminFakeHttp();
    $client = new \OCA\Headache\Service\GarminClient(new GarminFakeClientService($http));

    $http->response = 'header.payload.signature';
    ensure($client->accessToken('fake-key') === 'header.payload.signature', 'Valid token rejected');
    [$method, $url, $options] = $http->calls[0];
    ensure($method === 'POST' && str_starts_with($url, 'https://personal.connectapi.garmin.com/'), 'Wrong token endpoint');
    ensure(($options['headers']['Authorization'] ?? null) === 'ApiKey fake-key', 'Token authorization missing');
    ensure(($options['timeout'] ?? null) === 15, 'Token timeout changed');

    $http->response = "{\"results\":[{\"calendarDate\":\"2026-11-08\"}]}";
    $result = $client->get('/sleep-service/sleep/dailySleep?date=2026-11-08', 'fake.token.value');
    ensure(($result['results'][0]['calendarDate'] ?? null) === '2026-11-08', 'JSON response parsing failed');
    [$method, $url, $options] = $http->calls[1];
    ensure($method === 'GET' && ($options['headers']['Authorization'] ?? null) === 'Bearer fake.token.value', 'Bearer authorization missing');
    ensure(($options['timeout'] ?? null) === 15, 'GET timeout changed');

    $callCount = count($http->calls);
    foreach (['https://example.invalid/steal', '/other-service/path', '//evil.invalid'] as $bad) {
        try {
            $client->get($bad, 'fake.token.value');
            throw new \RuntimeException('Unsafe endpoint accepted: '.$bad);
        } catch (\InvalidArgumentException $expected) {}
    }
    ensure(count($http->calls) === $callCount, 'Unsafe URL generated an HTTP call');

    $http->response = 'not-json';
    ensure($client->get('/usersummary-service/stats/stress/daily/2026-11-08/2026-11-08', 'fake.token.value') === [], 'Invalid JSON not handled');
    $http->response = '<html>error</html>';
    try {
        $client->accessToken('fake-key');
        throw new \RuntimeException('Invalid token accepted');
    } catch (\RuntimeException $expected) {
        ensure($expected->getMessage() === 'invalid_garmin_token', 'Unexpected token error');
    }
    echo "GarminClient: request, parsing, URL allowlist and invalid-token checks passed\n";
}
