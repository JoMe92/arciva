# Arciva mit 50.000 und 200.000 Bildern

**Architekturbericht · 29. Dezember 2026 · Analyse von `develop` · keine Produktänderung**

[16 Aufträge für einzelne Threads](threads.md) · [Architektur und API-Entwurf](design.md) · [Messprotokoll und Gerätetests](measurements.md)

## Empfehlung

Die erste Fotoreihe soll sofort benutzbar sein. Wer danach ans Ende einer Bibliothek springt, soll direkt die letzten Bilder bekommen. Das heutige Raster zeichnet bereits nur die Kacheln in Bildschirmnähe. Für die Navigation lädt Arciva jedoch kurz nach dem Öffnen eine Liste sämtlicher übriger Dateien. Diese zweite Phase verursacht bei 200.000 Bildern **6,66 MB allein für Positionen, Zeiten und Typen**, bevor die Vorschaubilder für einen Sprung hinzukommen.

Ich empfehle zwei Schritte. Zuerst die Arbeit im bestehenden Ablauf verringern, insbesondere die Datumsberechnung im Client, tiefe lokale SQLite-Abfragen auf Android und wiederholte Abfragen für die erste Seite. Parallel die Zeit bis zum tatsächlich sichtbaren Foto messen. Danach für große, ungefilterte Serverbibliotheken erproben, ob eine kleine Positionsübersicht und gezielt geladene Ausschnitte die vereinbarten Ziele erreichen. Für kleine Listen sowie noch nicht unterstützte Ansichten bleibt der bestehende Pfad verfügbar.

**Mit diesen vier Aufträgen beginnen**

| Thread | Erste Lieferung | Warum jetzt |
| --- | --- | --- |
| [T01](threads.md#t01-einen-messbaren-referenzlauf-bauen) | Gleiche Messung von der Eingabe bis zu den sichtbaren Bildern auf allen Geräten | Trennt Serverwartezeit, Transport, Clientarbeit und Bildaufbau |
| [T02](threads.md#t02-datumsskala-ohne-vollständiges-datumsarray) | Datumswerte nur so lange erzeugen, bis die Skala feststeht | Kleine Änderung, für Browser, Desktop und Handy gemeinsam |
| [T03](threads.md#t03-lokale-android-liste-ohne-wachsenden-offset-lesen) | Lokale Blöcke nach dem letzten Schlüssel weiterlesen | Starker Effekt im isolierten SQL-Test, keine neue API nötig |
| [T00](threads.md#t00-verhalten-und-schnittstelle-vereinbaren) | Spezifikation und Beispieldaten für positionsgenaues Nachladen | Entkoppelt die spätere Arbeit an Server, Raster und Auswahl |

Bei freien Kapazitäten T04 für die erste Serverantwort und T05 für Vorschaubilder vorziehen. Die Analyse der Filterwerte aus T12 kann ebenfalls sofort beginnen. Die übrigen Aufträge hängen von Messergebnis und Plattform ab.

## Was die Messungen zeigen

Auf einem Raspberry Pi 5 mit SQLite, synthetischen Fotodaten und einer parallel stark genutzten Maschine. Messstand `6a47146fd`. Die nachfolgende Änderung in `develop` bis `513ca81f5` betrifft auf Android unter anderem die Erkennung von Änderungen an entfernten Fotos. Die hier gemessenen Abfragen und die Server- und Webpfade blieben gleich. Details und Grenzen in der [Methodik](measurements.md).

| Übertragung im tatsächlichen Listenformat | 50.000 Dateien | 200.000 Dateien |
| --- | ---: | ---: |
| Erste 100 Einträge, gzip | 8.157 B | 7.985 B |
| Erste 100 Einträge, entpackt | 54.287 B | 54.014 B |
| Kompaktliste ab Position 100 | 1.663.436 B | 6.663.438 B |
| Reine Übertragungsdauer des Rests bei 10 Mbit/s, berechnet | 1,33 s | 5,33 s |
| Reine Übertragungsdauer des Rests bei 100 Mbit/s, berechnet | 0,13 s | 0,53 s |

Die beiden letzten Zeilen sind `Bytes × 8 / Bitrate`. Sie setzen volle Nutzbandbreite voraus, ohne Protokollaufwand oder weitere Nutzer. 5,33 Sekunden sind **keine gemessene Wartezeit bis zum ersten Foto**. Die ersten Bilder können längst sichtbar sein. Währenddessen konkurriert die zweite Antwort um Bandbreite, Rechenzeit und Speicher. Paare und Projektmitgliedschaften können die Antwort vergrößern. Ein Proxy kann sie zusätzlich komprimieren.

### Auf dem Server

Median in Millisekunden. Die verstrichene Zeit enthält auch Wartezeiten durch gleichzeitig laufende Prozesse. Die Prozess-CPU-Zeit ist für den Vergleich der Rechenarbeit aussagekräftiger. Beide Angaben stammen aus denselben fünf Messungen je Aufruf. [Einzelwerte als CSV](results.csv).

| Anfrage | 50k Zeit | 50k CPU | 200k Zeit | 200k CPU |
| --- | ---: | ---: | ---: | ---: |
| Erste 100 Einträge | 283,2 | 77,2 | 725,1 | 139,9 |
| Kompaktliste ab 100 | 902,6 | 341,0 | 2.811,0 | 1.268,9 |
| Nur Anzahl | 51,2 | 19,2 | 68,8 | 38,4 |
| 100 Einträge ab 90 % per Offset | 240,5 | 145,1 | 1.383,3 | 461,0 |
| Mindestens vier Sterne | 754,8 | 338,4 | 3.287,0 | 1.584,3 |
| Suche „canon“ | 178,4 | 94,5 | 600,8 | 214,8 |
| Suche „zebra“, kein Treffer | 45,1 | 38,7 | 344,6 | 98,2 |
| Jahresübersicht | 113,5 | 88,5 | 1.374,3 | 325,2 |
| Filterwerte (Facetten) | 1.382,7 | 311,9 | 5.102,6 | 1.987,6 |
| Änderungen ohne neue Fotos | 45,1 | 32,6 | 195,7 | 34,1 |

Bei 200k lag die erste Seite zwischen 509 und 1.312 ms. Die Maschine war so stark ausgelastet, dass sich aus diesen Werten keine Leerlaufgeschwindigkeit ableiten lässt. Die Kompaktliste benötigte bei 200k rund neunmal so viel Prozess-CPU-Zeit wie die erste Seite. **Die Filterwerte waren mit rund zwei CPU-Sekunden die teuerste gemessene Einzelabfrage.** Sie sind bei geschlossenen Filtern normalerweise nicht Teil des Starts. Deshalb kann T12 die Abfragen für Kamera, Objektiv und erkannte Dinge sofort separat profilieren. Die Sterneabfrage ist der nächste Kandidat.

Der Abruf ab 90 % per Offset simuliert eine mögliche Alternative. Im aktuellen Ablauf fordert ein Sprung nach dem Laden der Kompaktliste die Details sichtbarer IDs an. Die Zeile beschreibt daher keine gemessene Scrollzeit.

### Im Client

Median in Millisekunden für die isolierten TypeScript-Funktionen unter Node auf demselben Pi. Kein Browser- oder Handytest. Die ersten 100 Fotos waren bereits eingelesen.

| Arbeit nach Erhalt der Kompaktliste | 50k | 200k |
| --- | ---: | ---: |
| Einlesen und Entpacken | 47,2 | 457,1 |
| Zusammenführen und Gruppieren | 112,4 | 653,6 |
| Datumsskala mit vollständigem Array | 268,7 | 703,0 |
| Datumsskala mit bedarfsgesteuerter Folge, Versuch | 11,1 | 58,3 |
| Gesamt mit vollständigem Array | 440,3 | 1.402,1 |

Die Gesamtzeit ist der Median der Summen je Durchlauf. Die einzelnen Mediane lassen sich nicht addieren. Die [Skalenfunktion](../../../frontend/src/shared/dateScale.ts) kann abbrechen, sobald der Zeitraum groß genug ist. Heute erzeugt der Aufrufer zuvor für alle Kacheln Datumswerte. Die Variante mit einem Generator ergab dieselbe Beschriftung. Bei mehrjährigen Beständen ist sie ein guter erster Versuch. Auch wenn sie sich im Browser bewährt, bleiben Entpacken, Gruppieren und die Zahl der Objekte proportional zur Bibliotheksgröße.

### Auf dem Handy

Im [lokalen SQLite-Versuch](measurements.md) für 200k Einträge sank die Dauer eines vollständigen Durchlaufs von **3,84 s auf 0,53 s** bei unverändertem Index. Das sind rund 86 % weniger Zeit für diesen Teil. Bei 50k waren es 374 ms und 134 ms. Gemessen wurde die SQL-Abfolge mit Python auf dem Pi, ohne Android und ohne native Schnittstelle. Für den Umbau ist besonders wichtig, dass selbst die schnellere Variante noch 41 Aufrufe für eine vollständige 200k-Liste braucht.

Ein [früherer Arciva-Gerätetest](../../../openspec/changes/phone-photos/tasks.md) mit 50.000 generierten Fotos auf dem Redmi A3 nennt 17 ms pro Frame im Median, 50 ms am 95. Perzentil und 2,3 bis 2,8 s bis zu allen Bildern nach einem Sprung. Ein anderer dort dokumentierter Lauf brauchte im geschlossenen Zustand 16,5 s für das Einlesen der Galerie und weitere 7,6 s für den Abgleich. Diese Werte betreffen andere Vorgänge als das Öffnen der Bibliothek. T05 behandelt den Sprung, T14 die Sicherung.

## Wo die Arbeit heute anfällt

| Abschnitt | Heutiger Code | Konsequenz für den Umbau |
| --- | --- | --- |
| Öffnen | [pages.ts](../../../frontend/src/app/pages.ts) startet Login, Seitencode und erste Daten früh. [hub.ts](../../../frontend/src/shared/api/hub.ts) verwendet 100. | Parallelität bewahren und keinen zusätzlichen Pflichtaufruf vor das erste Bild setzen. |
| Erste Seite | [hub.py](../../../backend/app/routers/hub.py) wählt je nach Filtern unterschiedliche Pfade. [library_lists.py](../../../backend/app/services/library_lists.py) zählt auch für die erste Seite. [library.py](../../../backend/app/services/library.py) lädt Angaben zu Projekten, Paaren und Bewertungen. | Auch ein Limit von 100 begrenzt die Arbeit zur Bestimmung der Gesamtzahl und Bewertungsschwelle nicht. T04 misst die Anteile. |
| Nachladen | [ImageHubBrowser.tsx](../../../frontend/src/features/hub/ImageHubBrowser.tsx) ruft automatisch die Folgeseite ab. Ab 5.001 verbleibenden Treffern wird die gesamte Restliste kompakt geliefert. | Ein Benutzer, der nur das neueste Foto öffnet, kann bereits die vollständige Liste angefordert haben. |
| Verpacken | [compact_list](../../../backend/app/services/library_lists.py) liest die sortierten Zeilen vollständig ein und schneidet erst danach ab. UUID, Zeit und Typ belegen 16 + 8 + 1 Bytes vor Base64. [main.py](../../../backend/app/main.py) nimmt `/compact` von gzip aus. | Selbst ein großer `cursor` macht diesen Endpunkt nicht zu einer begrenzten Abfrage. |
| Raster | [lightPhotos.ts](../../../frontend/src/features/hub/lightPhotos.ts) erzeugt je Eintrag ein Objekt. [utils.ts](../../../frontend/src/features/hub/utils.ts) bildet Kacheln und Paare. Nur [die Zeichnung](../../../frontend/src/features/hub/components/VirtualizedAssetGrid.tsx) ist bereits auf den sichtbaren Bereich und Vorlauf beschränkt. | Datenhaltung und Sortierung zusätzlich begrenzen. Bestehende Detailbündelung mit maximal 100 IDs, zwei gleichzeitigen Anfragen und 30 ms Sammelzeit als Vergleich behalten. |
| Android | [lists.ts](../../../frontend/src/shared/library/lists.ts) kombiniert lokales und entferntes Material. Die lokale Kompaktliste läuft in Schritten von 5.000 durch [allRows](../../../frontend/src/shared/library/library.ts), schneidet danach ab und packt erneut. | Erst wachsende Offsets vermeiden. Danach die Zahl übertragener Zeilen zwischen SQLite und WebView begrenzen. |
| Einzelprojekt | [ProjectWorkspace.tsx](../../../frontend/src/features/workspace/ProjectWorkspace.tsx) kann zuerst 200 Dateien anzeigen und fordert anschließend bei voller erster Seite die gesamte Projektliste an. | Eine Bibliothek mit vielen kleinen Projekten und ein Einzelprojekt mit 50k Dateien brauchen getrennte Benchmarks. |
| Änderungen | [libraryUpdates.ts](../../../frontend/src/features/hub/libraryUpdates.ts) arbeitet kleine Änderungen ein. Über 400 IDs werden Listen invalidiert. | Unter Importlast wiederholtes vollständiges Laden verhindern. Die angezeigte Aufnahme und lokale Änderungen erhalten. |

## Welcher Teil hilft welchem System?

| System | Erste Priorität | Was gesondert geprüft werden muss |
| --- | --- | --- |
| Android-App | T03, T05, T11 | Lokale SQLite-Datei, native Schnittstelle, Bilder während der Sicherung, gemischte Zuordnungen und Offline-Änderungen |
| Handy-Browser, iPhone, iPad | T02, T05, T08, T10 | WebKit bzw. Chrome, wenig Speicher, wechselndes Netz, Drehung und Rückkehr aus dem Hintergrund |
| Browser am Rechner | T02, T04, T08, T10 | Direkter Einstieg, Netzwerk, Filterwechsel, Speicher nach vielen Sprüngen und Tabs |
| Windows-Desktop | T01, T02, T04, T05 | WebView2 gegen Edge am selben lokalen Backend. Lokale Datenbank, Datenträger und Fensterstart getrennt betrachten. |
| Linux-Desktop | T01, T02, T04, T05 | Qt-Fenster gegen normalen Browser, x64 und ARM64, SQLite auf lokalem Datenträger |
| Linux-Server, Pi, Docker | T04, T06, T07, T12 | SQLite und PostgreSQL, mehrere Clients, Hintergrundjobs und langsame Originalspeicher |

Das gemeinsame React-Raster ist der größte gemeinsame Ansatzpunkt. Die Android-App hat zusätzlich einen lokalen Datenpfad. Unter Windows und Linux kann derselbe Rechner gleichzeitig Browser, API und Hintergrundverarbeitung tragen. Auf einem Server greifen mehrere Geräte auf dieselbe CPU und Vorschauablage zu. Deshalb sind Gesamtzeit und Kosten pro Gerät für die Entscheidung wichtiger als ein einziger Durchschnittswert.

## Ziele für die Abnahme

**Bereits verbindlich.** Die [Bibliotheksspezifikation](../../../openspec/specs/photo-library/spec.md) nennt 200 ms Serverzeit für die erste Seite bei 5k und 30k auf dem Pi 5. Für 300k sollen nach etwa einer Sekunde erste Bilder zu sehen sein und der Rest mit einer einzigen kompakten Anfrage folgen. Für mindestens vier Sterne bei 60k gelten drei Sekunden pro Zählung bzw. Seite. Die [Projektspezifikation](../../../openspec/specs/project-photo-list/spec.md) verlangt die vollständige Liste von 5.000 Fotos in unter einer halben Sekunde. Die Messläufe mit 50k und 200k beantworten diese Abnahmetests nicht.

**Vorgeschlagene zusätzliche Ziele.** In T01 mit realen Vorschaubildern und einem ruhigen Referenzgerät kalibrieren. Die Werte gelten je Plattform und Größe, bei wiederholter Navigation mit gestarteter Anwendung und vorbereitetem Server. Erste Messreihe mit leerem Bildcache. Programmstart und warme Wiederöffnung getrennt ausweisen.

| Messgröße | 50k | 200k |
| --- | ---: | ---: |
| Erste 100 Einträge, Pi 5, SQLite, p95 | ≤ 200 ms | ≤ 300 ms |
| Erste scharfe Reihe, LAN, p75 | ≤ 0,8 s | ≤ 1,0 s |
| 90 % der anfangs sichtbaren Kacheln scharf, LAN, p95 | ≤ 1,5 s | ≤ 1,8 s |
| 90 % nach Zielsprung, LAN, p95 | ≤ 1,2 s | ≤ 1,5 s |
| Erste Reihe bei 10 Mbit/s und 80 ms RTT, p75 | ≤ 1,5 s | ≤ 1,8 s |
| Listen- und Orientierungsdaten bis 10 s ohne Eingabe, ohne Bilddateien | ≤ 150 kB | ≤ 150 kB |
| Gehaltene Kacheln im Pilot pro aktiver Ansicht, ohne explizite Auswahl | ≤ 1.024 | ≤ 1.024 |
| Bildaufbau beim Scrollen auf dem Android-Referenzgerät, Framezeit p95 | ≤ 33 ms | ≤ 33 ms |

Ziel des letzten Budgets ist flüssigeres Scrollen auf schwächeren Geräten. Die Grenzwerte für Daten und Kacheln beziehen sich auf den neuen Pilot. Trefferzahl, Bedienung per Tastatur, Datumsanzeige, Auswahl, Bearbeitungen, Kontotrennung und Rückkehr zur richtigen Aufnahme müssen unabhängig davon stimmen. Keine Freigabe mit Datenverlust, falscher Zuordnung, stillen Teilaktionen oder sinkender Bildqualität.

## Entscheidung und Reihenfolge

1. **Bestehenden Ablauf verbessern.** T01 bis T05 mit den beschriebenen Vergleichstests. T14 getrennt vom Vordergrund behandeln. T00 legt fest, was bei einer teilweise geladenen Liste als vollständig bekannt gilt.
2. **Nachmessen.** Wenn auf einer Plattform vor allem die Vorschaubilder warten, zuerst T05 abschließen. Wenn die automatische Restliste Bandbreite, Speicher oder Reaktionszeit überschreitet, den Pilot T06 bis T10 beginnen. Bei langsamer Filteröffnung die Analyse aus T12 parallel vorziehen.
3. **Serverbibliothek erproben.** Im Pilot erst die einfachste vollständige Ansicht freigeben. Direktsprung, Auswahl und gleichzeitiger Import sind Freigabekriterien. Die bestehende Anforderung zum Nachladen in genau einer Anfrage vor einer Umstellung durch ein OpenSpec-Proposal klären. Der Bericht ändert keine Spezifikation.
4. **Gezielt erweitern.** T11 für Android, T12 für Filter, T13 für große Projekte. T15 entscheidet je Plattform und Ansicht. Den bisherigen Ablauf zur Rücknahme erhalten, bis Ergebnisgleichheit und stabile Laufzeiten nachgewiesen sind.

Für die erste Übergabe reicht der [kopierbare Starttext mit der jeweiligen ID](threads.md#einen-auftrag-übergeben). Die [technische Ausarbeitung](design.md) beschreibt Alternativen, gemeinsame Verträge, Datenbankvarianten und Rücknahme. Das [Messprotokoll](measurements.md) enthält die Quellen der Zahlen und die noch offenen Geräteprüfungen.
