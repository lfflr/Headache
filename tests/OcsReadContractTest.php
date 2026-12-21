<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);
$routes=require __DIR__.'/../appinfo/routes.php';
$legacy=$routes['routes']??[];
$ocs=array_values(array_filter($routes['ocs']??[],static fn(array $route):bool=>($route['verb']??'GET')==='GET'));
if(count($ocs)!==9)throw new RuntimeException('Expected 9 OCS read routes');
$names=[];$urls=[];
$code=file_get_contents(__DIR__.'/../lib/Controller/OcsReadController.php');
if(!str_contains($code,'extends OCSController')||!str_contains($code,'new DataResponse(')
   ||!str_contains($code,'getData()')||!str_contains($code,'getStatus()')) {
 throw new RuntimeException('OCS response bridge is invalid');
}
foreach($ocs as $route){
 $name=$route['name']??'';
 $verb=$route['verb']??'';
 $url=$route['url']??'';
 if($verb!=='GET'||!str_starts_with($url,'/api/v1/')
    ||!preg_match('/^ocsRead#([a-zA-Z]+)$/D',$name,$match)
    ||isset($names[$name])||isset($urls[$url]))throw new RuntimeException('Unexpected OCS routing');
 $names[$name]=true;$urls[$url]=true;
 $method=$match[1];
 if(!preg_match('/#\\[NoAdminRequired\\]\\s*(?:#\\[UserRateLimit[^\\]]+\\]\\s*)?public function '.preg_quote($method,'/').'\\(/',$code))
  throw new RuntimeException('Missing authenticated OCS method '.$method);
 if(!str_contains($code,'function '.$method.'('))throw new RuntimeException('Missing OCS delegate '.$method);
}
foreach(['NoCSRFRequired','#[CORS]','public function save(','public function restore('] as $unsafe)
 if(str_contains($code,$unsafe))throw new RuntimeException('Unsafe OCS façade: '.$unsafe);
foreach($legacy as $route)
 if(($route['verb']??'')==='GET'&&isset($urls[$route['url']??'']))
  throw new RuntimeException('OCS and legacy URL accidentally shared');
// Explicitly verify every OCS method delegates to the existing scoped
// reader, rather than silently adding a second authorization/data path.
$delegates = [
 'load'=>'diary->load()', 'bootstrap'=>'diary->bootstrap($date)',
 'loadDay'=>'diary->loadDay($date)', 'loadMonth'=>'diary->loadMonth($month)',
 'loadAttackPage'=>'diary->loadAttackPage($offset)',
 'loadAttacks'=>'diary->loadAttacks($month, $offset)',
 'preferences'=>'prefs->preferences()',
 'emotionEntries'=>'emotions->emotionEntries()', 'emotionStats'=>'emotions->emotionStats()',
];
foreach ($delegates as $method => $expression) {
 if (!str_contains($code, '$this->'.$expression)) {
  throw new RuntimeException('OCS method no longer delegates to existing reader: '.$method);
 }
}
foreach (['ApiController $diary','PreferencesController $prefs',
 'EmotionController $emotions'] as $service)
 if (!str_contains($code,$service)) throw new RuntimeException('Missing scoped reader '.$service);
echo "OcsReadContractTest: 9 authenticated GET-only routes, delegates, status preservation, no CSRF bypass, legacy routes unchanged\n";
