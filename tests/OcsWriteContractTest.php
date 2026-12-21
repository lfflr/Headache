<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
$routes=(require __DIR__.'/../appinfo/routes.php')['ocs']??[];
$code=file_get_contents(__DIR__.'/../lib/Controller/OcsWriteController.php');
if (!is_string($code)||!str_contains($code,'extends OCSController')
 ||!str_contains($code,'new DataResponse(')||!str_contains($code,'getStatus()'))throw new RuntimeException('Invalid OCS writer');
if (str_contains($code,'NoCSRFRequired') && preg_match('/#\\[NoCSRFRequired\\]/',$code))
 throw new RuntimeException('CSRF bypass on OCS writer');
if (preg_match('/#\\[(?:PublicPage|CORS)\\]/',$code))throw new RuntimeException('Public or CORS write route');
$validator=file_get_contents(__DIR__.'/../lib/Service/OcsSessionCsrfValidator.php');
if (!is_string($validator)
 || !str_contains($code, 'private OcsSessionCsrfValidator $csrfValidator')
 || !str_contains($code, '$this->csrfValidator->isValid()')
 || !str_contains($code, "'invalid_csrf_token'")
 || !str_contains($validator, 'Server::get(CsrfTokenManager::class)')
 || !str_contains($validator, 'isTokenValid(new CsrfToken($raw))')
 || !str_contains($validator, "getHeader('requesttoken')")
 || !str_contains($validator, 'strlen($raw) > 4096')
 || !str_contains($validator, 'catch (\\Throwable $e)')
 || str_contains($validator, '->passesCSRFCheck(')) {
 throw new RuntimeException('OCS POST must explicitly validate the session token, fail closed and never rely on OCS bypass');
}

$expected=[
 'save'=>'diary->save()', 'saveEntry'=>'diary->saveEntry()',
 'savePreferences'=>'prefs->savePreferences()',
 'emotionCreate'=>'emotions->emotionCreate()',
 'emotionDelete'=>'emotions->emotionDelete()', 'emotionRestore'=>'emotions->emotionRestore()',
];
$expectedRates=['save'=>'30, period: 60','saveEntry'=>'120, period: 60',
 'savePreferences'=>'20, period: 60','emotionCreate'=>'10, period: 60',
 'emotionDelete'=>'30, period: 60','emotionRestore'=>'5, period: 300'];
$seen=[];
foreach($routes as $r){
 if(($r['verb']??'')!=='POST')continue;
 $name=$r['name']??'';
 if(!preg_match('/^ocsWrite#([a-zA-Z]+)$/D',$name,$m)
    ||!isset($expected[$m[1]])||isset($seen[$name]))throw new RuntimeException('Unsafe OCS write route '.$name);
 $seen[$name]=true;
 if(!str_starts_with($r['url']??'','/api/v1/'))throw new RuntimeException('Wrong OCS URL');
 $method=$m[1];$delegate='$this->'.$expected[$method];
 if(!str_contains($code,$delegate))throw new RuntimeException('Missing verified delegate '.$method);
 $guardPattern='/public function '.preg_quote($method,'/').'\\(\\): DataResponse \\{\\s*if \\(\\(\\$denied = \\$this->rejectInvalidCsrf\\(\\)\\) !== null\\) return \\$denied;/';
 if(!preg_match($guardPattern,$code))throw new RuntimeException('Missing fail-closed CSRF guard for '.$method);

 $pattern='/#\\[NoAdminRequired\\]\\s*'
  .(isset($expectedRates[$method])?'#\\[UserRateLimit\\(limit: '.preg_quote($expectedRates[$method],'/').'\\)\\]\\s*':'')
  .'public function '.preg_quote($method,'/').'\\(\\): DataResponse/';
 if(!preg_match($pattern,$code))throw new RuntimeException('Missing auth/rate limit for '.$method);
}
if(count($seen)!==6||count($expected)!==6)throw new RuntimeException('Expected six OCS write routes');
$legacy=(require __DIR__.'/../appinfo/routes.php')['routes']??[];
foreach ($expected as $method=>$delegate){
 $legacyNames=['save'=>'api#save','saveEntry'=>'api#saveEntry','savePreferences'=>'preferences#savePreferences',
 'emotionCreate'=>'emotion#emotionCreate',
 'emotionDelete'=>'emotion#emotionDelete','emotionRestore'=>'emotion#emotionRestore'];
 $found=false;foreach($legacy as $r)if(($r['name']??'')===$legacyNames[$method]&&($r['verb']??'')==='POST')$found=true;
 if(!$found)throw new RuntimeException('Legacy endpoint unexpectedly missing: '.$method);
}
echo "OcsWriteContractTest: six auth/CSRF-token-validated POST routes, delegated validations, rate limits and preserved legacy routes passed\n";
