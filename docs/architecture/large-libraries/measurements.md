# Messprotokoll und Abnahmeplan

[Zum Konzept](README.md) · [Aufträge](threads.md)

## Was gemessen wurde

Am 29.12.2026 auf einem Raspberry Pi 5 Model B, vier Cortex-A76-Kerne, 16 GB RAM, Linux ARM64, lokales NVMe-Laufwerk. `develop` bei `6a47146fd`, Arciva 0.55.1, CPython 3.12.16, SQLite 3.53.1 und Node 22.23.2. Der Rechner wurde parallel genutzt. Die Einzelversuche sind Orientierung für die Priorisierung. Die kleinen Stichproben erlauben keine belastbare Aussage zum 95. Perzentil oder zu einem Produktionsbetrieb.

Zwei getrennte SQLite-Datenbanken mit [benchmark_library.py](../../../backend/tools/benchmark_library.py), je ein synthetisches Konto, deterministischer Generator, 14 Jahre, 2 % ohne Aufnahmezeit, rund 20 % ohne Projekt und rund ein Drittel mit Analyse. Hier fehlen insbesondere echte Bilddateien, Netzwerk, viele Paarungen, mehrfach verknüpfte Fotos und die Bedienung durch einen Menschen. Der zweite Scope wurde separat im lokalen SQL-Versuch geprüft. Die kontenübergreifende Abnahme steht aus.

### Reproduktion der Datengrundlage

Nach [Einrichtung des Backends](../../backend/dev-guide.md) aus dem Repository-Stamm. Die folgenden Befehle erzeugen die gleiche Art von Daten und prüfen die erste Seite des Standardbenchmarks.

```bash
base=$(mktemp -d)
python -m backend.tools.benchmark_library --photos 50000 --folder "$base/db50000" --rounds 3 --only "first page"
python -m backend.tools.benchmark_library --photos 200000 --folder "$base/db200000" --rounds 3 --only "first page"
```

**Wichtige Abweichung im Messlauf.** Das vorhandene Werkzeug misst 500 erste Datensätze, die gesamte Kompaktliste und 5.000 Einträge ab Offset 150.000. Das letzte Profil ist bei 50k leer. Die Oberfläche verwendet [100 erste Datensätze](../../../frontend/src/shared/api/hub.ts), bei mehr als 5.000 verbleibenden Treffern folgt die Kompaktliste ab dem ersten Cursor. Die Analyse nutzt dafür einen separaten Treiber mit demselben Generator und derselben ASGI-Anbindung.

Ein erster Messlauf mit dem Änderungsaufruf des Standardwerkzeugs stieß bei `/changes` mit leerem `REDIS_URL` auf HTTP 500, weil die Worker-Abfrage eine Redis-Adresse erwartete. Im eigenen Treiber wurde für beide Größen `jobs.use_local_queue(LocalJobs(1))` wie im lokalen Betriebsmodell gesetzt, ohne Jobs zu starten. Das misst einen leeren lokalen Warteschlangenstatus. Die Einschränkung oben vermeidet diesen Aufruf. Die temporären Datenbanken wurden jeweils einmal gefüllt. `--photos` ersetzt eine vorhandene gefüllte Datenbank nicht.

### Versuch A · Server ohne Netzwerk

FastAPI direkt über `httpx.ASGITransport`, `get_current_user` mit dem Testkonto überschrieben, SQLite-Statistiken per `statistics.refresh()` vorbereitet. Pro URL sechs serielle Aufrufe in einem Client, erster Aufruf verworfen, Median der übrigen fünf. Uhr von unmittelbar vor `client.get` bis zur vollständig gelesenen Antwort. Keine Anmeldung, kein TCP/TLS, kein Rendern, kein kontrollierter Kaltstart. Prozess-CPU über `time.process_time_ns()` um denselben Aufruf. [Messwerte ohne Aufwärmläufe](results.csv) enthalten die einzelnen Laufzeiten und den CPU-Median. Die Messung schließt die vom Client vorgenommene Dekompression ein. `Content-Length` und `len(response.content)` gesondert lesen. Der zweite Wert allein überschätzt die Netzlast bei komprimierten Antworten.

| Fall | Anfrage unter `/v1/image-hub` |
| --- | --- |
| Start | `/assets?mode=all&limit=100` |
| Rest | `/assets/compact?mode=all&cursor=100` |
| Zahl | `/assets?mode=all&limit=0` |
| Tiefe Seite zum Vergleich | `/assets?mode=all&limit=100&cursor=45000` bzw. `180000` |
| Bewertung, Text | Start mit `filters={"ratings":[4]}`, `{"search":"canon"}` bzw. `{"search":"zebra"}` als URL-kodierte Parameter |
| Jahre | `/assets?mode=date&limit=0` |
| Filterwerte | `/facets` |
| Leere Änderungsliste | `/changes?since=2099-01-01T00:00:00Z` |

Der tiefe Offset ist ein Vergleich für eine mögliche Implementierung. Das heutige Raster kennt die Positionen nach Erhalt der Kompaktliste. Ein normaler Sprung löst dann Detailanfragen per ID aus. Darum darf die Zeit des Offset-Tests nicht als heutige Sprungzeit gelesen werden. Der Jahre-Aufruf enthält Arbeit für das Datumsmenü. Die Filterwerte werden erst bei Bedarf abgefragt.

### Versuch B · Clientfunktionen unter Node

Die beiden Antworten pro Bestand lokal zwischenspeichern. Aus den TypeScript-Quellen des Messstands nur die reinen Funktionen mit ihren Abhängigkeiten über `node:module.stripTypeScriptTypes` im Modus `transform` laden. Node mit `--expose-gc` starten, vor jedem Durchlauf den Garbage Collector anstoßen. Neun Durchläufe, die ersten zwei verwerfen. Median pro Stufe und zusätzlich Median der Summe pro Durchlauf.

1. Kompaktantwort mit `JSON.parse` lesen und mit [unpackPhotos](../../../frontend/src/features/hub/lightPhotos.ts) in Objekte umwandeln.
2. Die bereits gelesenen 100 ersten Einträge und den Rest mit `[initial, photos].flat()` zusammenführen und [groupAssetsByPair](../../../frontend/src/features/hub/utils.ts) anwenden. Das ist eine Annäherung an `pages.flatMap`.
3. [scaleOf](../../../frontend/src/shared/dateScale.ts) einmal mit `tiles.map(tile => photoDate(tile.primary))` und einmal mit einem Generator ausführen. Die Reihenfolge der beiden Varianten in jedem Durchlauf tauschen. Der Generator liefert im Schleifenrumpf nur `yield photoDate(tile.primary)`. Die bestehende Funktion entscheidet über den Abbruch.
4. Prüfen, dass 50.000 bzw. 200.000 Kacheln vorliegen und beide Skalen `monthAndYear` lauten. Das Beispiel über viele Jahre begünstigt den frühen Abbruch. Bei Aufnahmen eines einzigen Tages muss die ganze Liste geprüft werden.

Node misst weder React-Rendering noch den Browser-Hauptthread, WebView, Layout oder Bilddecodierung. Ein Skriptlauf von 100 ms ist deshalb kein gemessener 100-ms-Hänger am Handy. Für die spätere Prüfung eignen sich [User Timing](https://developer.mozilla.org/en-US/docs/Web/API/Performance_API/User_timing) und eine Aufzeichnung des Hauptthreads. [web.dev beschreibt die Grenze von 50 ms für lange Aufgaben](https://web.dev/articles/optimize-long-tasks).

### Versuch C · Lokale SQL-Abfolge von Android nachgebildet

SQLite im Arbeitsspeicher auf dem Pi. Tabelle `photos` nach [LibraryDatabase.kt](../../../mobile/android/app/src/main/kotlin/io/github/jome92/arciva/library/LibraryDatabase.kt), Index `photosByTime(scope,state,taken)`. Aus der synthetischen Bibliothek ID, Name, MIME-Typ, Zeit in Millisekunden aus `unixepoch(coalesce(taken_at,created_at))*1000` übernommen. 32-stellige Test-IDs, sämtliche Zeilen im lokalen Scope mit `state='here'` und `onServer=0`. Eine neuere Zeile in Scope B darf nicht erscheinen. Gemessen wurden SQL und Python-Abruf einschließlich Sammeln der IDs. Kein MediaStore, Android-Dateisystem, WebView-Transport oder Zusammenführen mit einem Server.

[compactPhotos](../../../frontend/src/shared/library/lists.ts) ruft [allRows](../../../frontend/src/shared/library/library.ts) auf. Jede volle Seite führt zum nächsten Abruf. Bei 200.000 Einträgen mit 5.000 pro Seite sind das 40 volle Seiten und ein leerer Schlussabruf. Bei Offset 0, 5.000 bis 200.000 ergeben sich in Summe **4.100.000 zu überspringende Positionen** für 200.000 zurückgegebene Zeilen. Das ist eine Rechnung über die Offsets, keine Messung physischer Plattenzugriffe.

```sql
SELECT id, taken, name, type
FROM photos
WHERE scope = :scope AND state = 'here' AND onServer = 0
  AND taken <= :last_time
  AND (taken < :last_time OR id > :last_id)
ORDER BY taken DESC, id ASC
LIMIT 5000
```

Für die erste Seite beide Zeitbedingungen weglassen. Vergleich mit demselben SELECT ohne Zeitbedingungen und wachsendem `OFFSET`. Dritte Variante mit zusätzlichem Index auf `(scope, state, onServer, taken DESC, id)`. Vier komplette Durchläufe je Variante, ersten verwerfen. Identische ID-Reihenfolge und kein Ergebnis aus B in allen Läufen geprüft.

| SQL-Abfolge, Median | 50.000 lokal | 200.000 lokal |
| --- | ---: | ---: |
| 5.000er-Blöcke mit Offset | 373,8 ms | 3.840,6 ms |
| Fortsetzung nach Schlüssel, vorhandener Index | 134,1 ms | 528,1 ms |
| Fortsetzung mit zusätzlichem Index | 128,3 ms | 506,2 ms |

Der größte gemessene Unterschied ergibt sich beim Wechsel der Abfrage. Die kleine Differenz zwischen beiden Indexvarianten rechtfertigt für sich keine Migration. In diesem Versuch haben alle Zeilen eine Zeit. Für echte Daten fehlen noch der Übergang zu `taken IS NULL`, die Fortsetzung dort nur per ID und Tests für gleichzeitige Änderungen. Die Schlüsselabfrage spart hier keine einzige Überquerung der nativen Schnittstelle. Dafür braucht es kleinere angeforderte Bereiche.

### Versuch D · Sprung nach bekannter Grenze

Isolierter Vergleich auf einer temporären, schmalen SQLite-Tabelle im Speicher. Gleiche Testdaten, Primärschlüssel `(owner, stamp DESC, id ASC)` und Tabellenoption `WITHOUT ROWID`, daneben die Formatspalte. `stamp` ist die Aufnahmezeit oder die auf Server-Ortszeit umgerechnete Importzeit. Der letzte Schlüssel vor der Zielposition wurde **außerhalb** der Zeitmessung bestimmt. Danach 100 Zeilen in derselben Ordnung mit wachsendem Offset oder den Bedingungen aus Versuch C gelesen. 32 Wiederholungen in wechselnder Reihenfolge, erste verworfen, alle Ergebnisfolgen verglichen.

| Bestand und Position | Offset | Bekannter Schlüssel |
| --- | ---: | ---: |
| 50k · 25.000 | 1,914 ms | 0,109 ms |
| 50k · 45.000 | 3,229 ms | 0,110 ms |
| 200k · 100.000 | 6,946 ms | 0,112 ms |
| 200k · 180.000 | 12,536 ms | 0,108 ms |

`EXPLAIN QUERY PLAN` zeigte die Suche über `owner` bzw. `owner` und die Zeitgrenze. Die temporären Seiten belegten rund 9,9 und 39,8 MB. Diese Werte betreffen ausschließlich das Versuchsmodell. Sie enthalten weder die Kosten einer dauerhaft gepflegten Projektion noch die Rangsuche, Paare, Filter, Abgleich, Details oder Netzwerk. Auch 12,5 ms sind nur ein kleiner Teil einer Sekunde. Eine zusätzliche Tabelle muss ihren Wert erst im vollständigen Ablauf zeigen.

## Was die Freigabe noch braucht

### Messpunkte für T01 und T15

| Bezeichnung | Start und Ende | Warum getrennt erfassen |
| --- | --- | --- |
| Programmstart | Prozessstart bis zur ersten bedienbaren Ansicht | Einmalige Indexmigration separat von jedem weiteren Start ausweisen |
| Erste Daten | Auslösen der Bibliotheksnavigation bis zum geparsten ersten Fenster | Server, Verbindung und JSON |
| Erste Reihe | Gleicher Start bis zum ersten Frame nach erfolgreichem Laden und Decodieren der ersten sichtbaren Fotoreihe | Graue Plätze und unscharfe Platzhalter zählen nicht |
| Raster bereit | Gleicher Start bis mindestens 90 % der anfangs sichtbaren Kacheln in passender Größe dargestellt sind | Auch die Zahl dauerhaft fehlender Bilder und Fehler nennen |
| Zielsprung | Loslassen des Griffs bzw. End-Taste bis 90 % der Zielkacheln sichtbar sind | Beim Ziehen gestartete und verworfene Aufrufe getrennt zählen |
| Detail | Öffnen bis zur dargestellten passenden Vorschau des gewählten Fotos | Bereits sichtbare Miniatur und 2048er-Vorschau unterscheiden |
| Reaktion | Eingabe bis zum nächsten sichtbaren Ergebnis | Bildwechsel, Filtern, Zurück und Auswählen unter Last |
| Kosten | Bis 10 s nach Navigation, dann nach zehn Sprüngen und nach zehn Minuten | Bytes je Typ, Anfragen, maximale belegte Fenster, JS-Heap soweit verfügbar, Prozessspeicher, lange Aufgaben, verlorene Frames |

`performance.mark` und `performance.measure` mit anonymen Phasennamen einsetzen. Bildbereitschaft über `decode()` und nächsten Frame annähern, mit Filmstreifen im Profiler auf Übereinstimmung prüfen. Fehlgeschlagene Läufe und Zeitüberschreitungen mit Quote aufführen. Vergleiche gelten je Profil mit gleichem Raster, gleicher Bildauswahl, Pixelverhältnis und Bildqualität. Bei einem Positionswechsel den alten Ausschnitt aus der Erfolgszählung ausschließen.

### Plattformen

| Profil | Getrennt messen | Besonderheit |
| --- | --- | --- |
| Windows 11 x64 | Desktop mit WebView2 und Edge gegen denselben lokalen Dienst | Fensterstart gegen Direktlink, SQLite und Vorschauen auf SSD. [Microsoft empfiehlt Heap- und Prozessmessung](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/performance). |
| Linux x64 | Desktop mit Qt und Chromium sowie Firefox | Gleiches SQLite-Verzeichnis in getrennten Testkopien, SSD und langsamer Datenträger |
| Raspberry Pi 5 | Linux ARM64, SQLite lokal, zusätzlich Docker mit PostgreSQL | Backend getrennt vom Browser auf einem zweiten Gerät testen. Leerlauf, Import und drei gleichzeitige Clients vergleichen. |
| Android | Schwaches Referenzgerät wie Redmi A3 und aktuelles Gerät, jeweils Chrome/PWA und App | Nur Server, nur lokal soweit verfügbar, Mischbetrieb, Energiesparmodus, Datensparen, Offline-Rückkehr, Sicherung |
| iPhone und iPad | Safari und vom Home-Bildschirm gestartete Web-App | Speicher nach Hintergrundwechsel und Rotation. Die native iOS-App ist ein eigener Entwicklungsstand, siehe [Handy-Handbuch](../../user-guide/phone.md). |

**Testdaten und Netz.** 5k und 30k als Regression, 50k und 200k als Hauptläufe, 300k als Spezifikationsprüfung. Neben gleichmäßig verteilten Jahren einen dichten Monat und eine Serie mit identischen Aufnahmezeiten vorsehen. Einen festen Satz unterschiedlich großer synthetischer Vorschaubilder verwenden, mit und ohne Bearbeitung, Hochformat, Video und RAW/JPEG. Auch fehlende Vorschaubilder und ein langsames NAS für Originale einbeziehen. Lokale Verbindung, Test-LAN mit 100 Mbit/s und 10 ms RTT sowie gedrosselt mit 10 Mbit/s und 80 ms RTT. Durchsatz und Laufzeit wirklich messen. Heimnetz, Mobilfunk und Loopback nicht zusammenmitteln.

**Versuchsablauf.** Je Profil je fünf Aufwärm- und mindestens 30 Messläufe für erste Vergleiche. Für eine belastbarere Freigabe mindestens 100 Läufe pro kritischem Warmprofil und eine separate Serie frischer Starts mit ausgewiesener Stichprobe. Reihenfolge alt/neu abwechseln. p50, p95 und Fehlerrate angeben. Prozessneustart, leerer Bildcache und kalter Datenträger sind unterschiedliche Zustände. Nur die eigene Testkopie kontrollieren. Kein systemweites Leeren von Caches. SQLite mit `EXPLAIN QUERY PLAN` und PostgreSQL mit [EXPLAIN (ANALYZE, BUFFERS)](https://www.postgresql.org/docs/current/using-explain.html) auf lesenden Testabfragen untersuchen. Ohne und mit aktuellen Statistiken wiederholen.

**Sonderfälle.** Parallel 1.000 Bilder importieren, während drei Clients springen und ein vierter filtert. Je einen Test nach 1, 400, 401 und 2.001 Änderungen fahren. Danach Abmeldung, Konto B, erneute Anmeldung, Rückkehr zur vorherigen Ansicht, Gerät drehen, Suche löschen, Papierkorb leeren nur im Testbestand. Alte Antwort absichtlich verspätet eintreffen lassen. Bei Fehler erhaltene Bilder beibehalten, Wiederholung anbieten und keine leere Bibliothek vortäuschen.

**Ergänzende Werkzeuge.** [benchmark_project.py](../../../backend/tools/benchmark_project.py) legt den Testblock ab Datei 20.000 an. Für 50k Projektdateien daher zum Beispiel `--photos 100000 --files 50000` verwenden und die tatsächliche Projektgröße prüfen. [benchmark_search.py](../../../backend/tools/benchmark_search.py) behandelt die Suche nach Bedeutung. [benchmark_load.py](../../../backend/tools/benchmark_load.py) prüft konkurrierende Vorschaubilder mit simuliertem KI-Warten. Beide ergänzen den Test der normalen Textsuche.
