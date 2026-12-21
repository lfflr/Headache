<?php
/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
?>
<div id="app-content" class="kst-app" data-ocs-read-default="<?php p(!empty($_['ocsReadDefault']) ? 'yes' : 'no'); ?>" data-ocs-write-default-route="<?php p($_['ocsWriteDefaultRoute'] ?? ''); ?>" data-ocs-write-default-routes="<?php p($_['ocsWriteDefaultRoutes'] ?? ''); ?>" data-page-owner="<?php p($_['pageOwner']); ?>">
<div id="app-content-wrapper">

<main>
<h1 class="kst-brand"><img class="kst-brand-icon" src="<?php p($_['appIconUrl']); ?>" alt="" width="44" height="44">Headache</h1>

<div class="card" id="kst-session-notice" role="status" aria-live="polite" hidden>
<p data-session-state="checking" hidden><?php p($l->t('Anmeldung wird geprüft …')); ?></p>
<p data-session-state="offline" hidden><?php p($l->t('Keine Verbindung zum Server. Das Tagebuch benötigt eine Internetverbindung. Eingaben werden nicht automatisch erneut gesendet.')); ?></p>
<p data-session-state="locked" hidden><?php p($l->t('Die Anmeldung konnte nicht bestätigt werden. Bitte erneut anmelden oder die Seite neu laden. Nicht gespeicherte Eingaben können dabei verloren gehen.')); ?></p>
<button type="button" class="btn s" id="kst-session-retry"><?php p($l->t('Verbindung prüfen')); ?></button>
<button type="button" class="btn s" id="kst-session-reload"><?php p($l->t('Seite neu laden')); ?></button>
</div>
<div id="app" hidden>
<div class="tabs kst-sticky-tabs" role="tablist" aria-label="<?php p($l->t('Tagebuchbereiche')); ?>"><button type="button" role="tab" id="tab-h" aria-controls="t-h" aria-selected="true" tabindex="0" data-t="h" class="on"><?php p($l->t('Tag')); ?></button><button type="button" role="tab" id="tab-a" aria-controls="t-a" aria-selected="false" tabindex="-1" data-t="a"><?php p($l->t('Attacke')); ?></button><button type="button" role="tab" id="tab-s" aria-controls="t-s" aria-selected="false" tabindex="-1" data-t="s"><?php p($l->t('Auswertung')); ?></button><button type="button" role="tab" aria-controls="t-m" aria-selected="false" tabindex="-1" data-t="m" id="emotionTab" hidden><?php p($l->t('Emotion')); ?></button><button type="button" role="tab" id="tab-e" aria-controls="t-e" aria-selected="false" tabindex="-1" data-t="e" aria-label="<?php p($l->t('Einstellungen')); ?>" title="<?php p($l->t('Einstellungen')); ?>"><span aria-hidden="true">⚙</span></button></div>

<nav class="kst-quick-actions" aria-label="<?php p($l->t('Schnellerfassung')); ?>">
<button type="button" id="kst-quick-day" data-tone="h"><span aria-hidden="true">▦</span><?php p($l->t('Heute')); ?></button>
<button type="button" id="kst-quick-attack" data-tone="a"><span aria-hidden="true">ϟ</span><?php p($l->t('Attacke')); ?></button>
<button type="button" id="kst-quick-emotion" data-tone="m" hidden><span aria-hidden="true">♡</span><?php p($l->t('Emotion')); ?></button>
</nav>
<section role="tabpanel" aria-labelledby="tab-h" id="t-h" aria-hidden="false">
<div class="kst-day-fields">
<div class="card kst-date-card"><div class="kst-heading-field"><h2><label for="d"><?php p($l->t('Tag auswählen')); ?></label></h2><input type="date" id="d"></div>
<p class="mu" style="margin-bottom:0"><?php p($l->t('Heute wird automatisch geladen. Anderen Tag über das Datum oder den Kalender auswählen.')); ?></p><details class="kst-lock" id="dayLockNotice" hidden><summary title="<?php p($l->t('Dieser Eintrag liegt außerhalb der Bearbeitungsfrist und kann nur noch angesehen werden.')); ?>"><span aria-hidden="true">🔒</span> <?php p($l->t('Bearbeitung nicht mehr möglich – die Bearbeitungsfrist von drei Tagen ist abgelaufen.')); ?></summary><p><?php p($l->t('Dieser Eintrag liegt außerhalb der Bearbeitungsfrist und kann nur noch angesehen werden.')); ?></p></details></div>
<div class="card"><div class="kst-heading-field"><h2><label for="sleep"><?php p($l->t('Schlaf')); ?></label></h2><input id="sleep" inputmode="decimal" aria-label="<?php p($l->t('Schlaf letzte Nacht (Stunden, eigene Angabe)')); ?>" placeholder="<?php p($l->t('z. B. 6,5')); ?>"><span class="mu"><?php p($l->t('Stunden')); ?></span></div></div>
<div class="card kst-daily-medication"><details id="dailyMedicationDetails"><summary><h2><?php p($l->t('Prophylaxe & Dauermedikation')); ?></h2></summary>
<details id="medicationPlans"><summary><?php p($l->t('Wiederkehrende Pläne')); ?></summary>
<p class="mu"><?php p($l->t('Gültig ab dem gewählten Tag bis zur Änderung oder Beendigung. Ein Plan ist keine bestätigte Einnahme. Dosierung und Rhythmus nach eigener Verordnung eintragen.')); ?></p>
<div id="medicationPlanRows"></div><div class="kst-plan-form">
<label><?php p($l->t('Was / Präparat')); ?><input id="planName" maxlength="120"></label>
<label><?php p($l->t('Morgens (Dosis)')); ?><input id="plan-morning" maxlength="80" placeholder="z. B. 25 mg"></label>
<label><?php p($l->t('Mittags (Dosis)')); ?><input id="plan-noon" maxlength="80"></label>
<label><?php p($l->t('Abends (Dosis)')); ?><input id="plan-evening" maxlength="80"></label>
<label><?php p($l->t('Häufigkeit')); ?><select id="planFrequency"><option value="daily">Täglich</option><option value="weekly">Wöchentlich</option></select></label>
<label><?php p($l->t('Wochentage bei wöchentlich')); ?><input id="planWeekdays" placeholder="Mo, Do"></label>
<label><?php p($l->t('Zweck')); ?><select id="planPurpose"><option value="prophylaxis">Prophylaxe</option><option value="regular">Dauermedikation</option></select></label>
<button type="button" id="planSave">Plan speichern</button><button type="button" id="planCancel" hidden>Abbrechen</button></div><p id="planStatus" class="mu" role="status"></p>
<details><summary>Änderungsverlauf und Dosierungsänderungen</summary><div id="medicationPlanHistory"></div></details></details>
<details><summary>Einzelne tatsächliche Einnahmen</summary><p class="mu"><?php p($l->t('Tatsächlich an diesem Tag eingenommen. Akutmedikation unter Attacke erfassen.')); ?></p>
<div id="dailyMedicationRows"></div><div class="kst-daily-med-form">
<label><?php p($l->t('Präparat')); ?><input id="dailyMedicationName" maxlength="120" placeholder="<?php p($l->t('Name / Wirkstoff')); ?>"></label>
<label><?php p($l->t('Eingenommene Dosis (optional)')); ?><input id="dailyMedicationDose" maxlength="80" placeholder="<?php p($l->t('Eigene Angabe')); ?>"></label>
<label><?php p($l->t('Zweck')); ?><select id="dailyMedicationPurpose"><option value="prophylaxis"><?php p($l->t('Prophylaxe')); ?></option><option value="regular"><?php p($l->t('Dauermedikation')); ?></option></select></label>
<button type="button" id="dailyMedicationAdd"><?php p($l->t('Einnahme hinzufügen')); ?></button></div><p id="dailyMedicationStatus" class="mu" role="status"></p></details>
</details></div>
<div class="card"><h2><?php p($l->t('Stimmung & Emotionen')); ?></h2>
<div class="kst-wellbeing-row"><div class="kst-wellbeing-main" id="moods"></div><div class="kst-wellbeing-flags" id="wellbeingFlags"></div></div><p class="mu" id="overall-mood-label" aria-live="polite"></p>
<div id="emotionFields"><label><?php p($l->t('Gefühle (gesamter Tag)')); ?></label><div class="chips" id="c-emo"></div>
<div class="big"><label for="dailyStress"><?php p($l->t('Stress (gesamter Tag)')); ?></label><strong id="strv">–</strong></div>
<input type="range" id="dailyStress" class="kst-scale" min="0" max="10" step="1" aria-label="<?php p($l->t('Stress des gesamten Tages')); ?>"></div>
</div>
<div class="card"><h2><?php p($l->t('Tagesverlauf')); ?></h2>
<label><?php p($l->t('Faktoren des Tages')); ?></label><div class="chips" id="c-tag"></div>
<label for="mo"><?php p($l->t('Morgens')); ?></label><textarea id="mo" rows="1"></textarea>
<label for="mi"><?php p($l->t('Nachmittags')); ?></label><textarea id="mi" rows="1"></textarea>
<label for="ab"><?php p($l->t('Abends')); ?></label><textarea id="ab" rows="1"></textarea>
<label for="note"><?php p($l->t('Notizen')); ?></label><textarea id="note" rows="1"></textarea></div>
<div class="card" id="garminDayDetails" aria-live="polite"></div>
<div id="daySaveStatus" role="status"></div>
</div>
<aside class="card kst-calendar-side" aria-label="<?php p($l->t('Monatskalender')); ?>">
<h2><?php p($l->t('Monatskalender')); ?></h2>
<div class="kst-cal-head"><button type="button" id="cal-prev" aria-label="<?php p($l->t('Vorheriger Monat')); ?>">‹</button><strong id="cal-month" aria-live="polite"></strong><button type="button" id="cal-next" aria-label="<?php p($l->t('Nächster Monat')); ?>">›</button><button type="button" id="cal-today"><?php p($l->t('Heute')); ?></button></div>
<div class="kst-cal-weekdays" aria-hidden="true"><span>Mo</span><span>Di</span><span>Mi</span><span>Do</span><span>Fr</span><span>Sa</span><span>So</span></div>
<div id="cal-grid" class="kst-cal-grid" role="group" aria-label="<?php p($l->t('Kalender zur Tagesauswahl')); ?>"></div>
<div class="kst-cal-key"><span><i class="kst-cal-legend headache"></i> <?php p($l->t('Kopfschmerztag')); ?></span><span><i class="kst-cal-legend complaint"></i> <?php p($l->t('Diffus')); ?></span><span><i class="kst-cal-legend clear"></i> <?php p($l->t('Beschwerdefreier Eintrag')); ?></span><span><i class="kst-cal-legend empty"></i> <?php p($l->t('Kein Eintrag')); ?></span></div>
<p class="mu" style="margin:10px 0 0"><?php p($l->t('Tag auswählen, um die Tageswerte anzuzeigen.')); ?></p>
</aside>
</section>

<section role="tabpanel" aria-labelledby="tab-a" id="t-a" hidden aria-hidden="true">
<div class="kst-attack-fields">
<div class="card kst-attack-actions"><button class="btn s" id="newA" type="button"><?php p($l->t('Neue Attacke')); ?></button><button class="btn s" id="ongoingA" type="button" disabled><?php p($l->t('Laufende Attacke bearbeiten')); ?></button><button class="btn s kst-cancel-attack" id="cancelAttackTop" type="button" aria-label="<?php p($l->t('Attackenerfassung abbrechen')); ?>" hidden><span aria-hidden="true">✕</span></button></div>
<p id="attackCooldown" class="mu" hidden></p><p id="attackSaveNotice" class="kst-save-confirmation" role="status" aria-live="polite" hidden></p>
<div class="card" id="aform" hidden><h2 id="aTitle" tabindex="-1"><?php p($l->t('Neue Attacke')); ?></h2><details class="kst-lock" id="attackLockNotice" hidden><summary title="<?php p($l->t('Dieser Eintrag liegt außerhalb der Bearbeitungsfrist und kann nur noch angesehen werden.')); ?>"><span aria-hidden="true">🔒</span> <?php p($l->t('Bearbeitung nicht mehr möglich – die Bearbeitungsfrist von drei Tagen ist abgelaufen.')); ?></summary><p><?php p($l->t('Dieser Eintrag liegt außerhalb der Bearbeitungsfrist und kann nur noch angesehen werden.')); ?></p></details>
<label style="margin-top:0" for="st"><?php p($l->t('Beginn')); ?></label><input type="datetime-local" id="st">
<div class="big"><label for="hrs"><?php p($l->t('Dauer')); ?></label><b id="hrsv">1 Std.</b></div><input type="range" id="hrs" class="kst-scale" min="0.5" max="24" step="0.5" value="1">
<div class="big"><label for="pain" style="margin:10px 0 0"><?php p($l->t('Stärke')); ?></label><b id="painv">5</b></div><input type="range" id="pain" class="kst-scale" min="0" max="10" step="1" value="5">
<label><input type="checkbox" id="painUnknown"> <?php p($l->t('Schmerzstärke nicht erfasst')); ?></label>
<details class="kst-pain-progress" hidden><summary><?php p($l->t('Schmerzverlauf dokumentieren')); ?></summary><p class="mu"><?php p($l->t('Der erste Stärkewert gehört zum Beginn. Weitere Werte werden mit Datum und Uhrzeit gespeichert (maximal 200).')); ?></p><div class="kst-pain-progress-row"><div><label for="progressAt"><?php p($l->t('Datum und Uhrzeit')); ?></label><input type="datetime-local" id="progressAt"></div><div><label for="progressPain"><?php p($l->t('Schmerzstärke')); ?> · <output id="progressPainValue" for="progressPain">5</output>/10</label><input type="range" class="kst-scale" id="progressPain" min="0" max="10" step="1" value="5"></div></div><button type="button" class="btn s" id="progressAdd"><?php p($l->t('Schmerzwert hinzufügen')); ?></button><button type="button" class="btn s" id="progressSave"><?php p($l->t('Attacke speichern')); ?></button><div id="progressRows"></div></details><p class="mu" id="attackEndInfo"></p>
<label><?php p($l->t('Auftreten der Attacke')); ?></label><div class="chips" id="c-onset"></div>
<input id="onsetNote" aria-label="<?php p($l->t('Weiteres zum Auftreten (Freitext)')); ?>" placeholder="<?php p($l->t('Weiteres zum Auftreten (Freitext)')); ?>" style="margin-top:8px">
<label><?php p($l->t('Ort')); ?></label><div class="chips" id="c-orte"></div>
<label><?php p($l->t('Schmerzcharakter')); ?></label><div class="chips" id="c-characters"></div>
<label><?php p($l->t('Begleitsymptome')); ?></label><div class="chips" id="c-sym"></div>
<label><?php p($l->t('Medikamente')); ?></label><div class="chips" id="c-med"></div>
<div class="row" style="margin-top:8px"><div style="flex:3"><input id="medFree" aria-label="<?php p($l->t('Anderes Medikament, Dosis')); ?>" placeholder="<?php p($l->t('Anderes Medikament, Dosis')); ?>"></div><div style="flex:1"><button class="btn s" id="medAdd" type="button" style="margin:0;width:100%"><?php p($l->t('Hinzufügen')); ?></button></div></div>
<p class="mu"><?php p($l->t('Dosis und Einnahmeweg können aus dem letzten Eintrag vorbelegt sein. Prüfe, was du tatsächlich eingenommen hast. Die Vorbelegung ist keine Dosierungsempfehlung.')); ?></p>
<div id="medRows"></div>
<div id="impcard" class="kst-impact"><h2><?php p($l->t('Beeinträchtigungen')); ?></h2>
<input type="hidden" id="impD">
<div class="chips" id="functionalImpact" role="group" aria-label="<?php p($l->t('Alltagsbeeinträchtigung (optional)')); ?>"></div>
<div class="chips" id="c-imp" style="margin-top:8px"></div></div>
<div class="kst-attack-save kst-form-actions">
<button type="button" class="btn s" id="attackJump" data-kst-form-jump="aTitle" data-kst-form-end="c-imp" aria-label="<?php p($l->t('Im Formular nach unten scrollen')); ?>">↓</button>
<button class="btn s" id="cancelA" type="button"><?php p($l->t('Abbrechen')); ?></button>
<button class="btn" id="addA" type="button"><?php p($l->t('Speichern')); ?></button>
</div></div>
<h2 style="margin:4px 2px 8px"><?php p($l->t('Letzte Attacken')); ?></h2>
<div id="alist"></div>
<div class="row" id="pager" hidden style="align-items:center"><div><button class="btn s" id="pgPrev" style="width:100%;margin:0"><?php p($l->t('‹ Neuere')); ?></button></div><div class="mu" id="pgInfo" style="text-align:center"></div><div><button class="btn s" id="pgNext" style="width:100%;margin:0"><?php p($l->t('Ältere ›')); ?></button></div></div>
<p class="mu"><?php p($l->t('Attacken sind bis einschließlich drei Kalendertage nach ihrem Beginn bearbeitbar und löschbar. Danach sind sie dauerhaft gesperrt.')); ?></p>
</div>
<aside class="card kst-calendar-side" aria-label="<?php p($l->t('Monatskalender Attacken')); ?>">
<h2><?php p($l->t('Monatskalender')); ?></h2>
<div class="kst-cal-head"><button type="button" id="cal-prev-a" aria-label="<?php p($l->t('Vorheriger Monat')); ?>">‹</button><strong id="cal-month-a" aria-live="polite"></strong><button type="button" id="cal-next-a" aria-label="<?php p($l->t('Nächster Monat')); ?>">›</button><button type="button" id="cal-today-a"><?php p($l->t('Heute')); ?></button></div>
<div class="kst-cal-weekdays" aria-hidden="true"><span>Mo</span><span>Di</span><span>Mi</span><span>Do</span><span>Fr</span><span>Sa</span><span>So</span></div>
<div id="cal-grid-a" class="kst-cal-grid" role="group" aria-label="<?php p($l->t('Kalender zur Attackenauswahl')); ?>"></div>
<div class="kst-cal-key"><span><i class="kst-cal-legend headache"></i> <?php p($l->t('Kopfschmerztag')); ?></span><span><i class="kst-cal-legend complaint"></i> <?php p($l->t('Diffus')); ?></span><span><i class="kst-cal-legend clear"></i> <?php p($l->t('Beschwerdefreier Eintrag')); ?></span><span><i class="kst-cal-legend empty"></i> <?php p($l->t('Kein Eintrag')); ?></span></div>
<p class="mu" style="margin:10px 0 0"><?php p($l->t('Datum auswählen, um eine vorhandene Attacke anzuzeigen oder eine weitere Attacke einzutragen.')); ?></p>
</aside>
</section>

<section role="tabpanel" aria-labelledby="emotionTab" id="t-m" hidden aria-hidden="true"><div class="card kst-emotion-app kst-emotion-entry" aria-labelledby="em-entry-title">
<h2 id="em-entry-title" tabindex="-1"><?php p($l->t('Emotionstagebuch')); ?></h2>
<p id="em-saved" class="kst-emotion-saved" role="status" aria-live="polite"></p><button type="button" class="btn" id="em-new" aria-controls="em-form" aria-expanded="false"><?php p($l->t('Neuer Eintrag')); ?></button><div id="em-form" hidden><p class="mu"><?php p($l->t('Beschreibe eine Situation und wähle deine Emotionen mit ihrer Intensität aus. Diese Einträge sind unabhängig vom Tagesbefinden.')); ?></p>
<div id="em-edit-time"><label for="em-time"><?php p($l->t('Datum und Uhrzeit (Berlin)')); ?></label><input id="em-time" type="datetime-local" required></div>
<div class="kst-emotion-fields"><div><label for="em-before"><?php p($l->t('Was war davor?')); ?></label><textarea id="em-before" rows="2" maxlength="500" placeholder="<?php p($l->t('Befindlichkeit davor, z. B. müde, gestresst')); ?>"></textarea></div><div><label for="em-situation"><?php p($l->t('Situation')); ?></label><textarea id="em-situation" rows="2" maxlength="500" placeholder="<?php p($l->t('Ort, Personen, Anlass')); ?>"></textarea></div><div><label for="em-thoughts"><?php p($l->t('Gedanken')); ?></label><textarea id="em-thoughts" rows="2" maxlength="500" placeholder="<?php p($l->t('Gedanken zur Situation')); ?>"></textarea></div><div><label for="em-behavior"><?php p($l->t('Verhalten')); ?></label><textarea id="em-behavior" rows="2" maxlength="500" placeholder="<?php p($l->t('Was hast du konkret getan?')); ?>"></textarea></div></div>
<label class="kst-emotion-toggle"><input type="checkbox" id="em-thought-toggle"> <?php p($l->t('Typische Gedanken zu den Emotionen anzeigen')); ?></label>
<div id="em-categories" class="kst-emotion-categories"></div><div id="em-groups"></div>
<div class="kst-emotion-selection"><div class="big"><strong><?php p($l->t('Ausgewählte Emotionen')); ?></strong><button type="button" class="btn s" id="em-reset"><?php p($l->t('Zurücksetzen')); ?></button></div><div id="em-selected"><p class="mu"><?php p($l->t('Noch nichts ausgewählt.')); ?></p></div></div><div id="em-form-end" class="kst-emotion-save kst-form-actions">
<button type="button" class="btn s" id="em-jump" data-kst-form-jump="em-entry-title" data-kst-form-end="em-selected" aria-label="<?php p($l->t('Im Formular nach unten scrollen')); ?>">↓</button>
<button type="button" class="btn s" id="em-cancel" hidden><?php p($l->t('Abbrechen')); ?></button>
<button type="button" class="btn" id="em-save"><?php p($l->t('Speichern')); ?></button>
<p class="mu" id="em-status" role="status" aria-live="polite"></p></div></div>
</div><div class="card kst-emotion-app kst-emotion-report" aria-labelledby="em-report-title">
<h2 id="em-report-title"><?php p($l->t('Auswertung und Export')); ?></h2>
<p id="em-report-status" class="mu" role="status" aria-live="polite"></p>
<div class="kst-emotion-actions kst-transfer-compact"><button type="button" class="btn s" id="em-export-csv"><?php p($l->t('CSV exportieren')); ?></button><button type="button" class="btn s" id="em-export-pdf"><?php p($l->t('Ausgewählten Zeitraum als PDF drucken')); ?></button></div>
<div class="kst-emotion-pdf-range"><div class="kst-emotion-pdf-dates"><label for="em-pdf-from"><?php p($l->t('PDF von')); ?></label><input id="em-pdf-from" type="date"><label for="em-pdf-to"><?php p($l->t('bis')); ?></label><input id="em-pdf-to" type="date"></div><span class="mu"><?php p($l->t('Leer lassen, um den Zeitraum der Auswertung zu verwenden.')); ?></span></div>
<div class="kst-emotion-filter"><label for="em-period"><?php p($l->t('Zeitraum')); ?></label><select id="em-period"><option value="14" selected><?php p($l->t('14 Tage')); ?></option><option value="30"><?php p($l->t('30 Tage')); ?></option><option value="90"><?php p($l->t('90 Tage')); ?></option><option value="180"><?php p($l->t('180 Tage')); ?></option><option value="365"><?php p($l->t('365 Tage')); ?></option><option value="all"><?php p($l->t('Gesamte Historie')); ?></option></select><span id="em-performance" class="mu" role="status" aria-live="polite"></span></div>
<details class="kst-emotion-detail" open><summary id="em-history-label"><?php p($l->t('Tabellarische Auswertung')); ?></summary><div id="em-history"></div><button class="btn s" type="button" id="em-more" hidden><?php p($l->t('Weitere 30 Einträge laden')); ?></button></details><details id="em-stats-detail" class="kst-emotion-detail"><summary><?php p($l->t('Emotionshäufigkeiten')); ?></summary><div id="em-stats"></div></details>
<dialog id="em-view" class="card kst-emotion-view" aria-labelledby="em-view-title">
<h2 id="em-view-title"><?php p($l->t('Emotionseintrag ansehen')); ?></h2>
<dl id="em-view-content"></dl>
<form method="dialog"><button class="btn s"><?php p($l->t('Schließen')); ?></button></form>
</dialog>
</div></section>

<section role="tabpanel" aria-labelledby="tab-s" id="t-s" hidden aria-hidden="true">
<div class="card" id="flt"><h2><?php p($l->t('Filter')); ?></h2><div class="chips" id="f-range"></div>
<div class="row" id="f-custom" hidden><div><label for="f-from"><?php p($l->t('Von')); ?></label><input type="date" id="f-from"></div><div><label for="f-to"><?php p($l->t('Bis')); ?></label><input type="date" id="f-to"></div></div>
<div class="row"><div><label for="f-unit"><?php p($l->t('Gruppierung')); ?></label><select id="f-unit"><option value="auto"><?php p($l->t('Automatisch')); ?></option><option value="w"><?php p($l->t('Wochen')); ?></option><option value="m"><?php p($l->t('Monate')); ?></option></select></div><div><label for="f-min"><?php p($l->t('Stärke')); ?></label><select id="f-min"></select></div></div>
<div class="row"><div><label for="f-med"><?php p($l->t('Medikament')); ?></label><select id="f-med"></select></div><div><label for="f-sym"><?php p($l->t('Begleitsymptom')); ?></label><select id="f-sym"></select></div></div>
<label for="f-fac"><?php p($l->t('Nur Tage mit Gefühl/Faktor')); ?></label><select id="f-fac"></select>
<label><input type="checkbox" id="f-hide-runalyze-history"> <?php p($l->t('Historische RUNALYZE-Attacken ausblenden')); ?></label>
<button class="btn s" id="f-reset"><?php p($l->t('Zurücksetzen')); ?></button><button class="btn s" type="button" id="printFilteredStats"><?php p($l->t('Gefilterte Auswertung als PDF drucken')); ?></button></div>
<div id="stats"></div>
</section>


<section role="tabpanel" aria-labelledby="tab-e" id="t-e" hidden aria-hidden="true" aria-label="<?php p($l->t('Einstellungen')); ?>">
<h2><?php p($l->t('Einstellungen')); ?></h2>
<div class="card"><h2><?php p($l->t('Optionale Funktionen')); ?></h2><label class="kst-setting-toggle" for="emotionTabEnabled"><input type="checkbox" id="emotionTabEnabled"> <?php p($l->t('Emotionstagebuch aktivieren')); ?></label><p class="mu"><?php p($l->t('Aktiviert die zusätzliche Funktion „Emotion“ mit eigenständigen Situationseinträgen, Gedanken, Verhalten und differenzierter Emotionsauswahl. Die tägliche Gefühls- und Stressabfrage bleibt unter „Tag“. Beim Deaktivieren bleiben gespeicherte Emotionseinträge erhalten.')); ?></p></div>
<div class="card kst-transfer-card"><h2><?php p($l->t('Export und Import')); ?></h2><h3 class="kst-transfer-heading"><?php p($l->t('Exportieren')); ?></h3><button class="btn s" id="exp" style="margin-top:0"><?php p($l->t('Text kopieren')); ?></button><div class="row kst-pdf-range"><div><label for="pdf-from"><?php p($l->t('PDF-Auswertung von')); ?></label><input type="date" id="pdf-from"></div><div><label for="pdf-to"><?php p($l->t('Bis')); ?></label><input type="date" id="pdf-to"></div></div><button class="btn s" id="printDay" type="button"><?php p($l->t('Auswertung für Zeitraum drucken / als PDF')); ?></button><button type="button" class="btn s" data-kst-export-url="<?php p($_['csvAttacksUrl']); ?>" data-filename="headache-attacken.csv"><?php p($l->t('Attacken (CSV)')); ?></button><button type="button" class="btn s" data-kst-export-url="<?php p($_['csvDaysUrl']); ?>" data-filename="headache-tage.csv"><?php p($l->t('Tage (CSV)')); ?></button><button type="button" class="btn s" data-kst-export-url="<?php p($_['calendarUrl']); ?>" data-filename="headache.ics"><?php p($l->t('Kalender (.ics)')); ?></button><p class="mu"><?php p($l->t('Der Kalenderexport enthält Kopfschmerzattacken mit Medikamenten, Symptomen und Notizen. Sie beginnen zur gespeicherten Uhrzeit und haben die erfasste Dauer; historische Attacken ohne Uhrzeit verwenden 05:00 Uhr als gekennzeichneten Platzhalter. Der ICS-Download ist ein einmaliger Import.')); ?></p><button type="button" class="btn s" id="backupAllJson"><?php p($l->t('Gebündelte Sicherung: Tagebuch, Garmin und Emotionen (JSON)')); ?></button><p class="mu"><?php p($l->t('Enthält sensible Gesundheitsdaten. Enthält Tagebuch, Garmin und Emotionseinträge. Wiederherstellung erfolgt abschnittsweise und ist nicht über alle Bereiche atomar; bei Fehlern bleiben bereits importierte Bereiche erhalten.')); ?></p><button class="btn s" id="backupJson"><?php p($l->t('JSON-Sicherung herunterladen')); ?></button><h3 class="kst-transfer-heading"><?php p($l->t('Importieren')); ?></h3><button type="button" class="btn s" id="restoreAllJson"><?php p($l->t('Gebündelte Sicherung wiederherstellen (JSON)')); ?></button><input type="file" id="restoreAllFile" accept=".json,application/json" hidden><p id="restoreAllStatus" role="status" class="mu"></p><button class="btn s" id="impBtn"><?php p($l->t('Daten importieren (JSON)')); ?></button><input type="file" id="impFile" accept=".json,application/json" hidden></div>
<div class="card kst-garmin"><h2>Garmin Connect</h2><p class="mu"><?php p($l->t('Nur für eigene Daten. Mit dem Verbinden erlaubst du dem Server, täglich Daten von Garmin abzurufen. Garmin erhält dabei die Server-IP und die angefragten Zeiträume. Trennen löscht den hinterlegten Schlüssel, importierte Werte bleiben erhalten. Der persönliche API-Schlüssel wird verschlüsselt und nur für dein Nextcloud-Konto gespeichert.')); ?></p><label for="garminKey"><?php p($l->t('Persönlicher Garmin-API-Schlüssel')); ?></label><input id="garminKey" disabled type="password" autocomplete="off" placeholder="<?php p($l->t('Schlüssel einmalig eingeben')); ?>"><div class="row"><button class="btn s" type="button" id="garminConnect" disabled><?php p($l->t('Schlüssel speichern')); ?></button><button class="btn s" type="button" id="garminDisconnect"><?php p($l->t('Verbindung entfernen')); ?></button></div><p class="mu" id="garminStatus" role="status" aria-live="polite"><?php p($l->t('Garmin-Verbindung wird geprüft …')); ?></p><p class="mu" id="garminLastSync" role="status" aria-live="polite"><?php p($l->t('Letzte erfolgreiche Synchronisation wird geprüft …')); ?></p><p class="mu" id="garminAutoStatus" role="status" aria-live="polite"><?php p($l->t('Automatischen Import prüfen …')); ?></p><button class="btn s" type="button" id="garminFetch"><?php p($l->t('Garmin-Daten für den gewählten Tag abrufen')); ?></button><h3><?php p($l->t('Historische Garmin-Daten')); ?></h3><p class="mu"><?php p($l->t('Schlaf, Schlafphasen, Stressgruppen mit Zeitanteilen, Ruhepuls, Schritte sowie moderate und intensive Minuten für einen Zeitraum importieren. Für ältere Einträge den gewünschten Zeitraum erneut abrufen; fehlende Details werden nicht aus Mittelwerten geschätzt. Die Daten bleiben unabhängig von den Tagebucheinträgen.')); ?></p><div class="row"><div><label for="garminFrom"><?php p($l->t('Von')); ?></label><input type="date" id="garminFrom"></div><div><label for="garminTo"><?php p($l->t('Bis')); ?></label><input type="date" id="garminTo"></div></div><button class="btn s" type="button" id="garminHistoryFetch" disabled><?php p($l->t('Historie importieren')); ?></button><p class="mu" id="garminHistoryStatus" role="status" aria-live="polite"></p><details id="garminSettingsValues" class="kst-relations"><summary><?php p($l->t('Messdaten des gewählten Tages: Schlaf, Stress und Aktivität')); ?></summary><div class="row"><div><label for="garminSleep"><?php p($l->t('Schlafdauer Garmin (Stunden)')); ?></label><input id="garminSleep" inputmode="decimal" placeholder="<?php p($l->t('Noch keine Garmin-Daten')); ?>"></div><div><label for="garminStress"><?php p($l->t('Garmin-Stress (0–100)')); ?></label><input id="garminStress" type="number" min="0" max="100" step="1" placeholder="<?php p($l->t('Noch keine Garmin-Daten')); ?>"></div></div><div class="row"><div><label for="garminRestingHr"><?php p($l->t('Garmin-Ruhepuls (Schläge/min)')); ?></label><input id="garminRestingHr" type="number" min="25" max="240" step="1" placeholder="<?php p($l->t('Noch keine Garmin-Daten')); ?>"></div></div><p class="mu" id="garminCompare"></p><div id="garminImportedDetails"></div></details></div>
<div class="card" id="caldavSync"><h2><?php p($l->t('Direkte Nextcloud-Kalendersynchronisierung')); ?></h2>
<p class="mu"><?php p($l->t('Nur Attacken werden synchronisiert. Die Terminbeschreibung enthält Gesundheitsdaten wie Medikamente, Symptome und Notizen. Verwende einen eigenen, nicht freigegebenen Kalender. Bereits von dieser App angelegte Tages-Kalendertermine werden beim nächsten vollständigen Sync entfernt; eigene Kalendertermine bleiben unberührt.')); ?></p>
<label for="syncCalendar"><?php p($l->t('Zielkalender (eigener Kalender)')); ?></label><select id="syncCalendar" disabled><option value=""><?php p($l->t('Kalender werden geladen …')); ?></option></select>
<p class="mu"><?php p($l->t('Empfehlung: Im Nextcloud-Kalender vorher einen eigenen Kalender „Headache“ erstellen. Die App verwendet ausschließlich einen von dir ausgewählten Kalender. Bereits manuell importierte Termine können sonst doppelt erscheinen.')); ?></p>
<button class="btn s" id="syncEnable" type="button" disabled><?php p($l->t('Kalender verbinden und synchronisieren')); ?></button>
<button class="btn s" id="syncNow" type="button" hidden><?php p($l->t('Jetzt synchronisieren (auch Historie)')); ?></button>
<button class="btn s" id="syncDisable" type="button" hidden><?php p($l->t('Synchronisierung deaktivieren')); ?></button>
<p class="mu" id="syncStatus" role="status" aria-live="polite"><?php p($l->t('Noch nicht eingerichtet.')); ?></p>
<p class="mu"><?php p($l->t('Nach Aktivierung werden Änderungen beim Speichern aus dem geöffneten Tagebuch an den Kalender übertragen. Bei deaktivierter Synchronisierung bleibt der Kalender unverändert. Keine Zwei-Wege-Synchronisierung: Änderungen im Kalender werden nicht ins Tagebuch zurückgeschrieben.')); ?></p>
</div>
<details class="card" id="ocsReadPreviewPanel">
<summary><?php p($l->t('Technische Vorschau: OCS-Leseschnittstelle')); ?></summary>
<p class="mu"><?php p($l->t('Auf Nextcloud 35 kann die Administration OCS-Lesen nach der Freigabe zentral aktivieren. Ohne Freigabe bleibt die bisherige API aktiv. Die Auswahl auf dieser Seite wird nicht gespeichert.')); ?></p>
<label class="kst-setting-toggle" for="ocsReadPreview"><input type="checkbox" id="ocsReadPreview"> <?php p($l->t('OCS-Lesezugriffe für diese Seite verwenden')); ?></label>
<p class="mu" id="ocsReadPreviewStatus" role="status" aria-live="polite"><?php p($l->t('Legacy-API aktiv. Die OCS-Lesevorschau ist ausgeschaltet.')); ?></p>
<button type="button" class="btn s" id="ocsReadProbe" disabled><?php p($l->t('OCS-Leseverbindung prüfen')); ?></button><p class="mu" id="ocsReadProbeStatus" role="status" aria-live="polite"></p>
<p class="mu"><?php p($l->t('Nur die geprüften Lesewege werden umgestellt. Speichern, Kalender und Garmin bleiben unverändert. Ein Neuladen stellt die vom Administrator vorgegebene Einstellung wieder her.')); ?></p>
</details>
<div class="card" id="kst-pwa-install">
<h2><?php p($l->t('Als App installieren')); ?></h2>
<p data-pwa-installed hidden><?php p($l->t('Das Tagebuch läuft bereits in einem eigenen App-Fenster.')); ?></p>
<div data-pwa-manual>
<p><?php p($l->t('iPhone/iPad: In Safari über Teilen und Zum Home-Bildschirm hinzufügen. Android/Desktop: Im Browsermenü App installieren oder Zum Startbildschirm hinzufügen wählen, sofern angeboten.')); ?></p>
</div>
<button type="button" id="kst-pwa-install-button" class="btn s" hidden><?php p($l->t('App installieren')); ?></button>
<p class="mu"><?php p($l->t('Die App verwendet deine Nextcloud-Anmeldung. Eine Internetverbindung ist erforderlich.')); ?></p>
</div>
<p><a href="https://github.com/lfflr/Headache" target="_blank" rel="noopener noreferrer">Headache · Quellcode (AGPL-3.0-or-later)</a></p>
<p class="kst-app-version"><?php p($l->t('Headache · Version %s', [$_['appVersion']])); ?></p>
</section>

<p class="mu"><?php p($l->t('Gesundheitsdaten liegen auf deinem Nextcloud-Server. Serveradministratoren können technisch darauf zugreifen. Exporte und freigegebene Kalender können diese Daten weitergeben. Das Tagebuch ersetzt keine ärztliche Beratung.')); ?></p>
<span class="mu" id="sv" role="status" aria-live="polite" aria-atomic="true"></span><button type="button" class="btn s" id="kst-retry-save" hidden><?php p($l->t('Speichern erneut versuchen')); ?></button>
<div id="rejectedNotice" role="alert" hidden><?php p($l->t('Abgelehnte Eingaben (Sperre oder Speicherkonflikt) wurden nicht gespeichert. Entwürfe bleiben nur in diesem Tab erhalten und fehlen in normalen Sicherungen. Bitte vor dem Verlassen herunterladen. Die Entwurfsdatei dient zum Nachlesen und kann nicht als normale Sicherung importiert werden.')); ?> <button type="button" class="btn s" id="downloadRejected"><?php p($l->t('Ungespeicherte Entwürfe herunterladen')); ?></button></div>
</div>
</main>
<div class="toast" id="toast"></div>



</div>
</div>
