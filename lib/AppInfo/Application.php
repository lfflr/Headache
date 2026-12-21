<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCA\Headache\AppInfo;

use OCA\Headache\Listener\UserDeletedListener;
use OCA\Headache\Middleware\PageOwnerMiddleware;
use OCP\AppFramework\App;
use OCP\AppFramework\Bootstrap\IBootContext;
use OCP\AppFramework\Bootstrap\IBootstrap;
use OCP\AppFramework\Bootstrap\IRegistrationContext;
use OCP\User\Events\UserDeletedEvent;

final class Application extends App implements IBootstrap {
    public const APP_ID = 'headache';

    public function __construct() { parent::__construct(self::APP_ID); }

    public function register(IRegistrationContext $context): void {
        $context->registerEventListener(UserDeletedEvent::class, UserDeletedListener::class);
        $context->registerMiddleware(PageOwnerMiddleware::class);
    }

    public function boot(IBootContext $context): void {}
}
