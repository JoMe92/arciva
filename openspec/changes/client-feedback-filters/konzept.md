# Kundenfeedback direkt am Foto

**Konzept für Arciva · 30. Dezember 2026 · Entwurf**

> „Zeig mir die Fotos, denen ich fünf Sterne gegeben habe und Lea nur einen. Wo hat sie etwas markiert, das ich noch bearbeiten muss?“

Das soll sich im geöffneten Projekt beantworten lassen. Ein Klick auf **Kundenfeedback** führt zu den betroffenen Fotos. Im Raster stehen beide Bewertungen, am offenen Foto stehen Leas Worte. Ein Klick auf die Nummer beim Kommentar zeigt die Stelle, während die Werkzeuge zum Bearbeiten in Reichweite bleiben.

## Vom Link zur Retusche

1. **Teilen.** Bei „Kunde soll auswählen“ sind Auswahl und Kommentare schon aktiv. Für diesen Auftrag schaltet der Fotograf zusätzlich **Besucher dürfen Sterne vergeben** ein. Beim Erstellen und beim Ändern der Galerie zeigt Arciva kurz, welche Rückmeldungen möglich sind. Ist die Sternvergabe aus, bleibt vorhandenes Feedback erhalten. Bisherige Kommentare lassen sich auch ohne Sterne filtern.
2. **Mitbekommen.** Ein neuer Kommentar, eine abgeschickte Auswahl oder eine neue oder geänderte Sternebewertung lösen den Hinweis **Neue Rückmeldung in 1 Galerie** aus. Der Hinweis führt zur betroffenen Galerie, bei mehreren zu einer Liste. Er erscheint auch im offenen Projekt für Galerien, die dort Fotos haben. In der Übersicht steht zum Beispiel „Studio · 5 Fotos bewertet · 4 Fotos mit offenen Markierungen“. Die Zahlen beziehen sich auf alle Rückmeldungen der Galerie. Kommentare zur ganzen Serie und die Nachricht zur abgeschickten Auswahl stehen separat dabei.
3. **Eingrenzen.** **Im Projekt anzeigen** öffnet die zugehörigen Fotos mit dem Galeriefilter. Über **Filter → Kundenfeedback** kann der Fotograf jederzeit selbst einsteigen. Die bisherigen Kriterien für Datum, Kamera, Farbe und Auswahl funktionieren weiter. Ein Foto kann auch ohne abgegebene Auswahl eine Bewertung oder einen Kommentar haben.
4. **Prüfen.** Der Fotograf wählt **Meine Bewertung · genau 5**, **Kundenbewertung · genau 1**, **Mit Markierung** und **Offene Wünsche**. Bei mehreren Personen kann er **Lea** wählen. Über dem Raster stehen die aktiven Filter einzeln zum Entfernen und die Zahl der Treffer.
5. **Bearbeiten.** Unter **Info** und **Bearbeiten** zeigt der Bereich **Kundenfeedback** zuerst die passende Rückmeldung. In der Überschrift stehen Galerie und Person. Die Nummer neben „Bitte den Staub oben rechts entfernen“ hebt die Stelle hervor. Das Auge blendet die Markierungen aus. Nach der Retusche kann der Fotograf direkt hier antworten und den Wunsch als erledigt markieren.
6. **Weitergehen.** Der Zähler sinkt nach erfolgreichem Speichern. Das offene Bild bleibt bis zum Weiterblättern oder zur Rückkehr ins Raster stehen. **Nächster Treffer** führt durch die gefilterten Fotos. Nach dem letzten Wunsch bietet Arciva **Erledigte anzeigen** und **Filter zurücksetzen** an. Die geänderte Fassung wird erst mit **Fotos aktualisieren** für Besucher sichtbar.

**Neu und offen sind zwei verschiedene Dinge.** Der Hinweis verschwindet, sobald die Rückmeldungen der Galerie angezeigt wurden. Wer nur das Auswahlfenster ohne Sterne öffnet, soll keine neue Bewertung verpassen. Lesen oder Antworten lässt den Wunsch offen. Erst **Als erledigt markieren** schließt ihn. Der Fotograf kann ihn wieder öffnen.

Bei einer Internetgalerie holt der eigene Arciva-Server die Rückmeldungen ab. Im Hintergrund geschieht das heute etwa alle 30 Minuten. Beim Öffnen der Galerie fragt Arciva früher nach. Die neue Ansicht soll die letzte erfolgreiche Abfrage zeigen und bei Verbindungsproblemen die bisherigen Rückmeldungen stehen lassen.

## Sechs Fotos als Probe

Die Galerie „Studio“ und alle Angaben sind erfunden. Lea und Ben haben denselben Link. Jede Zeile steht für ein Foto.

| Foto | Meine Sterne | Lea | Ben | Rückmeldung am Foto |
| --- | --- | --- | --- | --- |
| 01 | 5 | 1 | 5 | Lea markiert einen Staubfleck. Offen. |
| 02 | 5 | 1 | 4 | Ben markiert einen Reflex. Offen. Lea schreibt nichts. |
| 03 | 5 | 1 | – | Lea schreibt „Etwas heller bitte“ ohne Markierung. Offen. |
| 04 | 5 | 1 | – | Leas markierter Fussel ist erledigt. Ihr Text „Etwas wärmer“ ist noch offen. |
| 05 | – | 1 | – | Lea markiert eine Lichtkante. Offen. Die KI schlägt fünf Sterne vor. |
| 06 | 5 | – | – | Lea markiert ein Kabel. Offen. Sie hat das Foto ausgewählt. |

| Schritt im Filter | Übrig bleiben | Warum |
| --- | --- | --- |
| Vom Kunden bewertet | 01, 02, 03, 04, 05 | Eine Auswahl ist keine Bewertung. |
| Kundenbewertung genau 1 | 01, 02, 03, 04, 05 | Bei 01 zählt Leas einzelne Stimme auch neben Bens fünf Sternen. |
| Meine Bewertung genau 5 | 01, 02, 03, 04 | Der KI-Vorschlag bei 05 zählt erst nach Übernahme. |
| Mit Kommentaren | 01, 03, 04 | Bei 02 stammen der eine Stern und der Kommentar von verschiedenen Personen. |
| Mit Markierung | 01, 04 | Bei 03 gibt es nur Text. |
| Offene Wünsche | **01** | Bei 04 gehört der offene Text zu einem anderen Kommentar als die erledigte Markierung. |

**Der entscheidende Test ist Foto 02.** Ein Filter, der zuerst pro Bild den niedrigsten Sternwert und die Zahl offener Markierungen berechnet, würde den Reflex irrtümlich Lea zuordnen. Arciva prüft alle Kundenkriterien je Person und Galeriefoto. Erst danach fasst es die Treffer zu Fotos zusammen. Das gilt auch bei „Alle Personen“.

## Was im Filter steht

| Einstellung | Bedeutung |
| --- | --- |
| Meine Bewertung | Die gespeicherten Sterne im aktuellen Projekt. „Genau 1“ findet nur einen Stern. Der bisherige Filter „ab 1“ mit sichtbaren KI-Vorschlägen bleibt als eigener Modus erhalten. |
| Kundenbewertung | „Alle“ lässt auch unbewertete Fotos zu. „Vom Kunden bewertet“ findet jede Wertung von 1 bis 5. „Genau 1“ bis „Genau 5“ suchen einen bestimmten Wert. |
| Galerie und Person | Standardmäßig alle. Zur Auswahl einer bestimmten Person zuerst die Galerie wählen. Bei zwei gleichnamigen Besuchern hilft ein unterscheidbarer Zusatz wie „Lea (2)“ oder „alter Link“. |
| Vom Kunden ausgewählt | Die Person hat dieses Foto in ihrer Auswahl. Ob die Auswahl schon abgeschickt wurde, steht separat dabei. |
| Mit Kommentaren | Mindestens ein Besucherkommentar am Foto, auch erledigt. Antworten des Fotografen und allgemeine Nachrichten zählen hier nicht. |
| Mit Markierung | Der Kommentar enthält einen Punkt, einen Pfeil, eine Fläche oder eine gezeichnete Linie. |
| Offene Wünsche | Der Kommentar ist noch offen. Gemeinsam mit „Mit Markierung“ muss genau dieser offene Kommentar eine Markierung haben. |
| Erledigte Wünsche | Zeigt Fotos mit einem bereits erledigten Wunsch. Auch hier gilt „Mit Markierung“ für denselben Kommentar. |

Die Kriterien lassen sich kombinieren. „Mit Kommentaren“, „Offene Wünsche“ und „Erledigte Wünsche“ sind drei Alternativen für den Kommentarstatus. „Mit Markierung“ und „Offene Wünsche“ setzen jeweils einen Kommentar voraus. Ein einzelner Stern bedeutet weder Ablehnung noch Arbeitsauftrag. Wer seine Sterne zurückzieht, entfernt nur die eigene Stimme. Andere Bewertungen und Kommentare bleiben erhalten.

## Wie viel am Bild sichtbar ist

**Im Raster** bleiben die eigenen Sterne an ihrer gewohnten Stelle. Eine kleine, schreibgeschützte Angabe zeigt „Kunde 1 ★“, bei gefilterter Person „Lea 1 ★“ oder bei mehreren Bewertungen „2 Bewertungen“. Bei einer Suche nach einem Stern zeigt die Kachel die passende Wertung und weist auf weitere hin. Die Sprechblase zählt offene Wünsche. So bleibt die persönliche Wertung auch dann eindeutig, wenn jemand mit den Zifferntasten Sterne vergibt.

**Im geöffneten Foto** zeigt Arciva für 01 unter „Studio“ beide Stimmen einzeln, zuerst Lea mit 1 Stern und ihrem markierten Wunsch, dann Ben mit 5 Sternen. „Alle Rückmeldungen zeigen“ öffnet den übrigen Kontext, ohne die Filter im Raster aufzuheben. Die Antwort nennt ihre Zielgalerie und ist für die Besucher des aktuellen Links sichtbar. Ein Personenfilter macht sie nicht privat. Beim alten Link weist Arciva darauf hin, wer die Antwort heute lesen kann.

**Am Handy** stecken dieselben Kriterien im Filterdialog mit Trefferzahl. Ein Tippen öffnet das Bild, die Rückmeldungen stehen unter dem Foto. Auf dem Desktop öffnet ein Doppelklick oder die Eingabetaste das Foto neben den Rückmeldungen. Zurück führt an dieselbe Stelle im Raster. Beim Laden oder ohne Verbindung bleibt der letzte bekannte Stand sichtbar. Arciva zeigt an, wenn er veraltet sein kann.

**In der Mediathek** ist Feedback auch für Fotos ohne Projekt erreichbar. Zum Vergleichen persönlicher Sterne wählt man ein Projekt, falls es nicht schon feststeht. Ein Foto kann im Projekt „Portfolio“ fünf Sterne und im Projekt „Lieferung“ zwei haben. Arciva nennt das Vergleichsprojekt am Filter. Eine neue Projektzuordnung übernimmt die Kundenrückmeldungen zum selben Foto, lässt die eigenen Projektsterne getrennt und kopiert keine Kommentare.

## Was Arciva dafür schon hat

Die Galerien speichern bereits pro Besucher, welches Foto er ausgewählt hat, wie viele Sterne er gibt und was er dazu schreibt. Ein Kommentar kann eine gezeichnete Stelle enthalten. Das Projekt kennt bisher nur die Auswahl, die Anzahl offener Wünsche und die Galerien mit Kommentaren. Es kann deshalb einen Stern ohne Kommentar übersehen.

Für die erste Ausbaustufe genügt es, die gespeicherten Angaben vor dem Zusammenzählen zu prüfen. Der Server liefert dem Raster nur die passenden Fotos, Sterne und Anzahlen. Erst beim Öffnen lädt Arciva den Text und die Markierungen. Besucher müssen ihre Bewertungen nicht erneut abgeben. Bei zwei gleichnamigen Personen zählt der jeweilige Besuch der Galerie. Arciva kann nicht erkennen, ob dieselbe Person an einem anderen Gerät erneut ihren Namen eingegeben hat.

## Was die Recherche nahelegt

| Beobachtung in der Produktdokumentation | Entscheidung für Arciva |
| --- | --- |
| [ReviewStudio](https://support.reviewstudio.com/home/uploading-and-reviewing-photography-image-content) zeigt eigene Sterne neben dem Durchschnitt und bietet einen Sternfilter. | Die Einzelstimmen bleiben abrufbar. Ein Mittelwert von drei würde den Konflikt zwischen eins und fünf verdecken. |
| [Capture One Live](https://support.captureone.com/hc/en-us/articles/4404366517393-Capture-One-Live-FAQ) lässt mehrere Personen dieselbe Bewertung überschreiben und bietet einen Filter für kommentierte Fotos. | Eigene Sterne und jede Kundenstimme getrennt halten. Wer zuletzt klickt, entscheidet nur über seine eigene Wertung. |
| [Pic-Time](https://help.pic-time.com/en/articles/7915288-how-do-i-use-the-photo-filters-to-organize-photos) unterscheidet beim Filtern Sterne aus dem Bearbeitungsprogramm, Favoriten und die Kundenauswahl. | Auswahl, Sterne und Kommentare getrennt anbieten. Alle drei lassen sich in Arciva auf dasselbe Bild beziehen. |
| [Frame.io](https://help.frame.io/en/articles/9105278-comments-panel-overview) filtert nach Person, Annotation und Lesestatus. Ein Klick auf einen Kommentar hebt die Markierung hervor. Erledigen ist eine eigene Aktion. | Gesehen und erledigt getrennt behandeln. Vom konkreten Hinweis unmittelbar zur Bildstelle führen. |

Die Quellen beschreiben einzelne Funktionen der Anbieter. Die kombinierte Suche nach eigenen und fremden Sternen samt markiertem Wunsch ist der Vorschlag für Arciva. Grundlage sind die verlinkten Hilfeseiten und der [aktuelle Arciva-Code](design.md#starting-point). Die Fremdprodukte wurden nicht praktisch getestet.

## Empfohlene Reihenfolge

1. **Projekt und Galerie.** Den Sechs-Foto-Test vollständig umsetzen, einschließlich reiner Sternebewertungen, des Hinweises in der App, der Galerie ohne Projekt und des Sprungs zum Bild. Der bestehende Link funktioniert weiter.
2. **Gesamte Mediathek.** Dieselben Kriterien über alle Seiten anwenden, als intelligentes Album speichern und beim Öffnen neu auswerten. Ein Album „Zur Retusche“ kann damit von selbst kürzer werden.
3. **Nach dem Praxistest entscheiden.** Lohnt eine Abkürzung „Kunde bewertet niedriger als ich“? Reicht die Galerie als Einheit für „neu“, oder muss jedes Bild einzeln als gelesen gelten? Eine Volltextsuche in Kommentaren, E-Mail und Push-Benachrichtigungen bleiben zunächst außen vor.

Für den Praxistest bekommt ein Fotograf die sechs Bilder und die Frage am Anfang. Der Test gelingt, wenn er ohne Öffnen des Besucherlinks Foto 01 findet, Leas Wunsch erledigt und die Markierung über „Erledigte Wünsche“ wiederfindet. Seine fünf Sterne, Bens Wertung und die Originaldatei bleiben unverändert.

[Technischer Entwurf](design.md) · [Vorgeschlagene Anforderungen](proposal.md) · [Arbeitspakete und Tests](tasks.md)
