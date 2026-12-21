# Daten und Betrieb von Headache

Stand 21.12.2026 · Technische Information für Selbsthoster und Betreiber

## Wo die Daten liegen

- Headache speichert Einträge zu Attacken, Medikamenten, Stimmung, Emotionen, Schlaf und optionalen Messwerten kontobezogen in der Nextcloud-Datenbank. Die Tabellen beginnen nach dem Nextcloud-Präfix mit hda_. Der App-Datenspeicher enthält unter anderem Konfiguration, Synchronisationsstatus und gegebenenfalls den verschlüsselten Garmin-Schlüssel. Die App bietet keine Ende-zu-Ende-Verschlüsselung gegen den Serverbetreiber.
- Im normalen Tagebuchbetrieb ist kein externer Dienst erforderlich. Die App sendet keine Einträge an die Projektentwickler. Das Öffnen des Quellcode-Links verbindet den Browser mit GitHub. Nextcloud, das Hosting und zusätzlich installierte Apps haben eigene Datenflüsse.
- JSON, CSV, Zwischenablage, Ausdrucke, PDF und Kalenderdateien können Gesundheitsdaten enthalten. Dateien und Sicherungen verschlüsselt ablegen und Zugriff beschränken. Beim Melden eines Fehlers ausschließlich erfundene Beispiele verwenden.
- Kalendertermine tragen den Titel „Tagebucheintrag“ und die Kennzeichnung PRIVATE. Die Beschreibung enthält unter anderem Medikamente, Symptome und Freitext. Die Kennzeichnung ersetzt keine Zugriffskontrolle. Nur einen nicht freigegebenen Kalender verwenden und Benachrichtigungen, Gerätezugriffe und Freigaben vorab prüfen. Beim Trennen und Löschen des Kontos separat weitergegebene Kopien und Exporte berücksichtigen.

## Optionale Garmin-Verbindung

Ab Werk ist der Abruf gesperrt. Die Administration darf genau eine persönliche Nextcloud-Kennung freischalten. Der Kontoinhaber hinterlegt danach in Headache den selbst erzeugten Schlüssel für sein eigenes Garmin-Konto. Die App überprüft nicht die Identität des Inhabers bei Garmin. Kein gemeinsamer Schlüssel, kein kommerzieller Mehrnutzerbetrieb. Siehe [Garmin Personal API](https://support.garmin.com/en-US/?faq=HfTwLfw1Gn2A7WS1GdAMH8).

Im Nextcloud-Verzeichnis unter dem Webserverkonto ausführen. Die Kennung durch die interne UID ersetzen. Der API-Schlüssel gehört ausschließlich in das geschützte Formular.

```sh
php occ config:app:set headache garmin_personal_uid --type=string --value='DEINE_NEXTCLOUD_UID'
php occ config:app:get headache garmin_personal_uid
```

Der Server kontaktiert personal.connectapi.garmin.com für Authentifizierung sowie Schlaf-, Stress- und Tageswerte. Dabei erhält Garmin unter anderem die Server-IP und die angefragten Zeiträume. Die automatische Abfrage umfasst den aktuellen und die drei vorhergehenden Tage in Europe/Berlin. Manuelle Importe können weitere Zeiträume umfassen.

Zum Beenden in Headache „Verbindung entfernen“ verwenden und den Schlüssel bei Garmin widerrufen. Anschließend die Freischaltung entfernen.

```sh
php occ config:app:delete headache garmin_personal_uid
```

Ein Löschen der Freischaltung allein entfernt weder den Schlüssel noch frühere Daten. Nach Konfigurationsänderungen den tatsächlichen Status im Browser kontrollieren. Bei abweichendem Stand muss die Administration die Konfigurationscaches der Webprozesse aktualisieren. Vor einem Kontowechsel den alten Schlüssel entfernen. Die Sperre gilt für neue Aufrufe, laufende Abfragen können noch abschließen.

## Löschung und Verantwortung

Beim Nextcloud-Ereignis zur Benutzerlöschung entfernt die aktivierte App die zugehörigen Tabellenzeilen, privaten App-Dateien, den Hintergrundauftrag, die Emotionseinstellung und eine passende Garmin-Freischaltung. Eine Deaktivierung der App ist keine Datenlöschung. Exporte, externe Kalenderkopien, Serverprotokolle und Sicherungen unterliegen eigenen Löschfristen.

Wer Daten Dritter verarbeitet, muss vor dem Einsatz die konkrete Verantwortlichkeit und Rechtsgrundlagen einschließlich einer Ausnahme für Gesundheitsdaten klären. Kontaktdaten, Zwecke, Empfänger, etwaige Drittlandübermittlungen, Aufbewahrung, Betroffenenrechte und Beschwerdemöglichkeiten in der Information für die eigene Instanz dokumentieren. Hostingverträge, Zugriffsrechte, TLS, Löschung aus Sicherungen und die Erforderlichkeit einer Datenschutz-Folgenabschätzung prüfen. Diese Beschreibung ersetzt keine instanzbezogene Datenschutzerklärung. Siehe [DSGVO, insbesondere Art. 5, 6, 9, 13, 28, 32 und 35](https://eur-lex.europa.eu/eli/reg/2016/679/oj/deu).
