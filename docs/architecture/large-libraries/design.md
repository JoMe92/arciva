# Entwurf für den Umbau

[Entscheidungsvorlage](README.md) · [Aufträge](threads.md) · [Messplan](measurements.md)

Dieser Entwurf beschreibt einen möglichen Folgeauftrag. Endpunkte, Feldnamen und Grenzwerte sind Vorschläge. Der heutige Client kennt die ganze sortierte Liste und kann dadurch ohne weitere Abstimmung springen und auswählen. Das neue Modell muss genau diese Fähigkeiten für eine teilweise geladene Liste bereitstellen.

## 1. Ein schneller Einstieg und eine genaue Position

Ein **Fenster** enthält einen fortlaufenden Ausschnitt der sichtbaren Kacheln einer Abfrage. Eine **Sprungmarke** bezeichnet den sortierten Schlüssel nahe einer bekannten Position. Damit funktionieren normales Weiterblättern und das Springen direkt ans Ende. Für das erste braucht man nur die Nachbarn, für das zweite zusätzlich die Verteilung der Treffer.

```mermaid
flowchart TD
    Open["Bibliothek öffnen"] --> First["Bestehende erste Seite mit 100 Einträgen"]
    First --> Visible["Erste sichtbare Bilder priorisieren"]
    First --> Ready{"Fensterpfad für diese Ansicht bereit?"}
    Ready -->|Nein| Old["Bisherige Kompaktliste und Details"]
    Ready -->|Ja| Index["Positionen, Anzahl, Zeitraum und Revision"]
    Index --> Range["Raster fordert nur sichtbare Positionen und Vorlauf an"]
    Range --> Origin{"Datenquelle"}
    Origin -->|Server| Page["API liest ab passendem Schlüssel"]
    Origin -->|Android| Merge["Lokale und entfernte Fenster zusammenführen"]
    Page --> Cache["Begrenzter Cache je Konto und Ansicht"]
    Merge --> Cache
    Cache --> Range
    Updates["Änderungen während der Anzeige"] --> Cache
```

**Pilot.** `mode=all`, neueste zuerst, keine weiteren Filter, Serverbibliothek, keine Paargruppierung und kein Projektauswahldialog. Zielgruppe sind zunächst Bestände über 5.100 Dateien. Das entspricht der heutigen Umschaltung nach der 100er-Seite. Die Größengrenze später mit echten Daten prüfen. Jede weitere Kombination separat anbieten. Eine aktivierte Ansicht hat genau einen Anbieter für das Nachladen. Der bisherige automatische `fetchOlder` darf dann keine zusätzliche Kompaktliste anfordern.

**Erste Seite.** Den bestehenden frühen Abruf parallel zu Login und Seitencode erhalten. Der Server kann für geeignete Ansichten optionale Zusatzinformationen direkt in der ersten Antwort liefern. Dazu gehören die Revision, die genaue Anzahl sichtbarer Kacheln und der nächste Schlüssel. Ältere Clients dürfen diese ignorieren. Ist die Fähigkeit noch unbekannt, die erste Seite zeichnen und die bereits parallel ermittelte Serverfähigkeit nutzen. Kein blockierender zusätzlicher Netzumlauf. Bei nativen Apps eine gespeicherte erste Antwort als vorläufig behandeln, bis die frische Antwort vorliegt.

**Vorbild und Grenze.** Immich trennt [Zeitabschnitte und die Inhalte eines Abschnitts](https://github.com/immich-app/immich/blob/main/server/src/controllers/timeline.controller.ts). Für Arciva ist die Trennung hilfreich. Ein einziger Monat kann aber eine Hochzeit, einen großen Scanimport oder die gesamte Bibliothek enthalten. Deshalb braucht auch ein Abschnitt eine feste Obergrenze für den Abruf.

## 2. Vertrag für parallele Entwicklung

| Baustein | Vorschlag für T00 | Zusicherung |
| --- | --- | --- |
| Fähigkeit | `library-windows-v1` über [features.py](../../../backend/app/features.py), zusätzlich Eignung der konkreten Ansicht | Ohne Unterstützung gilt der bisherige Pfad. Keine still geänderte Bedeutung von `cursor`. |
| Übersicht | Optional in der ersten Seite oder `GET /v1/image-hub/overview` | Abfrageschlüssel, Revision, `file_total`, `tile_total`, Skala, Zeitabschnitte und ihre sichtbaren Anzahlen. Keine ID-Liste. |
| Fenster | `GET /v1/image-hub/window` mit Abfrage, Revision, einem von `after`, `before`, `at` oder `around_id` und `limit` | `at` ist nullbasiert. Ergebnis enthält Startposition, geordnete Kacheln, vorherigen und nächsten Schlüssel sowie Revision. Feste Obergrenze, z. B. 256. |
| Auswahl | `POST /v1/image-hub/selection` | Umfang und Ausnahmen prüfen, Anzahl der Fotos und betroffenen Dateien zurückgeben. Kontext ist kurzlebig und ans Konto gebunden. |
| Änderungen | Vorhandenes `/v1/image-hub/changes` mit kompatibler Information über betroffene Bereiche | Positionen mit neuer Revision werden niemals in den alten Stand eingesetzt. |

Beispiel für einen Sprung zu 90 % einer Bibliothek ohne Gruppierung. Die Antwort ist auf zwei Kacheln verkürzt, Beispiel-IDs sind symbolisch.

```http
GET /v1/image-hub/window?mode=all&sort=newest&revision=r17&at=180000&limit=2
```

```json
{
  "revision": "r17",
  "start": 180000,
  "tile_total": 200000,
  "file_total": 200000,
  "before": "prev",
  "after": "next",
  "tiles": [
    { "key": "a", "primary": "a", "members": ["a"] },
    { "key": "b", "primary": "b", "members": ["b"] }
  ]
}
```

Die produktive Antwort muss die für diesen Ausschnitt benötigten Anzeigedaten mitliefern oder gebündelt auflösen. Für ein sichtbares Fenster den direkt benutzbaren Rasterdatensatz mit versionierten URLs, Abmessungen, Typ, Drehung und nötigen Markierungen gegen ein reines Schlüsselpaket mit anschließender Detailanfrage vergleichen. Die Variante mit der kürzeren Zeit bis zum Bild gewinnt. Im Vorlauf reichen schmale Datensätze. Keine neuen Listen mit EXIF-Blöcken, Originalen oder kompletten Bearbeitungshistorien.

**Fehler und Bindung.** Der Server leitet das Konto aus der Anmeldung ab und prüft Berechtigung und Zugehörigkeit bei jeder Anfrage erneut. Fortsetzungen sind undurchsichtig und an Abfrage, Reihenfolge, Konto und Revision gebunden. Ungültige Kombinationen ergeben 422, unbekannte oder unzugängliche Fotos 404 ohne Unterscheidung, ein überholter gültiger Stand 409 mit Aufforderung zur Neupositionierung. Auf 409 die oberste sichtbare ID und den Pixelversatz bewahren, anhand `around_id` neu laden, bei gelöschtem Anker den nächsten gültigen Nachbarn wählen. Bei dauerndem Import Wiederholungen begrenzen und Änderungen bündeln. Verbindungsfehler lassen geladene Daten stehen und bieten eine Wiederholung an.

## 3. Datenbank und Reihenfolge

1. **Bestehende Indizes zuerst ausnutzen.** [newest_page](../../../backend/app/services/library_lists.py) liest bereits getrennt nach vorhandenem und fehlendem Aufnahmedatum. [ADR-0014](../adrs/ADR-0014-lean-photo-list.md) erklärt, warum zusätzliche Indizes bei Projekten andere Abfragen verlangsamen können. Ein neues Schema erst nach Abfrageplan und Vergleich von Lese- und Schreibkosten.
2. **Sortierschlüssel präzise definieren.** Für „Neueste“ das Datum gemäß [PHOTO_DATE](../../../backend/app/services/photo_index.py) absteigend und die ID aufsteigend sortieren. Nach `(t, id)` folgt `date < t OR (date = t AND id > id_last)`. Die Zeit in voller DB-Präzision als Teil der Fortsetzung erhalten. Millisekunden der Kompaktliste allein reichen bei Zeitgleichheit nicht. Bei Rückwärtsnavigation Vergleich und Sortierung umkehren, das Ergebnis vor Ausgabe wieder in Leserichtung bringen. Ein einfacher Tupelvergleich mit `<` über beide Felder wäre bei gemischten Richtungen falsch.
3. **Zuerst die Kosten der Positionssuche prüfen.** Für seltene Sprünge eine schmale indexgestützte Offset-Abfrage gegen vorbereitete Sprungmarken testen. Den normalen Vorlauf ab dem letzten Schlüssel lesen. [SQLite erklärt den Aufwand tiefer Offsets](https://sqlite.org/rowvalue.html#scrolling_window_queries), ebenso [PostgreSQL](https://www.postgresql.org/docs/current/queries-limit.html). Ein passender [B-Baum für die Sortierung](https://www.postgresql.org/docs/current/indexes-ordering.html) kann eine separate Sortierung vor `LIMIT` vermeiden. Ein korrekter logischer Vergleich allein garantiert keinen schnellen Ausführungsplan.
4. **Bei Bedarf eine schmale Lesetabelle ergänzen.** Denkbar sind Konto, sichtbarer Schlüssel, präziser Sortierzeitpunkt, primäre ID, Typ und Paarbezug, sortiert nach `(user_id, sort_time DESC, tile_key ASC)`. Zuerst klären, wie die ID des zuerst sortierten Paarmitglieds den heutigen Rang bestimmt. Das vordere JPEG muss nicht das zuerst sortierte Mitglied sein. Import ohne Aufnahmezeit nach Serveruhr behandeln. Wenn sich die Zeitzone des Servers ändert, Projektion neu aufbauen oder die bisherige Berechnung verwenden. SQLite-Pläne mit [EXPLAIN QUERY PLAN](https://sqlite.org/eqp.html) prüfen.
5. **Exakte Sprünge ohne Neunummerieren.** Beispielsweise pro Monat die Anzahl sichtbarer Kacheln und Teilblöcke mit Zielgröße 512 speichern. Für 200k gleichmäßig gefüllte Blöcke wären das rund 391 Grenzen vor zusätzlichen Monatsgrenzen. Präfixsummen der Anzahlen bestimmen den Block der Zielposition. Ab dessen erstem Schlüssel nur den kleinen Rest überspringen. Bei Wachstum Block teilen, bei Löschungen zusammenlegen. Bei identischen Zeiten die ID als Grenze mitführen. Keine globale Rangspalte verschieben, wenn ein neues Foto an Position null eintrifft.
6. **Konsistenz vor Freigabe.** Zähler, Blockgrenzen und Sortieränderungen in derselben Transaktion aktualisieren oder die Projektion für die betroffene Abfrage als veraltet markieren. Daten und Versionsstand aus einem konsistenten Lesestand beziehen. Revision vor und nach mehrteiligen Abfragen prüfen, wenn die Datenbank keinen gemeinsamen Snapshot liefert. Keine offene Transaktion während menschlicher Bedienzeit. Bewertungen ohne Einfluss auf die Position aktualisieren nur die betroffenen Kacheln. Bei einem Bewertungsfilter kann dieselbe Änderung die Trefferliste verändern.
7. **Migration absichern.** Aufbau in kleinen wiederaufnehmbaren Batches mit Fortschritt und Änderungsnachlauf. Neue Indizes auf vorhandenen Installationen samt Statistiken berücksichtigen. Vor Umschaltung Anzahlen, Stichproben der Reihenfolge und Kontotrennung vergleichen. Bei unvollständigem Aufbau alte Abfragen verwenden. Wiederaufbaubare Daten getrennt von Originalen und der maßgeblichen Metadatenbank betrachten.

## 4. Client, Bilder und Mobilbetrieb

**Arbeit begrenzen.** Das vorhandene [Raster](../../../frontend/src/features/hub/components/VirtualizedAssetGrid.tsx) erhält die logische Kachelzahl und Zugriff auf einen Ausschnitt. Bei einem unbekannten Eintrag wird der Platz reserviert. [useVisibleRange](../../../frontend/src/shared/hooks/useVisibleRange.ts) gibt das Ziel vor. Startwert für den Versuch sind 128 Kacheln pro Folgefenster und maximal acht gespeicherte Fenster pro aktiver Ansicht. Ein zweites globales Limit verhindert, dass viele inaktive Filter jeweils ihren Cache behalten. Größere Bildschirme dürfen den Bedarf über mehrere begrenzte Fenster decken. Pinch, Wechsel zu Liste und Zurück aus dem Viewer über ID und relativen Versatz wiederherstellen. Keine Annahme, dass jede Engine eine beliebig hohe Scrollfläche unterstützt. Letzte Zeile bei 200k und 300k real prüfen, bei Bedarf in virtuelle Abschnitte teilen.

**Abbruch und Vorrang.** Eine laufende Anfrage pro Schlüssel teilen. Bei neuer Navigation obsolete Abrufe über `AbortSignal` beenden und verspätete Ergebnisse zusätzlich per Generation ausschließen. Während des Ziehens nur den Abschnittsnamen aktualisieren, nach Loslassen das Ziel laden. Geöffnetes Bild vor sichtbaren Kacheln, sichtbare Kacheln vor Vorlauf. Die [Bildwarteschlange](../../../frontend/src/shared/imageQueue.ts) unterscheidet schon HTTP/1.1 von anderen Fällen. Die bestehenden 8 bzw. 24 Plätze sind Ausgangswerte, kein Beweis für optimale Parallelität. [GridPicture](../../../frontend/src/shared/components/GridPicture.tsx) merkt gesehene URLs in einem Set. Nach langen Sitzungen dessen Größe und Trefferquote prüfen. Falls nötig begrenzen und beim Kontowechsel leeren. Eine noch nie gezeigte URL und ein Treffer im HTTP-Cache sind unterschiedliche Zustände.

**Bildqualität.** Vorhandene Größen 256, 512 und 1024, 2048er-Vorschau, [versionierte private URLs und ETags](../../../backend/app/routers/assets.py) erhalten. Nur die benötigte Variante laden, kleinere Bilder bis zur scharfen Version stehen lassen. Bei angenommenen vier Bytes je Pixel benötigen 24 quadratische Bilder mit 512 Pixeln Kantenlänge decodiert 24 MiB, bei 1.024 Pixeln bereits 96 MiB. Reale Seitenverhältnisse, Decoder und GPU-Kopien verändern die Belegung. Ein URL-Cache ist kein verlässliches Speicherbudget für decodierte Bilder.

**Android.** [ADR-0018](../adrs/ADR-0018-local-library.md) beibehalten. Die lokale SQLite-Datei hält Änderungen dauerhaft, die WebView erhält kleine geordnete Ausschnitte. Pro Quelle eine eigene Fortsetzung und Revision halten. Die beiden sortierten Ausschnitte bis zur gewünschten Größe zusammenführen. Verbleibende Elemente erst beim nächsten Fenster verbrauchen. Eine noch nicht bestätigte Server-ID, eine umbenannte lokale ID und eine echte Dublette unterscheiden. Ein Sprung braucht gemeinsame Grenzen in beiden Beständen, sonst gilt vorerst der Altpfad. [Androids Paging-Dokumentation](https://developer.android.com/topic/libraries/architecture/paging/v3-network-db) zeigt das Prinzip lokaler Daten und entfernter Fortsetzungsschlüssel. Arciva kann das bestehende TypeScript-Modell dafür nutzen.

**Sicherung und iPhone.** Die native Android-Bibliothek kennt bereits inkrementellen Abgleich. Bei der Sicherungswarteschlange separat prüfen, ob die [MediaStore-Generation](https://developer.android.com/reference/android/provider/MediaStore#getGeneration(android.content.Context,%20java.lang.String)) pro Datenträger mit passender Version nutzbar ist. Bei geänderten Berechtigungen oder Medienbestand keine Löschungen aus unvollständigen Daten ableiten. Auf iPhones zuerst Safari und PWA optimieren. Für den späteren nativen Zugriff beschreibt Apple [PHCachingImageManager](https://developer.apple.com/documentation/photos/phcachingimagemanager) für gezieltes Vorladen benachbarter lokaler Bilder.

**Desktop und Server.** Unter Windows die WebView2- und Browserkosten am selben Backend vergleichen. Unter Linux Qt-Fenster und Browser getrennt messen. Datenbank und häufige Vorschaubilder lokal auf SSD halten. [Arciva unterstützt ausgelagerte Originale](../../network-storage.md), [SQLite-WAL setzt denselben Rechner voraus](https://sqlite.org/wal.html). Import, Entwicklung, KI und Sicherung unter Last messen. [Helfer nach ADR-0013](../adrs/ADR-0013-one-server-with-helpers.md) können Bildberechnung übernehmen. Sie ändern weder die Zahl der gelesenen IDs noch die JS-Arbeit im Raster.

## 5. Änderungen, Filter und Aktionen

**Änderungen.** Der [Client](../../../frontend/src/features/hub/libraryUpdates.ts) invalidiert bei mehr als 400 IDs die Listen. Der [Server](../../../backend/app/services/library.py) begrenzt Änderungen auf 2.000 und überlappt den Zeitraum um zehn Sekunden. Das [Polling](../../../frontend/src/shared/hooks/useChanges.ts) läuft bereits abhängig von Aktivität und Sichtbarkeit. Für den Pilot reichen dieselben Signale. Bei 401 oder sehr vielen Änderungen nur die Übersicht und aktuell benötigte Fenster erneuern. Ein dedupliziertes Ereignis für ein nicht sichtbares Bild löst keine Detailanfrage aus. Keine Erkennung von Änderungen allein über die Gesamtzahl, weil ein gleichzeitiger Import und eine Löschung sie konstant halten können.

**Filter und Suche.** [sorted_page](../../../backend/app/services/library_lists.py) ermittelt bei allgemeinen Sortierungen die Trefferzahl mit `count(*) over()`. Eine kleine erste Seite kann dadurch trotzdem von allen Treffern abhängen. Vor einer neuen Suchkomponente erst SQL-Zeiten für Anzahl, Joins, Sortierung, Suchwörter und Ausgabe erfassen. Bei wenigen wiederkehrenden Filtern sind nach Konten getrennte, versionierte Zusammenfassungen prüfenswert. Für beliebige Kombinationen keine vollständige Matrix aller Filter anlegen. Seltene Abfragen können zunächst den bisherigen Pfad verwenden. Falls eine genaue Zahl später kommt, muss der Status vorläufig erkennbar sein. „Alle auswählen“ wartet auf eine vollständige, gültige Menge.

Bei Textsuche die Normalisierung und Trefferregeln aus [photo_index.py](../../../backend/app/services/photo_index.py) und die Verknüpfungen zu Projekten, Ordnern und Personen beibehalten. Als Kandidaten für gemessene Teilwortprobleme eignen sich [SQLite FTS5 mit Trigrammen](https://www.sqlite.org/fts5.html#the_trigram_tokenizer) und [PostgreSQL pg_trgm](https://www.postgresql.org/docs/current/pgtrgm.html). SQLite findet mit reiner Trigramm-Volltextsuche keine Teilfolgen unter drei Unicode-Zeichen. Für kurze Begriffe und inkompatible Suchregeln bleibt die bisherige Prüfung nötig. Kandidaten erst nach identischer Treffermenge und nach Messung von Indexgröße und Importdauer übernehmen. Die semantische KI-Rangfolge ist ein eigener Pfad.

**Auswahl.** Ein geladenes Fenster beschreibt nie implizit die ganze Aktion. Einzelbilder anhand der ID verwalten, Shift-Bereiche anhand zweier Anker derselben Revision, „Alle“ anhand eines Filterkontexts mit Ausnahmen. Der Server löst eine Auswahl innerhalb der Berechtigungen auf, meldet Zahl der Fotos und betroffenen Dateien und prüft vor der Ausführung die Revision erneut. Einfrieren der Zielmenge vor einer Aktion, die den eigenen Filter verändert. Kein Fortschreiben eines Offsets über eine schrumpfende Menge. Bei mehrteiligen Aktionen nur mit idempotenter Wiederaufnahme, bekanntem Fortschritt und zugesagtem Rücknahmeverhalten. [Bestehende API-Grenzen](../../../backend/app/schemas.py) unterscheiden sich je Aktion. Vorläufig auf den vollständigen Modus zurückfallen, wenn die Aktion im neuen Modus nicht zuverlässig abbildbar ist.

**Projekte und Paare.** Die Bibliothek führt dasselbe Foto aus mehreren Projekten einmal. Projekte unterscheiden manuelle Stapel und RAW/JPEG-Paare. Beim geschlossenen manuellen Stapel wirkt die Aktion nur auf die oberste Aufnahme, beim RAW/JPEG-Paar auf die dazugehörigen Dateien gemäß Aktion. Ein Projektdialog kann bei fehlender Hälfte nur diese ergänzen. Das Datenmodell muss deshalb Kachel-ID, primäre Datei und betroffene Mitglieder getrennt führen. Ein verschobener oder bearbeiteter Eintrag darf nicht das im Viewer geöffnete Foto austauschen. Tastatur, Datumsfilter, Filmstreifen und vollständige Exporte sind Teil der Umstellung.

## 6. Entscheidung nach dem ersten Versuch

| Option | Nutzen | Kosten und Entscheidungskriterium |
| --- | --- | --- |
| Bestehende Kompaktliste mit kleinen Korrekturen | Niedriges Risiko, komplette Auswahl und Sprünge bleiben einfach | Datenmenge bleibt proportional zum Bestand. Beibehalten, wenn Messziele und Speichergrenzen auf realen Geräten erreicht werden. |
| Kompaktliste binär oder im Web Worker verarbeiten | Weniger Base64-Arbeit bzw. weniger Arbeit auf dem Hauptthread | Alle IDs bleiben nötig. Bei 199.900 einfachen Einträgen benötigen bereits 25 Rohbytes je Eintrag knapp 5 MB. Nur bei belegtem Engpass der Decodierung vorziehen. |
| Begrenzte Fenster mit Positionsübersicht | Datenmenge beim Öffnen hängt primär vom Sichtbereich ab. Geeignet für langsame Netze und kleine Geräte. | Zusätzliche Arbeit für exakte Ränge, Revisionen, Offline-Daten, Auswahl und Paare. Empfohlener Pilot bei verfehlten Zielen. |
| Vollständige lokale Serverkopie auf jedem Gerät | Nach erfolgreicher Synchronisation sehr schnelle lokale Navigation denkbar | Erster Abgleich, Speicher, Löschungen und Kontowechsel bleiben teuer. Für die bereits vorhandenen lokalen Mobilfotos sinnvoll, als allgemeine Voraussetzung zurückstellen. |
| Austausch von Datenbank, UI-Framework oder Serverarchitektur | Kann andere Lastprofile adressieren | Behebt die Vollübertragung und Objektzahl allein nicht. Erst mit separat nachgewiesenem Engpass erwägen. |

**Rücknahme.** Die bisherigen Antworten und der alte Clientpfad bleiben über die Erprobung verfügbar. Bei Fehlern den Pilot für die betroffene Ansicht abschalten, im Client die zugehörigen Fenster verwerfen und auf die herkömmliche Abfrage wechseln. Alte Clients bleiben kompatibel. Ein bereits angekündigtes Feature gemäß `features.py` nicht nachträglich aus der Liste streichen. Die aktuelle Eignung der Ansicht und die Freigabe des Clients separat steuern. Keine Änderung an Originalen, Bearbeitungen, lokaler Warteschlange oder Kontozuordnung.
