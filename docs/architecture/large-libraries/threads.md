# Aufträge für die Umsetzung

[Zum Konzept](README.md) · [Messaufbau](measurements.md) · Stand 29.12.2026 · Messstand `develop`, `6a47146fd`

**Für den ersten Durchgang vier Threads starten.** T01 misst, T02 und T03 verkürzen bestehende Arbeit, T00 klärt den Vertrag für den Umbau. T04, T05, die erste Analyse in T12 und T14 sind unabhängig und können freie Plätze übernehmen. Erst danach anhand der Messungen über die größere Änderung entscheiden. Die Nummern sind Arbeitsaufträge, keine bereits angelegten Tickets.

## Einen Auftrag übergeben

Diesen Text kopieren und die ID ersetzen. Wenn die Dokumentation noch nicht in `develop` liegt, im selben Repository den folgenden Zusatz mitgeben.

> Falls der Bericht lokal noch fehlt, lies die Dateien über `git show origin/docs/large-library-performance:docs/architecture/large-libraries/threads.md` und entsprechend `README.md`, `design.md` und `measurements.md`. Verwende für die Implementierung weiterhin den aktuellen Stand von `origin/develop`.

> Bearbeite **T03** aus `docs/architecture/large-libraries/threads.md` für Arciva. Lies den Auftrag, den gemeinsamen Rahmen, das Konzept und die verlinkten Specs. Starte von aktuellem `origin/develop` auf einem eigenen Branch. Prüfe zuerst, was inzwischen erledigt ist und ob die Voraussetzungen vorliegen. Bearbeite ausschließlich diesen Auftrag. Liefere den dort genannten Nachweis, Tests und die Übergabe. Lege keine weiteren Threads an.

**Gemeinsamer Rahmen.** `AGENTS.md`, [Regeln](../../Agents.md) und [Konventionen](../../contributing/conventions.md) beachten. Nur synthetische Daten und eigene Prozesse verwenden. Keine produktive Bibliothek öffnen. Bei Datenzugriff Konto B mit überlappenden Daten als Negativtest einbauen. Jede Abfrage, Revision, Warteschlange und jeder Cache gehört zum Konto bzw. zum lokalen Scope. Niemals Originale oder wartende Bearbeitungen verändern, um einen Test zu beschleunigen. UI-Texte übersetzen. Bei UI-Änderungen die passenden Regeln nach [Nummer](../../design-system/rules.md) prüfen und kleine und große Bildschirme testen.

**Übergabe je Thread.** Branch, Commit, geänderte Dateien, Testbefehle und Ergebnis, Gerät und Datenmenge, vorher/nachher mit identischem Profil, nicht gemessene Fälle, Rücknahme und offene Abhängigkeiten angeben. Geänderte Verträge mit Beispieldaten übergeben. Im Zweifel die vorhandene Verhaltenstestreihe um den konkreten Fall ergänzen. Ein Zeitgewinn mit anderer Trefferliste, geänderter Sortierung oder geringerer Bildqualität gilt nicht.

## Abhängigkeiten und Zuständigkeit

| Auftrag | Start nach | Ergebnis für andere Threads |
| --- | --- | --- |
| T00 Vertrag und Spezifikation | sofort | Testszenarien, Beispieldaten und Versionen für alle |
| T01 Messungen | sofort | Wiederholbare Ausgangswerte, Lastprofile und Auswertung |
| T02 Zeitleiste | sofort | Schnellere Datumsskala im bestehenden Pfad |
| T03 Android, lokale Liste | sofort | Fortsetzung nach Schlüssel für die lokale Kompaktliste |
| T04 Erste Seite | sofort | Zerlegung nach SQL-Kosten, gezielte Korrektur bei Nachweis |
| T05 Vorschaubilder | sofort | Messung und gezielte Priorisierung im Raster |
| T06 Datenbank | T00, T01, T04 | Geordnete Fenster, Sprungmarken und konsistenter Versionsstand |
| T07 Serververtrag | T06 | Getesteter, noch nicht aktivierter API-Pfad |
| T08 Raster | T00, T02 | Fenster und Navigation zunächst mit Testdaten |
| T09 Auswahl | T00 | Auswahlvertrag und serverseitige Auflösung zunächst isoliert |
| T10 Aktualisierung und Integration | T07, T08, T09 | Pilot für die ungefilterte Serverbibliothek |
| T11 Lokale und gemischte Ansicht | T03, T10 | Android mit und ohne Verbindung |
| T12 Filter | Analyse sofort, Integration nach T07 und T10 | Messbar häufige Filter einzeln freischalten |
| T13 Große Projekte | T10 | Eigener Pilot für den Arbeitsbereich |
| T14 Android, Sicherung | sofort | Weniger Hintergrundlast, eigene Messreihe |
| T15 Abnahme | T01, T05, T10, danach je Erweiterung | Entscheidung pro Plattform und Pfad |

Die Abhängigkeiten bezeichnen übernommene Commits. Mit den Beispieldaten aus T00 können T08 und T09 gleichzeitig mit T06 arbeiten. T07 besitzt die neuen Leserouten, T09 die Aktionsrouten. T10 allein verbindet diese Teile in `ImageHubBrowser.tsx` und registriert die Fähigkeit im Server. T11 besitzt anschließend die lokale Vermittlung. T12 und T13 können nach T10 unabhängig arbeiten. Änderungen an gemeinsamem Schema oder API-Index nacheinander integrieren. T04 vor T06 und T02 vor T08 übernehmen. Bei Zeitdruck haben T00 bis T05 und die Entscheidung nach der ersten Messreihe Vorrang.

## T00 Verhalten und Schnittstelle vereinbaren

**Auftrag** — Schreibe ein OpenSpec-Proposal `windowed-library` mit Design, Aufgaben, Vertragsbeispielen und Deltas. Kein Produktivcode. Kläre explizit den Wechsel vom vollständigen Nachladen zur positionsgenauen Navigation. Vergleiche mit [photo-library](../../../openspec/specs/photo-library/spec.md), [photo-grid](../../../openspec/specs/photo-grid/spec.md), [project-photo-list](../../../openspec/specs/project-photo-list/spec.md), [app-delivery](../../../openspec/specs/app-delivery/spec.md) und dem [Handy-Vertrag](../../../openspec/changes/phone-photos/contract.md). Eine getroffene Architekturentscheidung gehört anschließend in ein ADR.

**Abnahme** — Maschinenlesbare Beispiele für Start, Mitte, Ende, leere Liste, Positionssuche per ID, veraltete Revision und ältere Server. Goldene Testliste mit gleichem Zeitstempel, fehlender Aufnahmezeit, Zeitumstellung, RAW/JPEG über einer Seitengrenze, zwei Projektzuordnungen, Foto ohne Projekt, Papierkorb und Konto B. Für jeden Fall Reihenfolge, sichtbare Kacheln, Dateianzahl und Aktionsmenge angeben. Separater Fall mit 200.000 Fotos an einem Tag. Offene Entscheidungen vor T06 protokollieren.

## T01 Einen messbaren Referenzlauf bauen

**Auftrag** — Erweitere `backend/tools/benchmark_library.py` oder ergänze ein eigenständiges Werkzeug daneben. Erzeuge für 50k und 200k **verschiedene leere Verzeichnisse**. Prüfe den tatsächlichen Bestand beim Wiederverwenden. Richte den Test für den leeren lokalen Workerstatus ohne Redis ein. Implementiere die Profile und Messpunkte im [Messplan](measurements.md). Lege die UI-Messung in einem separaten Testwerkzeug ab. Keine produktiven Telemetriedaten versenden.

**Abnahme** — JSON oder CSV mit Revision, Plattform, Cachezustand, Zeit je Phase, komprimierten und entpackten Bytes, Status, Treffern und Stichprobenzahl. Erster Aufruf mit `limit=100`, Rest ab 100, Ziel bei 90 %, Datum, Suche, Bewertung, Details per IDs, Import und Wiederöffnung. Bei 50k darf der Sprung nicht hinter dem letzten Treffer landen. Bei fehlenden Testbildern die Bildzeit als unbekannt ausgeben. Kleine deterministische Funktionsprüfung in CI und dokumentierter Langlauf separat.

## T02 Datumsskala ohne vollständiges Datumsarray

**Auftrag** — In `frontend/src/features/hub/ImageHubBrowser.tsx` den Aufruf von `scaleOf(timeline.map(…))` durch eine bedarfsgesteuerte Folge von `photoDate(tile.primary)` ersetzen. `frontend/src/shared/dateScale.ts` nimmt bereits ein Iterable entgegen. Zeitlogik, gewählte Perioden und Bildreihenfolge beibehalten. Keine Änderung der API und kein zusätzlicher Worker.

**Abnahme** — Test mit gezählten Getter-Aufrufen für eine mehrjährige Folge, die früh abbricht. Auch identische Tage, Importdatum mitten in der Liste, ungültige Daten, manuell gewähltes Jahr und Listen mit nur einem Monat prüfen. Gleiche Beschriftung und Screenreader-Ausgabe. Im 200k-Lauf die Stufe einzeln messen. Bei einem einzigen Aufnahmetag ist ein vollständiger Durchlauf erlaubt.

## T03 Lokale Android-Liste ohne wachsenden OFFSET lesen

**Auftrag** — Nur im nach Datum sortierten lokalen Zweig von `frontend/src/shared/library/lists.ts` die Abfrage in `compactPhotos` durch eine spezialisierte Iteration ersetzen. `library.ts::allRows` bleibt für andere Abfragen verfügbar. Nach `taken DESC, id ASC` fortsetzen. NULL-Zeiten explizit als letzte Gruppe behandeln. Auf Android 8 kompatible SQL-Syntax und Bindungsgrenzen aus `rows.ts` beachten. `LibraryDatabase.kt` erst nach einem zweiten Test mit und ohne zusätzlichen Index ändern.

**Abnahme** — Byteweise oder dekodiert gleiche Reihenfolge, Zeiten, Bits, Mitgliedschaften und Paare für 0, 4.999, 5.000, 5.001, 50k und 200k lokale Fotos. Alle Zeitstempel gleich, NULL, Scopewechsel, Abbruch, Upload mit ID-Wechsel und Änderungen zwischen zwei Blöcken testen. Bei Revisionwechsel neu ansetzen. Anzahl der Brückenaufrufe und Zeit getrennt messen. Der Versuch auf dem Pi ersetzt keinen Android-Lauf. T11 übernimmt später die Begrenzung auf den sichtbaren Bereich.

## T04 Erste Serverantwort und Details zerlegen

**Auftrag** — Mit SQLAlchemy-Ereignissen nur im Test die Zeit von `newest_page`, `library_json`, `pick_limit`, Verknüpfungen, Paaren und Serialisierung trennen. Einstieg in `backend/app/services/{library_lists,library,photo_suggestions,pairing}.py`. 100 erste Fotos und 100 per ID angeforderte Details vergleichen, jeweils mit und ohne Bewertungen, mit und ohne Stapelung. SQLite-Abfrageplan und PostgreSQL-Plan getrennt erfassen.

**Abnahme** — Die teuerste wiederholte Arbeit identifizieren. Nur mit Profilnachweis korrigieren, etwa über einen beim Schreiben gepflegten Zähler oder ein Histogramm je Konto. Kein globaler Cache mit Ablaufzeit für Bewertungsgrenzen. Tests nach Import, Statuswechsel, Papierkorb, Wiederherstellung und Bewertung. Fehlt ein messbarer Gewinn, nur Profil und Regressionstest abliefern. Bestehende 5k-/30k-Ziele schützen.

## T05 Zeit bis zum scharfen Raster verkürzen

**Auftrag** — `frontend/src/shared/imageQueue.ts`, `shared/components/GridPicture.tsx`, `shared/hooks/useFastScroll.ts` und `features/hub/components/AssetTile.tsx` unter `frontend/src/` untersuchen. Netzwartezeit, Serverantwort, Decodierung und Anzeige getrennt erfassen. Vorhandene Größenwahl und private versionierte URLs prüfen. Bei nachgewiesener Konkurrenz sichtbare Bilder vor dem Vorlauf einplanen, veraltete Warteaufträge verwerfen und den geöffneten Viewer zuerst bedienen.

**Abnahme** — Identische Schärfe und Farben bei DPR 1/2/3. Schnell zum Ende ziehen, zurückspringen, ein Bild öffnen und Cachetreffer nachweisen. Auf WLAN, gedrosseltem Mobilprofil und Loopback mit gleicher Bildauswahl vergleichen. Keine neuen Requests für überflogene Bereiche. Bei aktiviertem Datensparen gelten die vorhandenen Grenzen. Tests für PHOTO-3, FB-14, FB-16 und FB-18. Die Anzahl paralleler Downloads nur mit A/B-Messung ändern.

## T06 Sortierindex und Sprünge auf dem Server

**Auftrag** — Baue nach der Entscheidung aus T00 einen isolierten Dienst in `backend/app/services/`. Vergleiche die vorhandenen zwei Datumszweige mit einer schmalen, aktualisierbaren Projektion. Für die neueste Ansicht je Konto müssen die exakte Anzahl und ein Einstieg nahe einer Position bekannt sein. Teste Monatszählungen mit zusätzlichen Grenzen für große Monate gegen feste Blöcke. Speichere keinen dauerhaften absoluten Rang pro Bild. T06 besitzt dabei `models.py`, `schema_utils.py` und die Aktualisierung der Revision bei Schreibvorgängen.

**Abnahme** — Erste, mittlere und letzte 100 Treffer stimmen mit der Referenz überein. Tests mit gleichen Mikrosekunden, fehlendem Datum, allen Bildern in einem Monat, geänderter Zeitzone, Löschung und zweitem Konto. SQL-Pläne zeigen begrenzte Arbeit nach bekannter Sprungmarke. Kosten für Aufbau, Schreibvorgänge, Reparatur, Platz und Import auf SQLite und PostgreSQL angeben. Abbruch und Wiederanlauf während des Aufbaus testen. Bis zur Vollständigkeit den alten Lesepfad nutzen. Bei Paaren das vereinbarte Verhalten oder den expliziten Rückfall nachweisen.

## T07 Versionierte Fenster-API

**Auftrag** — Implementiere den Leseteil von T00 über dem Dienst aus T06. Eigene Routen und Antworttypen für Übersicht, Fenster und Positionssuche. In `backend/app/routers/hub.py` die vorhandene Filtersemantik wiederverwenden. Vorhandenes `library_json` nur für angeforderte IDs einsetzen und die Kosten messen. Die bisherigen `/assets`- und `/assets/compact`-Verträge unverändert lassen. Noch keine Werbung über `/v1/features`.

**Abnahme** — Vertragstests für erste/letzte Position, leere Treffer, Rückwärtsblättern, maximal erlaubte Fenstergröße, ungültige Kombinationen, veraltete Revision und fremde Anker. Bei einer Änderung zwischen Positions- und Detailabfrage nie gemischte Generationen zurückgeben. Keine Anfrage im Pilot darf alle IDs eines Kontos im Arbeitsspeicher aufbauen. API-Beispiele und Fehlercodes für T08 und T10 bereitstellen.

## T08 Positionsbasiertes Raster mit begrenztem Speicher

**Auftrag** — In `frontend/src/features/hub/` ein separates Datenmodell und einen Adapter für `components/VirtualizedAssetGrid.tsx` entwickeln. Nutze `useVisibleRange` weiter. Trenne `itemCount` von den vorhandenen Kacheln. Baue Testdaten nach T00 ein. Teile laufende Anfragen pro Fenster, begrenze Vorlauf und Cache, brich überholte Anfragen ab. Neue Netzwerkaufrufe gehören nach `frontend/src/shared/api/`. `ImageHubBrowser.tsx` erst in T10 umschalten.

**Abnahme** — Test mit 200k logischen Einträgen, Sprung zu 90 %, Ende, Tastatur, Zurück aus dem Viewer, Pinch und Drehung. Unbekannte Positionen behalten ihre Größe und erhalten keine falsche ID. Ein Fokus auf eine ungeladene Kachel wird nach dem Laden korrekt gesetzt. Schnelles Ziehen erzeugt nur Anfragen für den Zielbereich nach dem Loslassen. Zehn Hin- und Rücksprünge bleiben im vereinbarten Cachebudget. Fehler rechts und links unabhängig behandeln, sichtbare Daten bei Fehler behalten, kein automatisches Wiederholen durch Scrollen.

## T09 Vollständige Auswahl trotz unvollständigem Raster

**Auftrag** — Definiere in separaten Modulen eine Auswahl aus expliziten IDs, Bereichen oder allen Treffern minus Ausnahmen. Binde sie an Konto, Abfrage und Revision. Implementiere eine serverseitige, begrenzte Auflösung mit exakter Vorschau und einen ersten End-to-End-Fall für das Hinzufügen zu einem Projekt. Den Bestand bei der Ausführung erneut prüfen. Aktionsgrenzen, Paarregeln und Rückgängig-Verhalten dokumentieren. Mit T07 nur Vertragsdaten teilen.

**Abnahme** — Ctrl+A, Shift über Lücken, Auswahl aufheben, bereits verknüpfte Bilder, halbes Paar, geschlossener Stapel und neuer Import nach Bestätigung. Bei geänderten Mengen erneute Vorschau, keine stillen Teilaktionen. Kein Versand von 200k IDs in einer Anfrage. Für noch nicht migrierte Aktionen ausdrücklich den bisherigen vollständigen Ablauf nutzen oder die Ansicht im bisherigen Modus lassen. Keine zusätzliche Lösch- oder Exportfreigabe. Eigener Test für abgelaufenen Kontext und Konto B.

## T10 Serverbibliothek einschalten und Änderungen einarbeiten

**Auftrag** — Erst hier T07 bis T09 in `frontend/src/features/hub/ImageHubBrowser.tsx`, `libraryUpdates.ts`, `frontend/src/app/pages.ts`, `frontend/src/shared/api/early.ts` und `backend/app/features.py` verbinden. Ersten Pilot auf die vereinbarte Teilmenge begrenzen. Laufende und gespeicherte Anfragen nach Konto, Quelle, Filtern, Sortierung und Revision trennen. `/changes` weiterverwenden. Änderungen am sichtbaren Ausschnitt direkt einarbeiten, bei Positionswechsel anhand der obersten sichtbaren ID neu verankern.

**Abnahme** — Ein Direktlink lädt die ersten Fotos einmal. Auch bei langsamer Anmeldung kein serieller Zusatzaufruf vor der ersten Seite. Tests mit 1, 400, 401 und über 2.000 Änderungen, gleicher Gesamtzahl bei Tausch, verspäteten Antworten, ausgeblendetem Tab und Offline-Rückkehr. Import darf keinen dauernden Neustart auslösen. Nach Abmeldung keine Daten im nächsten Konto. Mit deaktiviertem Pilot, altem Server oder nicht unterstützter Quelle funktioniert der frühere Pfad. T15 prüft diesen Stand vor einer breiteren Freigabe.

## T11 Android mit lokalen und entfernten Fotos

**Auftrag** — Hinter `shared/api/send.ts` den neuen Lesepfad in `frontend/src/shared/library/{answer,lists,library,photos}.ts` anbieten. Zuerst lokaler Alleinbetrieb, dann gemischter Betrieb. Lokale und entfernte Fortsetzung nur nach tatsächlich verbrauchten Elementen verschieben. ID-Wechsel, vorgemerkte Bearbeitungen, Scope, lokale Revision und Serverrevision getrennt führen. Für nicht exakt auflösbare Mischungen explizit den bewährten Pfad beibehalten.

**Abnahme** — Geteilte Testfälle mit echter API und lokaler Antwort. Offline, Wiederverbindung, ältere API, Upload und zugewiesene ID, doppelte Datei, Zeitzonendifferenz, gelöschtes Foto, Kontowechsel mitten im Abruf. Bei 20k lokal plus 180k entfernt muss die Referenzreihenfolge stimmen. Keine Übertragung aller lokalen Zeilen beim ersten Bildschirm im aktivierten Fensterpfad. Die Messung nennt Brückenaufrufe, Bytes, Zeit, Speicher und getestete Geräte.

## T12 Sterne, Suche und weitere Filter

**Sofort möglich** — Die drei Teile von `list_hub_facets` einzeln messen. Der Aufruf war im 200k-Lauf mit 1.988 ms Prozess-CPU die teuerste Anfrage. Vergleiche Kamera, Objektiv und `subjects.count_kinds` mit und ohne Erkennungsdaten. Prüfe, ob tatsächlich nur die vorgesehenen Indizes und Spalten gelesen werden. Teste eine gezielte Abfrageänderung vor einem neuen Cache. Dieser Teil kann unabhängig von T07 und T10 als separater PR abgeschlossen werden.

**Integration nach T10** — Profile aus T01 je Filter getrennt auswerten. Zuerst die teuerste häufige Kombination in `backend/app/routers/hub.py`, `services/photo_index.py`, `services/photo_suggestions.py` und `services/library_lists.py` unter `backend/app/` bearbeiten. Anzahl und erste Treffer separat messen. Nur für belegte Engpässe eine persistierte Zusammenfassung oder einen Suchindex erproben. Noch nicht unterstützte Filter bleiben beim aktuellen Ablauf.

**Abnahme** — Automatischer Vergleich aller Treffer-IDs, Reihenfolge und Anzahl gegen den alten Pfad. Vier oder mehr Sterne, manuelle Entscheidungen vor KI, mehrere Projekte, Teilwörter, ein und zwei Zeichen, Umlaute, Monate, Ordner, umbenannte Projekte, Nulltreffer, kombinierte Filter und zwei Konten. Trefferzahlen bleiben exakt. SQLite ohne optionale Erweiterungen und PostgreSQL ohne Zusatzrechte bleiben funktionsfähig. Import- und Speichermehrkosten angeben.

## T13 Große Einzelprojekte separat behandeln

**Auftrag** — `backend/tools/benchmark_project.py` mit korrekt dimensionierter Gesamtbibliothek ausführen. `frontend/src/features/workspace/ProjectWorkspace.tsx`, `frontend/src/shared/api/assets.ts` und `backend/app/services/assets.py` untersuchen. Für große Projekte den geordneten Ausschnitt samt bekannten Bearbeitungen liefern. Die 200 ersten Dateien und das bisherige Verhalten kleiner Projekte schützen. Die Projektlogik für Stapel, Bearbeitungen und Auswahl ausdrücklich modellieren.

**Abnahme** — 5.000, 10.900 und 50.000 Projektdateien mit Paaren und manuellen Stapeln. Erste Ansicht, Sortierwechsel ohne erneute Detailflut, Tastatur, Zeitfilter, Auswahl, Filmstreifen und Export aller Bilder prüfen. Die Anzeige trennt Dateien und sichtbare Fotos. Eine laufende Bearbeitung bleibt nach verspäteter Antwort bestehen. `openLargeProject.test.tsx` erweitern. Ein Projekt mit 200k Dateien ist ein eigener Belastungstest.

## T14 Android-Sicherung vom Öffnen entkoppeln

**Auftrag** — Übernimm den bereits offenen Punkt [phone-photos 10.2](../../../openspec/changes/phone-photos/tasks.md). In `mobile/android/app/src/main/kotlin/io/github/jome92/arciva/backup/` die Aufrufe von `PhoneMedia.kt`, `BackupRun.kt` und `BackupQueue.kt` profilieren. Prüfe Wiederverwendung des inkrementellen Galerieabgleichs aus `library/Library.kt`. Keine Änderung des TypeScript-Listenvertrags. Diese Arbeit ist unabhängig vom Fensterprojekt.

**Abnahme** — Ohne Änderung kein erneutes Lesen aller Metadaten auf unterstützten Geräten. Vergleich mit 50k Fotos und 0, 1, 100 neuen Dateien. Veränderte Berechtigung, entfernte Speicherkarte, MediaStore-Wechsel, geänderte Regel, Abbruch, Löschung und Android ohne Generationen testen. Bei Unsicherheit sicher neu abgleichen. Im Vordergrund Zeit bis zum Raster während der Sicherung messen. Die Sicherung darf keine Datei überspringen oder entfernte Fotos wiederherstellen.

## T15 Plattformabnahme und Rücknahme

**Auftrag** — Spiele die [Testmatrix](measurements.md) für T10 und anschließend je aktiviertem Pfad nach. Nenne Gerät, Browser-Engine, Server, Datenbank, Netz, Corpus und Revision in jedem Ergebnis. Veröffentliche nur aggregierte Werte. Keine persönlichen Bilder oder Protokolle mit Identifikatoren. Halte den alten Pfad während der Erprobung verfügbar.

**Abnahme** — Eine Freigabeentscheidung pro Profil mit Vorher/Nachher, Streuung und bekannten Ausnahmen. Ungetestete Plattformen als offen markieren. Rücknahme mit laufendem Import und Offline-Änderungen erproben. Bei abweichenden Treffern, fremden Daten, unvollständiger Aktion, Bildqualitätsverlust oder anhaltendem Speicherwachstum den betroffenen Pfad deaktiviert lassen. Erst nach dokumentierter Abnahme die konkrete Änderung in das Benutzerhandbuch aufnehmen.
