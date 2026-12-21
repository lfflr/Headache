<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
declare(strict_types=1);

require_once __DIR__.'/../lib/Service/CsvExportService.php';

use OCA\Headache\Service\CsvExportService;

function check(bool $condition, string $message): void {
    if (!$condition) throw new RuntimeException($message);
}
check(CsvExportService::render([], 'unknown') === null, 'Unknown CSV format must not export');
[$days, $daysName] = CsvExportService::render([
    'days' => ['2026-11-08' => [
        'mood' => 2, 'stress' => 8, 'fat' => 3,
        'parts' => [
            'm' => ['mood' => 4, 'stress' => 2],
            'a' => ['mood' => 2, 'stress' => 4],
        ],
        'note' => '=HYPERLINK("https://example.invalid")',
        'emo' => ['ok'], 'tag' => [],
    ]],
], 'days');
check($daysName === 'tage.csv', 'Day filename changed');
check(str_starts_with($days, "\xEF\xBB\xBF"), 'UTF-8 BOM lost');
$rows = array_map(static fn($line) => str_getcsv($line, ';', '"', ''), explode("\n", trim(substr($days, 3))));
check($rows[0][0] === 'date', 'Day CSV header changed');
check($rows[1][0] === '2026-11-08', 'Date missing');
check($rows[1][1] === '3' && $rows[1][2] === '3', 'Daily part averages changed');
check(str_starts_with($rows[1][10], "'=HYPERLINK"), 'CSV formula injection not escaped');

[$attacks, $attacksName] = CsvExportService::render([
    'attacks' => [[
        'id' => 'a-1', 'start' => '2026-11-08T10:30', 'hours' => 1.5,
        'pain' => 7, 'orte' => ['Stirn'], 'sym' => ['Licht'],
        'meds' => [['n' => 'Test', 'c' => 2, 'e' => 'g']],
        'onset' => ['Stress'], 'onsetNote' => '+SUM(1,2)',
    ]],
], 'attacks');
check($attacksName === 'attacken.csv', 'Attack filename changed');
$rows = array_map(static fn($line) => str_getcsv($line, ';', '"', ''), explode("\n", trim(substr($attacks, 3))));
check($rows[0][0] === 'id' && $rows[1][0] === 'a-1', 'Attack CSV structure changed');
check($rows[1][6] === 'Test~2~g', 'Medication encoding changed');
check($rows[1][8] === "'+SUM(1,2)", 'Attack CSV injection not escaped');
echo "CsvExportService: export, averages, BOM and injection checks passed\n";
[$timedCsv]=CsvExportService::render(['attacks'=>[['id'=>'timed','meds'=>[['n'=>'Test','c'=>2,'e'=>'','group'=>'triptan','intakes'=>[['at'=>'2026-11-15T23:30','e'=>'g'],['at'=>'2026-11-16T00:30','e'=>'s']]]]]]],'attacks');
$timedRows=array_map(static fn($line)=>str_getcsv($line,';','"',''),explode("\n",trim(substr($timedCsv,3))));
$intakeColumn=array_search('medication_intakes',$timedRows[0],true);
check($intakeColumn!==false,'Intake CSV column missing');
$decoded=json_decode($timedRows[1][$intakeColumn],true,512,JSON_THROW_ON_ERROR);
check($decoded[0]['intakes'][1]===['at'=>'2026-11-16T00:30','e'=>'s'],'Intake CSV roundtrip lost independent values');

check($decoded[0]['group']==='triptan','Medication class missing in CSV roundtrip');

$phase=[['phase'=>'aura','at'=>'2026-11-15T23:30','symptoms'=>['Sehstörungen']]];
[$clinicalCsv]=CsvExportService::render(['attacks'=>[['id'=>'clinical','phases'=>$phase,'functionalImpact'=>3]]],'attacks');
$clinicalRows=array_map(static fn($line)=>str_getcsv($line,';','"',''),explode("\n",trim(substr($clinicalCsv,3))));
check(json_decode($clinicalRows[1][array_search('attack_phases',$clinicalRows[0],true)],true)===$phase,'Phases missing in CSV');
check($clinicalRows[1][array_search('functional_impact',$clinicalRows[0],true)]==='3','Functional impact missing in CSV');

$daily = [['n'=>'Testpräparat','dose'=>'eigene Dosis','purpose'=>'prophylaxis']];
[$dailyCsv] = CsvExportService::render(['days'=>['2026-11-16'=>['dailyMedications'=>$daily]]], 'days');
$dailyRows = array_map(static fn($line)=>str_getcsv($line,';','"',''),explode("\n",trim(substr($dailyCsv,3))));
check($dailyRows[0][13]==='daily_medications','Daily medication column position preserved');
check(end($dailyRows[0])==='medication_plan_changes','Plan column appended');
check(json_decode($dailyRows[1][13],true)===$daily,'Daily medication CSV roundtrip failed');

$planRows=[['id'=>'test-plan','n'=>'Test','morning'=>'25 mg']];
[$planCsv]=CsvExportService::render(['days'=>['2026-11-16'=>['medicationPlanChanges'=>$planRows]]],'days');
$planLines=array_map(static fn($line)=>str_getcsv($line,';','"',''),explode("\n",trim(substr($planCsv,3))));
check(json_decode(end($planLines[1]),true)===$planRows,'Plan changes lost in CSV');
