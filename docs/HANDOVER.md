# Headache · Übergabe vom 21.12.2026

Eigenständiges privates Repository lfflr/Headache, Hauptzweig main. Ursprung und Lizenz stehen in der [README](../README.md). Der erste Commit 894e558 enthält nur den abgezweigten Stand. Die separate Entwicklung zur Wiederaufnahme von Attacken wurde nicht übernommen. Kein Release oder Eingriff in eine produktive Instanz.

## Funktionsumfang und Tests

Headache verwendet eine eigene Nextcloud-App-ID, eigene Datenbanktabellen mit Präfix hda_, getrennte Kalenderkennungen und das Sicherungsformat headache-complete-v1. Für den Umstieg gibt es keine automatische Datenübernahme.

Die [GitHub-Prüfung](https://github.com/lfflr/Headache/actions/workflows/test.yml) führt PHP-Syntaxprüfungen, 39 PHP-Tests, 31 JavaScript-Syntaxprüfungen und 58 JavaScript-Tests aus. Lokal mit Node sämtliche Dateien unter js per --check und alle .js- und .cjs-Tests direkt unter tests einzeln ausführen. Für PHP mit mbstring genügt sh scripts/qa-php.sh.

Der zweite Job installiert Headache in einer kurzlebigen Nextcloud 35 mit MariaDB 11.4. Nur synthetische Daten und Wegwerfkonten verwenden. Der Browserlauf testet die Bedienung, eine visuelle Abnahme der Gestaltung ist davon unabhängig. Die Testumgebung wird nach dem Job entfernt. Keine echten Garmin-Schlüssel oder Anfragen mit echten Gesundheitsdaten im Test.

[Bestandener Lauf auf 6a4ea15](https://github.com/lfflr/Headache/actions/runs/50733786934) am 21.12.2026. Frische Installation, Speicherung von Tag und Attacke, Trennung zweier Konten, Garmin-Status mit und ohne Einzelkontofreigabe, zweimaliger CalDAV-Abgleich ohne Duplikat, fünf Tabs bei 1280 und 390 Pixeln, JSON-Export und Wiederherstellung in ein leeres zweites Konto bestanden. Nach dessen Löschung waren die sechs geprüften Tabellen für dieses Konto leer. Das ursprüngliche Testkonto behielt seinen Eintrag und die Attacke. Der Test verwendete eine als String gesetzte UID und startete den Nextcloud-Container nach Konfigurationsänderungen neu. Ein Live-Abruf von Garmin wurde nicht durchgeführt.

## Vorprüfung für Deutschland und EU

### Zweck und medizinische Funktionen

Das Tagebuch dient der Dokumentation und persönlichen Rückschau. Die Funktion zur Einstufung der Einnahmehäufigkeit und die damit verbundenen individuellen Warnungen wurden entfernt. Die Ansicht zeigt Anzahl, Zeiträume und Gruppen. Vorbelegte Dosis und Einnahmeweg stammen aus dem eigenen Verlauf und müssen mit der tatsächlich dokumentierten Einnahme abgeglichen werden. Die App berechnet keine Dosierung.

Für die Einordnung sind tatsächliche Funktionen und Zweckbestimmung einschließlich öffentlicher Beschreibungen maßgeblich. Eine reine Aufzeichnung ist anders zu bewerten als die Bereitstellung von Informationen für diagnostische oder therapeutische Entscheidungen. Headache berechnet zusätzlich Statistiken und stellt Zusammenhänge dar. Vor einer Bewerbung für Diagnose, Prävention, Behandlung oder medizinische Entscheidungsunterstützung die Einordnung neu bewerten. Keine verbindliche Feststellung eines regulatorischen Status. [MDR Art. 2 und Anhang VIII Regel 11](https://eur-lex.europa.eu/eli/reg/2017/745/oj/deu) und [MDCG 2021-24 Rev. 1, S. 46](https://health.ec.europa.eu/document/download/cbb19821-a517-4e13-bf87-fdc6ddd1782e_en#page=46).

### Garmin und Datenverarbeitung

Der Server prüft die einzelne freigegebene UID bei Schlüsselablage, manuellem Einzel- und Zeitraumimport sowie bei Hintergrundaufträgen. Auch nach Entzug der Freigabe bleibt das Entfernen des eigenen Schlüssels möglich. Beim Löschen des Kontos wird eine zugehörige Freigabe entfernt. Details und Betriebshinweise stehen in [Daten und Betrieb](DATENSCHUTZ.md). Die Veröffentlichung des Codes umfasst keinen gehosteten Dienst. Für einen konkreten Betreiber müssen Verantwortlichkeit, Verarbeitung und Löschfristen separat geklärt werden.

### Name und Herkunft

Am 21.12.2026 enthielt die [App-Liste von Nextcloud](https://apps.nextcloud.com/api/v1/apps.json) 1.118 Einträge und keine ID headache. Die Detailadresse lieferte HTTP 404. Das reserviert weder den Namen noch die ID. Ähnliche Bezeichnungen im Umfeld sind etwa [Headache Hurts](https://apps.apple.com/de/app/headache-hurts/id1440583229) und [HeadApp! Headache Diary](https://play.google.com/store/apps/details?hl=de&id=it.mthree.headapp.user.android.lite). Diese Beispiele belegen keine Rechtsverletzung.

Eine belastbare Registerauskunft steht aus. Die Direktverbindung zu DPMAregister brach ab, die offizielle TMview-API verlangt einen registrierten Zugang. Für Deutschland und die EU identische und ähnliche Kennzeichen einschließlich internationaler Registrierungen mit entsprechender Schutzwirkung prüfen. Besonders relevant sind Software, Softwaredienste und gegebenenfalls Gesundheitsdienste. Schutzstatus, Inhaber, Priorität und das konkrete Waren- und Dienstleistungsverzeichnis beurteilen. [DPMA](https://register.dpma.de/DPMAregister/marke/basis) · [TMview](https://www.tmdn.org/tmview/) · [WIPO](https://branddb.wipo.int/).

[AGPL §§ 4, 5 und 13](../LICENSE) beachten. Urheberhinweise, Lizenz und datierte Änderungshinweise sind erhalten. REUSE.toml ordnet die SVGs dem Projekt zu. Frühere Commits zu beiden Symbolen tragen den Sammelnamen „Project contributors“. Dieser Name belegt keine Rechteübertragung. Vor einer Veröffentlichung die Rechte an den Beiträgen und Grafiken bestätigen. Der Quellcode-Link in der App muss für alle Nutzer den tatsächlich betriebenen Stand zugänglich machen. Bei privater Sichtbarkeit benötigen sie entsprechende Leserechte.
