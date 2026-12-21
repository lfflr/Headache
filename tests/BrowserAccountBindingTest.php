<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

namespace OCP {
    interface IRequest { public function getHeader(string $name): string; }
    interface IUserSession { public function getUser(): ?object; }
}
namespace OCP\AppFramework {
    class Controller { protected \OCP\IRequest $request; }
}
namespace OCP\AppFramework\Http {
    class JSONResponse {
        private array $headers=[];
        public function __construct(private mixed $data, private int $status=200) {}
        public function addHeader(string $name,string $value): void {$this->headers[$name]=$value;}
        public function getStatus(): int {return $this->status;}
        public function getData(): mixed {return $this->data;}
        public function getHeader(string $name): ?string {return $this->headers[$name]??null;}
    }
}
namespace {
    require_once __DIR__.'/../lib/Controller/ApiController.php';
    require_once __DIR__.'/../lib/Controller/EmotionController.php';
    require_once __DIR__.'/../lib/Controller/PreferencesController.php';
    $session=new class implements \OCP\IUserSession {
        public function getUser(): ?object {return new class {
            public function getUID(): string {return 'hda_test_b';}
        };}
    };
    foreach ([
        [\OCA\Headache\Controller\ApiController::class,['save','saveEntry']],
        [\OCA\Headache\Controller\EmotionController::class,['emotionCreate','emotionDelete']],
        [\OCA\Headache\Controller\PreferencesController::class,['savePreferences']],
    ] as [$controllerClass,$methods]) {
        foreach ([hash('sha256','hda_test_a'),'',str_repeat('x',64)] as $staleOwner) {
            $instance=(new \ReflectionClass($controllerClass))->newInstanceWithoutConstructor();
            $request=new class($staleOwner) implements \OCP\IRequest {
                public function __construct(private string $owner) {}
                public function getHeader(string $name): string {
                    if ($name!=='X-KST-Page-Owner') throw new \RuntimeException('unexpected header');
                    return $this->owner;
                }
            };
            (new \ReflectionProperty(\OCP\AppFramework\Controller::class,'request'))->setValue($instance,$request);
            (new \ReflectionProperty($controllerClass,'userSession'))->setValue($instance,$session);
            foreach ($methods as $method) {
                $result=$instance->$method();
                if ($result->getStatus()!==403 || $result->getData()['error']!=='account_changed'
                    || $result->getHeader('Cache-Control')!=='no-store') {
                    throw new \RuntimeException($controllerClass.'::'.$method.' failed stale-page rejection');
                }
            }
        }
        $instance=(new \ReflectionClass($controllerClass))->newInstanceWithoutConstructor();
        $request=new class implements \OCP\IRequest {
            public function getHeader(string $name): string {return hash('sha256','hda_test_b');}
        };
        (new \ReflectionProperty(\OCP\AppFramework\Controller::class,'request'))->setValue($instance,$request);
        (new \ReflectionProperty($controllerClass,'userSession'))->setValue($instance,$session);
        $guard=new \ReflectionMethod($controllerClass,'rejectStalePageOwner');
        if ($guard->invoke($instance)!==null) throw new \RuntimeException($controllerClass.' rejected matching owner');
    }
    echo "BrowserAccountBindingTest: 5 write methods reject stale/missing/malformed owner and allow matching owner\n";
}
