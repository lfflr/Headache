<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCP {
    interface IDBConnection { public function getQueryBuilder(); }
}

namespace {
    require_once __DIR__.'/../lib/Service/NormalizedStore.php';

    final class BrokenConnection implements \OCP\IDBConnection {
        public int $calls = 0;
        public function getQueryBuilder() {
            $this->calls++;
            throw new \RuntimeException('sensitive database details');
        }
    }

    $connection = new BrokenConnection();
    $store = new \OCA\Headache\Service\NormalizedStore($connection);
    foreach ([1, 2] as $attempt) {
        try {
            $store->isAvailable();
            throw new \LogicException('Database failure was silently ignored');
        } catch (\RuntimeException $error) {
            if ($error->getMessage() !== 'normalized_storage_unavailable'
                || $error->getPrevious()?->getMessage() !== 'sensitive database details') {
                throw new \LogicException('Unexpected database failure handling');
            }
        }
    }
    if ($connection->calls !== 2) throw new \LogicException('Failure must not be cached as unavailable');
    echo "NormalizedStore: database failures fail closed and are retried\n";
}
