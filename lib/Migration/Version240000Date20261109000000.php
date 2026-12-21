<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/** Current normalized schema. Safe on both fresh installs and upgraded 2.3.0 databases. */
final class Version240000Date20261109000000 extends SimpleMigrationStep {
    public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
        $schema = $schemaClosure();
        foreach (['hda_days' => 'entry_date', 'hda_garmin' => 'entry_date',
            'hda_legacy' => 'entry_month', 'hda_attacks' => 'attack_id'] as $name => $key) {
            if ($schema->hasTable($name)) continue;
            $table = $schema->createTable($name);
            $table->addColumn('uid', Types::STRING, ['length' => 255, 'notnull' => true]);
            $table->addColumn($key, Types::STRING, ['length' => $key === 'entry_month' ? 7 : ($key === 'attack_id' ? 80 : 10), 'notnull' => true]);
            if ($name === 'hda_attacks') {
                $table->addColumn('start_at', Types::STRING, ['length' => 16, 'notnull' => true]);
                $table->addIndex(['uid', 'start_at'], 'hda_attack_user_start');
            }
            $table->addColumn('payload', Types::TEXT, ['length' => 16777215, 'notnull' => true]);
            $table->setPrimaryKey(['uid', $key]);
        }

        if (!$schema->hasTable('hda_store_meta')) {
            $table = $schema->createTable('hda_store_meta');
            $table->addColumn('uid', Types::STRING, ['length' => 255, 'notnull' => true]);
            $table->addColumn('format_version', Types::INTEGER, ['notnull' => true]);
            $table->addColumn('revision', Types::INTEGER, ['notnull' => true, 'default' => 0]);
            $table->setPrimaryKey(['uid']);
        } else {
            $table = $schema->getTable('hda_store_meta');
            if (!$table->hasColumn('revision')) {
                $table->addColumn('revision', Types::INTEGER, ['notnull' => true, 'default' => 0]);
            }
        }

        if (!$schema->hasTable('hda_emotions')) {
            $table = $schema->createTable('hda_emotions');
            $table->addColumn('uid', Types::STRING, ['length' => 255, 'notnull' => true]);
            $table->addColumn('entry_id', Types::STRING, ['length' => 40, 'notnull' => true]);
            $table->addColumn('occurred_at', Types::STRING, ['length' => 25, 'notnull' => true]);
            $table->addColumn('payload', Types::TEXT, ['length' => 16777215, 'notnull' => true]);
            $table->setPrimaryKey(['uid', 'entry_id']);
            $table->addIndex(['uid', 'occurred_at'], 'hda_emotion_user_date');
        }
        // Historical hda_journal is intentionally neither created nor dropped.
        return $schema;
    }
}
