<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
namespace OCP\AppFramework { class Controller {} }
namespace OCP\AppFramework\Http {
    class JSONResponse {
        public function __construct(private mixed $data,private int $status=200) {}
        public function getData(): mixed {return $this->data;}
        public function getStatus(): int {return $this->status;}
    }
}
namespace {
    require_once __DIR__.'/../lib/Controller/EmotionController.php';
    $instance=(new \ReflectionClass(\OCA\Headache\Controller\EmotionController::class))->newInstanceWithoutConstructor();
    $method=new \ReflectionMethod($instance,'replayedEmotionCreate');
    $clean=['davor'=>'synthetic','situation'=>'','gedanken'=>'','verhalten'=>'','emotions'=>[['name'=>'ruhig','pct'=>45]]];
    $existing=['occurred_at'=>'2026-11-21T10:30:00Z','payload'=>json_encode($clean,JSON_THROW_ON_ERROR)];
    $id=str_repeat('a',32);
    $same=$method->invoke($instance,$existing,$clean,$id);
    if($same->getStatus()!==200 || $same->getData()['entry']['id']!==$id || $same->getData()['entry']['ts']!==$existing['occurred_at'])throw new \RuntimeException('replay failed');
    $parser=new \ReflectionMethod($instance,'parseEmotionLocalTime');
    foreach (['2024-01-21T11:30'=>'2024-01-21T10:30:00Z', '2024-07-21T11:30'=>'2024-07-21T09:30:00Z'] as $local=>$utc) {
        if ($parser->invoke($instance,$local)!==$utc) throw new \RuntimeException('Berlin time conversion failed');
    }
    foreach (['2024-02-30T12:00','2024-03-31T02:30','2126-01-01T12:00','2024-01-21T11:30:00Z',null] as $invalid) {
        if ($parser->invoke($instance,$invalid)!==null) throw new \RuntimeException('invalid local time accepted');
    }
    if ($method->invoke($instance,$existing,$clean,$id,$existing['occurred_at'])->getStatus()!==200) {
        throw new \RuntimeException('same selected time must replay');
    }
    if ($method->invoke($instance,$existing,$clean,$id,'2026-11-21T10:31:00Z')->getStatus()!==409) {
        throw new \RuntimeException('changed selected time must conflict');
    }
    $other=$clean;$other['emotions'][0]['pct']=46;
    $conflict=$method->invoke($instance,$existing,$other,$id);
    if($conflict->getStatus()!==409)throw new \RuntimeException('changed payload must conflict');
    $other=$clean;$other['emotions'][0]['pct']='45';
    if($method->invoke($instance,$existing,$other,$id)->getStatus()!==409)throw new \RuntimeException('loose comparison accepted string vs int');
    foreach([
        ['lib/Controller/EmotionController.php',['emotionCreate'=>10,'emotionDelete'=>30]],
        ['lib/Controller/PreferencesController.php',['savePreferences'=>20]],
        ['lib/Controller/OcsWriteController.php',['emotionCreate'=>10,'emotionDelete'=>30,'savePreferences'=>20]],
    ] as [$file,$methods]) {
        $src=file_get_contents(__DIR__.'/../'.$file);
        foreach($methods as $name=>$limit){
            if(!preg_match('/#\[UserRateLimit\(limit:\s*'.(int)$limit.',\s*period:\s*60\)\]\s*public function '.preg_quote($name,'/').'\(/',$src))throw new \RuntimeException($file.' missing limit for '.$name);
        }
    }
    foreach(['EmotionController.php'] as $file){
        $src=file_get_contents(__DIR__.'/../lib/Controller/'.$file);
        if(!str_contains($src,'=== $row[\'payload\']') && $file==='EmotionController.php')throw new \RuntimeException('loose emotion equality');
    }
    echo "EmotionReplaySafetyTest: deterministic replay, 409 on changed/type-mismatched payload and rate limit/restore contracts passed\n";
}
