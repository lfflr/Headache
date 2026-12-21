<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Service;

/** Normalized diary storage only; initializes a fresh per-user metadata row. */
final class JournalReader {
    public function __construct(private NormalizedStore $normalizedStore) {}

    public function read(string $uid): array {
        if (!$this->normalizedStore->isReady($uid)) {
            // New users start with normalized storage. Historical databases and
            // appdata files are never auto-imported or overwritten by a GET.
            $this->normalizedStore->initialize($uid);
        }
        return $this->normalizedStore->read($uid);
    }
}
