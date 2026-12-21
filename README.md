# Headache

Persönliches Kopfschmerz- und Stimmungstagebuch für Nextcloud. Mit Headache lassen sich Attacken, Tagesbefinden, Medikamente und Emotionen dokumentieren, im Zeitverlauf ansehen und exportieren. Kalenderabgleich und Garmin-Import sind optional.

**Entwicklungsstand vom 21.12.2026.** Eigenständige, geänderte Fassung von Kopfschmerztagebuch 2.14.3, Basis 15fa13349f56e1c4f5337424cc9ffd4f2b87436f. Copyright 2026 Stephan Löffler. [AGPL-3.0-or-later](LICENSE), ohne Gewährleistung. Die Änderungen umfassen einen verkleinerten Funktionsumfang, eigene App- und Speicherkennungen, getrennte Kalenderobjekte und ein eigenes Sicherungsformat.

## Ausprobieren

In einer isolierten Nextcloud-Testinstanz den Quellstand unter apps/headache bereitstellen und mit occ app:enable headache aktivieren. Die App deklariert Nextcloud 27 bis 35 und PHP ab 8.1. Die Neuinstallation wurde mit Nextcloud 35 und MariaDB 11.4 getestet. Andere Kombinationen sind nicht bestätigt. Für den ersten Test ausschließlich erfundene Daten verwenden.

Headache startet mit einem eigenen Datenbestand. Es gibt keine automatische Übernahme aus der Ursprungs-App. Gebündelte Sicherungen verwenden headache-complete-v1 und enthalten Tagebuch, Garmin-Verlauf und Emotionen. Die Wiederherstellung erfolgt abschnittsweise. Bei einem Fehler können bereits gespeicherte Abschnitte erhalten bleiben. Exporte enthalten sensible Daten und müssen geschützt aufbewahrt werden.

## Nutzung und Betrieb

Die Auswertungen sind für die persönliche Übersicht gedacht. Keine Diagnose oder Therapieentscheidung auf die App stützen. Medikamententage werden gezählt, ohne individuelle Schwellenwerte oder Warnungen. Garmin ist standardmäßig gesperrt und kann für ein persönliches Konto aktiviert werden. [Datenschutz, Freischaltung und Löschung](docs/DATENSCHUTZ.md) Ein Kalenderexport kann Gesundheitsdaten für Personen mit Kalenderzugriff sichtbar machen.

Wer eine geänderte Fassung über ein Netzwerk betreibt, muss allen darüber interagierenden Nutzern den zugehörigen Quellcode kostenlos zugänglich machen. Den Link in den Einstellungen auf den tatsächlich betriebenen Stand ausrichten und die Zugriffsrechte prüfen.

[Entwicklungsstand und offene Prüfungen](docs/HANDOVER.md) · [Sicherheit](SECURITY.md)
