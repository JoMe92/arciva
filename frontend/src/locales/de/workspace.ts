import type { Texts } from '../../shared/i18n'

const texts: Texts = {
  // Comparing feedback in the project
  'New feedback in {n} gallery': 'Neue Rückmeldung in {n} Galerie',
  'New feedback in {n} galleries': 'Neue Rückmeldungen in {n} Galerien',
  'Client rating of {n} star': 'Kundenbewertung mit {n} Stern',
  'Client rating of {n} stars': 'Kundenbewertung mit {n} Sternen',
  '{n} client rating': '{n} Kundenbewertung',
  '{n} client ratings': '{n} Kundenbewertungen',
  'Photo version {version} · now {current}': 'Fotoversion {version} · jetzt {current}',
  'Matches filter': 'Passt zum Filter',
  'Matching open requests ({count})': 'Passende offene Wünsche ({count})',
  'Everyone with the current gallery link can read your reply.':
    'Alle mit dem aktuellen Galerielink können deine Antwort lesen.',
  'Show matching feedback': 'Passende Rückmeldungen anzeigen',
  'Show all feedback': 'Alle Rückmeldungen anzeigen',
  'Client feedback unavailable': 'Kundenfeedback nicht verfügbar',
  'Loading client feedback…': 'Kundenfeedback wird geladen…',
  'Client feedback may be out of date. The last results are still shown.':
    'Das Kundenfeedback ist möglicherweise veraltet. Du siehst die letzten Ergebnisse.',
  'Refresh client feedback before applying this to all matches.':
    'Aktualisiere das Kundenfeedback, bevor du diese Aktion auf alle Treffer anwendest.',
  'This photo no longer matches the filter.': 'Dieses Foto passt nicht mehr zum Filter.',
  'Next match': 'Nächster Treffer',
  '{n} match left': 'Noch {n} Treffer',
  '{n} matches left': 'Noch {n} Treffer',
  'The requested photo is hidden by the filters.': 'Die Filter blenden das gewünschte Foto aus.',
  'The requested photo is no longer in this project.':
    'Das gewünschte Foto ist nicht mehr in diesem Projekt.',
  'Clear filters and open photo': 'Filter zurücksetzen und Foto öffnen',
  'Show completed requests': 'Erledigte Wünsche anzeigen',
  // features/workspace/components/PerspectiveControls.tsx
  'Both ¦ directions': 'Beides',
  'Find lines': 'Linien finden',
  Lines: 'Linien',
  'Draw lines': 'Linien zeichnen',
  '“Proportions” makes the photo wider or taller again if straightening has squashed it.':
    '„Proportionen“ macht das Foto wieder breiter oder höher, wenn das Aufrichten es gestaucht hat.',
  '+ Upright line': '+ Senkrechte',
  '+ Level line': '+ Waagerechte',
  'Remove lines': 'Linien entfernen',
  'Change lines': 'Linien ändern',
  Proportions: 'Proportionen',
  // features/workspace/components/tools/GeometryGroup.tsx
  'By hand': 'Von Hand',
  'Straighten buildings with lines': 'Gebäude mit Linien aufrichten',
  // features/workspace/perspective
  Perspective: 'Perspektive',
  'Looking for lines…': 'Linien werden gesucht…',
  'The lines replace the angle of the crop and the sliders “By hand”: these are at 0 now. What you change from here comes on top.':
    'Die Linien ersetzen den Winkel des Zuschnitts und die Regler „Von Hand“: Diese stehen jetzt auf 0. Was du ab hier änderst, kommt dazu.',
  'The photo follows the four lines, more are not possible. Drag their ends.':
    'Das Foto folgt den vier Linien, mehr sind nicht möglich. Zieh an ihren Enden.',
  'No clear lines found. Draw them along edges yourself.':
    'Keine deutlichen Linien gefunden. Zieh sie selbst an Kanten entlang.',
  'One line is too short. Pull its ends further apart.':
    'Eine Linie ist zu kurz. Zieh ihre Enden weiter auseinander.',
  'Two lines are too close to each other. Move them further apart.':
    'Zwei Linien liegen zu nah beieinander. Schieb sie weiter auseinander.',
  'These lines contradict each other. Move one of them, or remove it.':
    'Diese Linien widersprechen sich. Verschieb eine davon oder entferne sie.',
  'This would distort the photo too much. Choose less strength, or move a line.':
    'Das würde das Foto zu stark verzerren. Wähl weniger Stärke oder verschieb eine Linie.',
  'These lines lean too much to become straight. Move one of them.':
    'Diese Linien sind zu schräg, um gerade zu werden. Verschieb eine davon.',
  'The photo follows the lines. Tap a line to move its ends.':
    'Das Foto folgt den Linien. Tippe eine Linie an, um ihre Enden zu bewegen.',
  'Drag the ends of the chosen line, or draw another one.':
    'Zieh an den Enden der gewählten Linie, oder zieh noch eine.',
  'One more line, and the photo becomes straight. Tap a line to move its ends.':
    'Noch eine Linie, dann wird das Foto gerade. Tippe eine Linie an, um ihre Enden zu bewegen.',
  'Leaning walls?': 'Schiefe Wände?',
  'This photo is straightened with lines.': 'Dieses Foto ist mit Linien ausgerichtet.',
  'One more line, and the photo becomes straight.': 'Noch eine Linie, dann wird das Foto gerade.',
  'Choose what should become straight, then draw lines on the photo.':
    'Wähl, was gerade werden soll, und zieh dann Linien auf dem Foto.',
  'Draw two lines along edges that should be upright.':
    'Zieh zwei Linien an Kanten entlang, die senkrecht sein sollen.',
  'Draw two lines along edges that should be level.':
    'Zieh zwei Linien an Kanten entlang, die waagerecht sein sollen.',
  'Draw two to four lines along edges that should be upright or level.':
    'Zieh zwei bis vier Linien an Kanten entlang, die senkrecht oder waagerecht sein sollen.',
  'Remove upright line {value}': 'Senkrechte {value} entfernen',
  'Remove level line {value}': 'Waagerechte {value} entfernen',
  'Start of upright line {value}': 'Anfang der Senkrechten {value}',
  'End of upright line {value}': 'Ende der Senkrechten {value}',
  'Start of level line {value}': 'Anfang der Waagerechten {value}',
  'End of level line {value}': 'Ende der Waagerechten {value}',
  // features/workspace/components/BrushControls.tsx
  Strength: 'Stärke',
  Size: 'Größe',
  'Soft edge': 'Weiche Kante',
  // features/workspace/components/ChangeableFacts.tsx
  'Change {label}: {value}': '{label} ändern: {value}',
  // features/workspace/components/Common.tsx
  'Color {value}': 'Farbe: {value}',
  'No matches so far': 'Bisher keine Treffer',
  'No matches': 'Keine Treffer',
  'Not all photos are loaded yet. Matching photos appear here as soon as they are.':
    'Es sind noch nicht alle Fotos geladen. Passende Fotos erscheinen hier, sobald sie da sind.',
  'No photo has these words. The search by meaning looks at what the photos show.':
    'Kein Foto enthält diese Wörter. Die Suche nach Bedeutung achtet darauf, was auf den Fotos zu sehen ist.',
  // features/workspace/components/CompareButton.tsx
  'Hold to show the original': 'Gedrückt halten, um das Original zu sehen',
  'Hold to show the original (B)': 'Gedrückt halten, um das Original zu sehen (B)',
  Original: 'Original',
  'Before and after side by side': 'Vorher und nachher nebeneinander',
  'Before and after side by side (Y)': 'Vorher und nachher nebeneinander (Y)',
  // features/workspace/components/CompareDialog.tsx
  '{length} compared photos': '{length} verglichene Fotos',
  'Compare photos': 'Fotos vergleichen',
  'Back to the project': 'Zurück zum Projekt',
  'Compare {length} photos': '{length} Fotos vergleichen',
  'Zoom out': 'Verkleinern',
  'Zoom out (−)': 'Verkleinern (−)',
  'Fit the photo (Z)': 'Ganzes Foto zeigen (Z)',
  'Show at {percent}': 'Mit {percent} zeigen',
  'Look closely': 'Genau ansehen',
  '{action} (Z)': '{action} (Z)',
  'Zoom out (-)': 'Verkleinern (-)',
  'Fit the photos': 'Fotos einpassen',
  'Fit the photos (0)': 'Fotos einpassen (0)',
  Fit: 'Einpassen',
  'Zoom in': 'Vergrößern',
  'Zoom in (+)': 'Vergrößern (+)',
  'Take {name} out of the comparison': '{name} aus dem Vergleich nehmen',
  'Take out of the comparison': 'Aus dem Vergleich nehmen',
  'Rate {n} star': 'Mit {n} Stern bewerten',
  'Rate {n} stars': 'Mit {n} Sternen bewerten',
  Pick: 'Behalten',
  Reject: 'Aussortieren',
  // features/workspace/components/CropControls.tsx
  Crop: 'Zuschneiden',
  'Crop ¦ part of the edits': 'Zuschnitt',
  'Own ratio': 'Eigenes Seitenverhältnis',
  Ratio: 'Verhältnis',
  'Width of the ratio': 'Breite im Verhältnis',
  'Height of the ratio': 'Höhe im Verhältnis',
  'Aspect ratio': 'Seitenverhältnis',
  'Turn frame': 'Rahmen drehen',
  Angle: 'Winkel',
  Reset: 'Zurücksetzen',
  'Lines on the photo. Tab goes to their ends, arrow keys move them.':
    'Linien auf dem Foto. Tab geht zu ihren Enden, die Pfeiltasten verschieben sie.',
  // features/workspace/components/CropFrame.tsx
  'Crop frame. Arrow keys move it, Shift and arrow keys resize it.':
    'Zuschneiderahmen. Die Pfeiltasten verschieben ihn, mit Umschalt ändern sie seine Größe.',
  // features/workspace/components/CullingRows.tsx
  '{n} star ({n})': '{n} Stern ({n})',
  '{n} stars ({n})': '{n} Sterne ({n})',
  'Pick (P)': 'Behalten (P)',
  'Reject (X)': 'Aussortieren (X)',
  'Color label': 'Farbmarkierung',
  '{tag} label': 'Farbmarkierung {tag}',
  // features/workspace/components/EditsComing.tsx
  'Your edits will show in a moment…': 'Deine Bearbeitung ist gleich zu sehen…',
  // features/workspace/components/ImportDialog.tsx
  'Keep Arciva open until all photos are imported.':
    'Lass Arciva geöffnet, bis alle Fotos importiert sind.',
  'Show more ({hidden} left)': 'Mehr anzeigen (noch {hidden})',
  'Photos in {name}': 'Fotos in {name}',
  'The folder could not be read. Drop it here instead.':
    'Der Ordner konnte nicht gelesen werden. Zieh ihn stattdessen hierher.',
  'No folder was opened. If you chose one, drop it here instead.':
    'Es wurde kein Ordner geöffnet. Falls du einen ausgewählt hast, zieh ihn stattdessen hierher.',
  'The browser cannot open this folder. Drop it here instead.':
    'Der Browser kann diesen Ordner nicht öffnen. Zieh ihn stattdessen hierher.',
  'Add more': 'Mehr hinzufügen',
  'Where the photos come from': 'Woher die Fotos kommen',
  'From this device': 'Von diesem Gerät',
  'Choose photos and videos to upload': 'Fotos und Videos zum Hochladen auswählen',
  'A whole folder': 'Ein ganzer Ordner',
  'With all folders in it. The browser then asks whether this page may view the files, as Arciva looks for the photos in them.':
    'Mit allen Unterordnern. Der Browser fragt danach, ob diese Seite die Dateien ansehen darf, weil Arciva darin nach Fotos sucht.',
  'With all folders in it, such as a year with its months':
    'Mit allen Unterordnern, etwa ein Jahr mit seinen Monaten',
  'Memory card or drive': 'Speicherkarte oder Laufwerk',
  'Looking for photos…': 'Fotos werden gesucht…',
  'Connect it, and choose its folder DCIM': 'Anschließen und den Ordner DCIM auswählen',
  'From the library': 'Aus der Mediathek',
  'Photos that are already in Arciva': 'Fotos, die schon in Arciva sind',
  'Drop photos, videos or folders here': 'Fotos, Videos oder Ordner hierher ziehen',
  '1 file is no photo or video and was left out.':
    '1 Datei ist kein Foto oder Video und wurde ausgelassen.',
  '{n} files are no photos or videos and were left out.':
    '{n} Dateien sind keine Fotos oder Videos und wurden ausgelassen.',
  'Could not be read: {value} and {value2} more': 'Nicht lesbar: {value} und {value2} weitere',
  'Could not be read: {value}': 'Nicht lesbar: {value}',
  'Drop to add the photos': 'Loslassen, um die Fotos hinzuzufügen',
  'Folder to import': 'Ordner für den Import',
  // features/workspace/components/ImportFromCard.tsx
  'Import from a card or drive': 'Von Karte oder Laufwerk importieren',
  'There are no photos or videos in this folder. On most cards, they are in the folder DCIM.':
    'In diesem Ordner sind keine Fotos oder Videos. Auf den meisten Karten liegen sie im Ordner DCIM.',
  'Leave it empty to add the photos to the library only.':
    'Leer lassen, um die Fotos nur zur Mediathek hinzuzufügen.',
  'Leave it empty to put the photos into “{name}”.':
    'Leer lassen, um die Fotos in „{name}“ zu legen.',
  'Arciva can only copy a card to this phone from Android 10 on.':
    'Arciva kann eine Karte erst ab Android 10 auf dieses Handy kopieren.',
  'The phone has only {value} left. That is not enough for the photos of this card.':
    'Auf dem Handy sind nur noch {value} frei. Das reicht nicht für die Fotos dieser Karte.',
  'The photos are copied to this phone. Each copy is compared with the card.':
    'Die Fotos werden auf dieses Handy kopiert. Jede Kopie wird mit der Karte verglichen.',
  'Copy to this phone first': 'Zuerst auf dieses Handy kopieren',
  'Each copy is compared with the card. You can then take the card out, and the photos are sent later with Wi-Fi.':
    'Jede Kopie wird mit der Karte verglichen. Danach kannst du die Karte herausnehmen, und die Fotos werden später im WLAN gesendet.',
  'The phone has only {value} left, so the photos are sent directly from the card.':
    'Auf dem Handy sind nur noch {value} frei. Deshalb werden die Fotos direkt von der Karte gesendet.',
  'Nothing is deleted or changed on the card.':
    'Auf der Karte wird nichts gelöscht oder verändert.',
  // features/workspace/components/ImportFromLibrary.tsx
  'Adding…': 'Wird hinzugefügt…',
  'Add {value}': '{value} hinzufügen',
  'Please try again.': 'Bitte versuche es erneut.',
  'Add from the library': 'Aus der Mediathek hinzufügen',
  // features/workspace/components/InspectorPanel.tsx
  'Use adjustments': 'Bearbeitung übernehmen',
  'Show less': 'Weniger anzeigen',
  'Show more': 'Mehr anzeigen',
  'AI suggests': 'KI-Vorschlag',
  ', pick': ', behalten',
  'Color Label': 'Farbmarkierung',
  Choice: 'Auswahl',
  'Photo panel': 'Fotobereich',
  'Collapse photo panel': 'Fotobereich einklappen',
  Tools: 'Werkzeuge',
  'Key data': 'Eckdaten',
  'Loading details…': 'Details werden geladen…',
  'Select a photo from the gallery to inspect its details.':
    'Wähle ein Foto aus, um seine Details zu sehen.',
  'Also in': 'Auch in',
  'All metadata': 'Alle Metadaten',
  'The file has no other metadata.': 'Die Datei hat keine weiteren Metadaten.',
  'Select a photo to review metadata.': 'Wähle ein Foto aus, um seine Metadaten zu sehen.',
  'Videos can be watched, rated and exported, but not edited.':
    'Videos kannst du ansehen, bewerten und exportieren, aber nicht bearbeiten.',
  'Photo panel rail': 'Eingeklappter Fotobereich',
  'Expand photo panel': 'Fotobereich ausklappen',
  Metadata: 'Metadaten',
  'Use adjustments of {name}': 'Bearbeitung aus {name} übernehmen',
  // features/workspace/components/LayerTemplates.tsx
  Templates: 'Vorlagen',
  'From Arciva': 'Von Arciva',
  'Your templates': 'Deine Vorlagen',
  'Name of the template': 'Name der Vorlage',
  'Move forward': 'Nach vorn',
  'Move back': 'Nach hinten',
  'No room for more layers': 'Kein Platz für weitere Ebenen',
  'Delete the template': 'Vorlage löschen',
  '“{name}” will be deleted for good. Layers that were made from it stay.':
    '„{name}“ wird endgültig gelöscht. Ebenen, die daraus entstanden sind, bleiben.',
  'Your templates could not be loaded.': 'Deine Vorlagen konnten nicht geladen werden.',
  'You can save a layer as your own template in its menu ⋮.':
    'Du kannst eine Ebene in ihrem Menü ⋮ als eigene Vorlage speichern.',
  // features/workspace/layers/portrait.ts
  'Facial skin': 'Gesichtshaut',
  Eyes: 'Augen',
  Eyebrows: 'Augenbrauen',
  Lips: 'Lippen',
  Hair: 'Haare',
  Clothing: 'Kleidung',
  'Person {number} · {area}': 'Person {number} · {area}',
  'Adding portrait layers': 'Porträtebenen hinzufügen',
  'Adding portrait layers…': 'Porträtebenen werden hinzugefügt…',
  // features/workspace/components/PortraitPicker.tsx
  'Arciva could not find the portrait areas.': 'Arciva konnte die Porträtbereiche nicht erkennen.',
  'No face found': 'Kein Gesicht gefunden',
  'Choose Brush under Tools to paint the mask yourself.':
    'Wähle unter „Werkzeuge“ den Pinsel, um die Maske selbst zu malen.',
  'Looking for portrait areas…': 'Porträtbereiche werden gesucht…',
  'The first time, your server downloads about 22 MB.':
    'Beim ersten Mal lädt dein Server etwa 22 MB herunter.',
  'Person {number}': 'Person {number}',
  'Each selected area gets its own layer.': 'Pro ausgewähltem Bereich eine Ebene.',
  'Room for {n} more layer.': 'Noch Platz für {n} Ebene.',
  'Room for {n} more layers.': 'Noch Platz für {n} Ebenen.',
  'Create {n} layer': '{n} Ebene anlegen',
  'Create {n} layers': '{n} Ebenen anlegen',
  'Create layers': 'Ebenen anlegen',
  'Selected areas': 'Ausgewählte Bereiche',
  'Detected areas': 'Erkannte Bereiche',
  // features/workspace/components/SaveTemplate.tsx
  'Save as a template': 'Als Vorlage speichern',
  'Save as a template…': 'Als Vorlage speichern…',
  'Save the template': 'Vorlage speichern',
  'What to save': 'Was gespeichert wird',
  'This layer': 'Diese Ebene',
  'All {length} layers': 'Alle {length} Ebenen',
  'Saved are the edits, the opacity, the kind of the mask and the brush.':
    'Gespeichert werden Bearbeitung, Deckkraft, Art der Maske und Pinsel.',
  'What you painted and the found objects belong to this photo and are not saved.':
    'Was du gemalt hast und die gefundenen Objekte gehören zu diesem Foto und werden nicht gespeichert.',
  'What you painted belongs to this photo and is not saved.':
    'Was du gemalt hast, gehört zu diesem Foto und wird nicht gespeichert.',
  'The found object belongs to this photo and is not saved.':
    'Das gefundene Objekt gehört zu diesem Foto und wird nicht gespeichert.',
  '“{name}” is under “New layer” now.': '„{name}“ ist jetzt unter „Neue Ebene“.',
  // features/workspace/layers/templates.ts
  'Dodge & Burn': 'Dodge & Burn',
  'Lighten and darken with the brush': 'Mit dem Pinsel aufhellen und abdunkeln',
  'Paint softly. Every stroke adds a little.': 'Male sanft. Jeder Strich verstärkt ein wenig.',
  Lighten: 'Aufhellen',
  Darken: 'Abdunkeln',
  'Darken the sky': 'Himmel abdunkeln',
  'With a gradient': 'Mit einem Verlauf',
  'Drag from the top of the sky to where it ends.':
    'Ziehe vom oberen Rand des Himmels bis dorthin, wo er endet.',
  'Brighten a face': 'Gesicht aufhellen',
  'With a circle': 'Mit einem Kreis',
  'Drag from the middle of the face outwards.': 'Ziehe von der Mitte des Gesichts nach außen.',
  'Softer skin': 'Haut weicher',
  'With the brush': 'Mit dem Pinsel',
  'Paint over the skin, and leave out eyes and lips.':
    'Male über die Haut, aber nicht über Augen und Lippen.',
  'Clearer eyes': 'Augen betonen',
  'With a small brush': 'Mit einem kleinen Pinsel',
  'Paint over the colored part of the eyes.': 'Male über den farbigen Teil der Augen.',
  // With a place to break the word, as a tile on a phone is narrower than it.
  'Bring back highlights': 'Lichter zurück\u00ADholen',
  'Only where it is bright': 'Nur wo es hell ist',
  'Paint roughly over the bright places. The dark ones stay.':
    'Male grob über die hellen Stellen. Die dunklen bleiben.',
  'Mute the background': 'Hinter\u00ADgrund ent\u00ADsättigen',
  'All but an object': 'Alles außer einem Objekt',
  'Tap the object that keeps its colors.': 'Tippe auf das Objekt, das seine Farben behält.',
  '{length} layers': '{length} Ebenen',
  // features/workspace/layers/PhotoToolOverlay.tsx
  'Drag over the photo. It is strongest where you begin.':
    'Ziehe über das Foto. Wo du beginnst, ist die Wirkung am stärksten.',
  'Drag from the middle of the place outwards.': 'Ziehe von der Mitte der Stelle nach außen.',
  'Put the gradient on the photo': 'Verlauf auf das Foto legen',
  'Put the circle on the photo': 'Kreis auf das Foto legen',
  // features/workspace/components/MaskTools.tsx
  'What the brush does with the light': 'Was der Pinsel mit dem Licht macht',
  'Change between both (O)': 'Zwischen beiden wechseln (O)',
  'Tones that change': 'Welche Töne sich ändern',
  // features/workspace/components/LayersTool.tsx
  'All but the object': 'Alles außer dem Objekt',
  'Areas of the mask': 'Bereiche der Maske',
  'Bright or dark places': 'Helle oder dunkle Stellen',
  'Choose a tool to change the mask.': 'Wähle ein Werkzeug, um die Maske zu ändern.',
  'Change only a part of the photo.': 'Ändere nur einen Teil des Fotos.',
  'Another area of this kind': 'Weiterer Bereich dieser Art',
  'Opacity of the layer': 'Deckkraft der Ebene',
  'A tap adds, or takes away what is covered.':
    'Tippen nimmt dazu oder nimmt weg, was erfasst ist.',
  'Without: {area}': 'Ohne: {area}',
  'Only where: {area}': 'Nur wo: {area}',
  'Choose the tool that takes away.': 'Wähle, womit du etwas wegnimmst.',
  'Covers the photo in a color where the layer applies (M)':
    'Färbt das Foto dort ein, wo die Ebene wirkt (M)',
  'Drag the handles on the photo.': 'Zieh an den Griffen im Foto.',
  'For example a face': 'Zum Beispiel ein Gesicht',
  'For example the sky': 'Zum Beispiel der Himmel',
  'Invert this area': 'Diesen Bereich umkehren',
  'More for the mask': 'Mehr zur Maske',
  'New layer': 'Neue Ebene',
  'Only this part': 'Nur dieser Teil',
  'Only where another area is as well': 'Nur dort, wo auch ein anderer Bereich ist',
  'Paint it yourself': 'Selbst malen',
  'Places of one color': 'Stellen in einer Farbe',
  'Show mask': 'Maske zeigen',
  'Tap it in the photo': 'Im Foto antippen',
  'The whole object': 'Das ganze Objekt',
  'This layer edits the whole photo. A tool limits it to a part.':
    'Diese Ebene bearbeitet das ganze Foto. Ein Werkzeug begrenzt sie auf einen Teil.',
  'What do you want to edit?': 'Was möchtest du bearbeiten?',
  'What the tools do': 'Was die Werkzeuge tun',
  'When to show the mask': 'Wann die Maske zu sehen ist',
  'Without a mask': 'Ohne Maske',
  'Color negative': 'Farbnegativ',
  'B&W negative': 'S/W-Negativ',
  Slide: 'Dia',
  'No changes': 'Keine Änderungen',
  '{n} change': '{n} Änderung',
  '{n} changes': '{n} Änderungen',
  'Whole photo': 'Ganzes Foto',
  'No more than {MAX_LAYERS} layers': 'Höchstens {MAX_LAYERS} Ebenen',
  'Add layer “{name}”': 'Ebene „{name}“ hinzufügen',
  'Color of the mask': 'Farbe der Maske',
  'Copy mask from': 'Maske kopieren von',
  'Copy mask from…': 'Maske kopieren von…',
  'Which mask should “{name}” get?': 'Welche Maske soll „{name}“ bekommen?',
  'Invert mask': 'Maske umkehren',
  'Clear mask': 'Maske leeren',
  'Double-click to rename': 'Doppelklick zum Umbenennen',
  'Move {name}': '{name} verschieben',
  'Drag, or use the arrow keys': 'Ziehen, oder die Pfeiltasten nehmen',
  Layers: 'Ebenen',
  'Show {name}': '{name} anzeigen',
  'Show or hide layer': 'Ebene ein- oder ausblenden',
  Layer: 'Ebene',
  'Working…': 'Einen Moment…',
  'Rename layer': 'Ebene umbenennen',
  'Move up': 'Nach oben',
  'Move down': 'Nach unten',
  'Duplicate layer': 'Ebene duplizieren',
  'Delete layer': 'Ebene löschen',
  'Name of the layer': 'Name der Ebene',
  Opacity: 'Deckkraft',
  'Drag the handles on the photo. The first one marks full strength.':
    'Zieh an den Griffen im Foto. Der erste markiert, bis wohin die volle Stärke gilt.',
  '(inverted)': '(umgekehrt)',
  'Delete {name}': '{name} löschen',
  Brush: 'Pinsel',
  'Mask tools': 'Maskenwerkzeuge',
  // features/workspace/components/tools/LayersGroup.tsx
  Mask: 'Maske',
  Paint: 'Malen',
  'Size of the object': 'Größe des Objekts',
  'Chosen color': 'Gewählte Farbe',
  // features/workspace/components/LoadingPhotos.tsx
  '{loaded} of {all} files loaded…': '{loaded} von {all} Dateien geladen…',
  '{loaded} files loaded, more are coming…': '{loaded} Dateien geladen, weitere folgen…',
  // shared/api/looks.ts, shared/api/layerPresets.ts
  'Update Arciva on the server to change saved looks.':
    'Aktualisiere Arciva auf dem Server, um gespeicherte Looks zu ändern.',
  'Update Arciva on the server to save templates for layers.':
    'Aktualisiere Arciva auf dem Server, um Vorlagen für Ebenen zu speichern.',

  // features/workspace/components/LookDialog.tsx
  'Save look': 'Look speichern',
  'Name and group': 'Name und Gruppe',
  'Update “{name}”': '„{name}“ aktualisieren',
  Update: 'Aktualisieren',
  'There is a look with this name. It will be replaced.':
    'Es gibt schon einen Look mit diesem Namen. Er wird ersetzt.',
  Group: 'Gruppe',
  'What belongs to it': 'Was dazugehört',
  'The edits of this photo together with its look “{name}”, as you see them now. Its crop, layers and retouching stay with it.':
    'Die Bearbeitung dieses Fotos zusammen mit seinem Look „{name}“, so wie du es gerade siehst. Zuschnitt, Ebenen und Retusche bleiben beim Foto.',
  'Fine details can look slightly different, because “{name}” also changes sharpness or clarity.':
    'Feine Details können etwas anders aussehen, weil „{name}“ auch Schärfe oder Klarheit ändert.',
  'Arciva has a look with this name itself. Choose another one.':
    'Arciva hat selbst einen Look mit diesem Namen. Wähle einen anderen.',
  'New group…': 'Neue Gruppe…',
  'Name of the group': 'Name der Gruppe',
  'The edits of this photo. Its crop, layers and retouching stay with it.':
    'Die Bearbeitung dieses Fotos. Zuschnitt, Ebenen und Retusche bleiben beim Foto.',
  'Photos that have this look already stay as they are.':
    'Fotos, die diesen Look schon haben, bleiben unverändert.',
  'The look could not be saved. {message}': 'Der Look konnte nicht gespeichert werden. {message}',
  // features/workspace/components/LooksTool.tsx
  Look: 'Look',
  'All ¦ looks': 'Alle',
  'Own ¦ looks': 'Eigene',
  'None ¦ look': 'Ohne',
  'Groups of looks': 'Gruppen von Looks',
  'Only in this photo': 'Nur in diesem Foto',
  'Strength: {name}': 'Stärke: {name}',
  '+ Save…': '+ Speichern…',
  '+ Save look…': '+ Look speichern…',
  'Go to the strength': 'Zur Stärke',
  'Strength {value}. Go to the slider': 'Stärke {value}. Zum Regler',
  'Edit the photo first, then save its edits as a look.':
    'Bearbeite zuerst das Foto und speichere dann die Bearbeitung als Look.',
  'Change name and group…': 'Name und Gruppe ändern…',
  'Update with this photo…': 'Mit diesem Foto aktualisieren…',
  'Takes over the edits of the open photo': 'Übernimmt die Bearbeitung des offenen Fotos',
  '“{name}” is saved.': '„{name}“ ist gespeichert.',
  '“{name}” will be deleted for good. Photos that have it stay as they are.':
    '„{name}“ wird endgültig gelöscht. Fotos mit diesem Look bleiben unverändert.',
  'You have no looks of your own yet. Edit a photo, then save its edits as a look.':
    'Du hast noch keine eigenen Looks. Bearbeite ein Foto und speichere die Bearbeitung als Look.',
  'The look could not be deleted.': 'Der Look konnte nicht gelöscht werden.',
  'Your looks could not be loaded.': 'Deine Looks konnten nicht geladen werden.',
  'Delete {name} for good': '{name} endgültig löschen',
  '“{name}” will be deleted for good.': '„{name}“ wird endgültig gelöscht.',
  'Look from the assistant': 'Look vom Assistenten',
  'Look from the assistant…': 'Look vom Assistenten…',
  'Like another picture…': 'Wie ein anderes Bild…',
  'Attach the picture to the message': 'Hänge das Bild an die Nachricht an',
  'In the style of…': 'Im Stil von…',
  'Write the name of a photographer': 'Schreibe den Namen einer Fotografin oder eines Fotografen',
  'Give this photo the look of the picture I attach':
    'Gib diesem Foto den Look des Bildes, das ich anhänge',
  'Develop this photo in the style of': 'Entwickle dieses Foto im Stil von',
  // features/workspace/components/MobileComponents.tsx
  'Export ¦ short': 'Export',
  Use: 'Übernehmen',
  Compare: 'Vergleichen',
  'so far': 'bisher',
  Workspace: 'Arbeitsbereich',
  '{count} rejected hidden. Show': '{count} aussortiert und ausgeblendet. Anzeigen',
  '{count} hidden': '{count} ausgeblendet',
  '{count} rejected hidden · <0>Show</0>': '{count} aussortiert und ausgeblendet · <0>Anzeigen</0>',
  'Tap photos to select': 'Zum Auswählen auf Fotos tippen',
  '{suggestion}. Use it': '{suggestion}. Übernehmen',
  'Use AI ratings for {photos}': 'KI-Bewertungen für {photos} übernehmen',
  'Your own ratings stay': 'Deine eigenen Bewertungen bleiben',
  ', with pick': ', mit „Behalten“',
  Cull: 'Fotos sichten',
  'Actions for these photos': 'Aktionen für diese Fotos',
  Actions: 'Aktionen',
  // features/workspace/components/PasteEditsDialog.tsx
  'Paste some edits': 'Bearbeitung teilweise einfügen',
  'To {count} photos': 'In {count} Fotos',
  Paste: 'Einfügen',
  'Edits to paste': 'Was eingefügt wird',
  'These are the edits of the copied photo. They replace the same edits of the selected photos, all others stay.':
    'Das sind die Bearbeitungen des kopierten Fotos. Sie ersetzen die gleichen Bearbeitungen der ausgewählten Fotos, alle anderen bleiben.',
  // features/workspace/components/PhotoFinderFields.tsx
  'The search is not available right now, so it is not applied.':
    'Die Suche ist gerade nicht verfügbar und wird deshalb nicht angewendet.',
  // features/workspace/components/PhotoTonesPanel.tsx
  'Histogram, from dark to bright': 'Histogramm, von dunkel nach hell',
  'Histogram (H)': 'Histogramm (H)',
  Histogram: 'Histogramm',
  // features/workspace/components/CurveEditor.tsx
  Curve: 'Kurve',
  Input: 'Eingang',
  Output: 'Ausgang',
  'Delete point': 'Punkt löschen',
  'Point {number}: {input} becomes {output}': 'Punkt {number}: aus {input} wird {output}',
  'Press on the line to add a point.': 'Drücke auf die Linie, um einen Punkt zu setzen.',
  '{name}, changed': '{name}, geändert',
  'Brightness of the photo': 'Helligkeit des Fotos',
  'Black {word}': 'Schwarz {word}',
  'White {word}': 'Weiß {word}',
  'Marks white places in red and black ones in blue (J)':
    'Markiert weiße Stellen rot und schwarze blau (J)',
  'Mark in photo': 'Markieren',
  'Hide the histogram': 'Histogramm ausblenden',
  'Hide (H)': 'Ausblenden (H)',
  // features/workspace/components/ProcessingNotice.tsx
  'Photos are not being processed.': 'Fotos werden gerade nicht verarbeitet.',
  'The worker of the server is not running. Your photos are safe and continue once it runs again.':
    'Der Verarbeitungsdienst des Servers läuft nicht. Deine Fotos sind sicher, und es geht weiter, sobald er wieder läuft.',
  // features/workspace/components/ProfileTool.tsx
  approximated: 'angenähert',
  'Arciva Standard': 'Arciva Standard',
  'The profiles could not be loaded.': 'Die Profile konnten nicht geladen werden.',
  'Loading the profiles…': 'Profile werden geladen…',
  'This RAW file cannot be developed. You see and edit the picture the camera made.':
    'Diese RAW-Datei kann nicht entwickelt werden. Du siehst und bearbeitest das Bild, das die Kamera erzeugt hat.',
  'In camera': 'Kamera',
  'Camera profile': 'Kameraprofil',
  'Arciva does not know the {camera} yet. The colors are those of a similar camera and may be a little off.':
    'Arciva kennt die {camera} noch nicht. Die Farben stammen von einer ähnlichen Kamera und können etwas abweichen.',
  'Arciva does not know this camera yet. The colors are those of a similar camera and may be a little off.':
    'Arciva kennt diese Kamera noch nicht. Die Farben stammen von einer ähnlichen Kamera und können etwas abweichen.',
  'From other cameras of this maker': 'Von anderen Kameras dieses Herstellers',
  'Show {length} from other cameras': '{length} von anderen Kameras anzeigen',
  'v1 · {name}': 'v1 · {name}',
  '≈ marks an approximation. The other profiles were measured from photos.':
    '≈ kennzeichnet eine Annäherung. Die anderen Profile wurden anhand von Fotos gemessen.',
  // features/workspace/components/ProjectGone.tsx
  'Project not found': 'Projekt nicht gefunden',
  'This project does not exist': 'Dieses Projekt gibt es nicht',
  'It was deleted, or it belongs to another account. Photos of a deleted project are in the library or in the trash.':
    'Es wurde gelöscht oder gehört zu einem anderen Konto. Die Fotos eines gelöschten Projekts sind in der Mediathek oder im Papierkorb.',
  // features/workspace/components/QuickFixCurves.tsx
  'Light ¦ luminance': 'Luminanz',
  Channel: 'Kanal',
  Curves: 'Kurven',
  Intensity: 'Intensität',
  'Reset channel': 'Kanal zurücksetzen',
  // features/workspace/components/QuickFixGroup.tsx
  changed: 'geändert',
  'Auto {title}': 'Auto: {title}',
  Auto: 'Auto',
  Changed: 'Geändert',
  'Only for the whole photo': 'Nur für das ganze Foto',
  // features/workspace/components/QuickFixHSL.tsx
  Orange: 'Orange',
  Aqua: 'Aquamarin',
  Magenta: 'Magenta',
  Hue: 'Farbton',
  Saturation: 'Sättigung',
  Luminance: 'Luminanz',
  // features/workspace/components/QuickFixPanel.tsx, parts/ and tools/
  Coarse: 'Grob',
  Fine: 'Fein',
  'B&W': 'S/W',
  Mirror: 'Spiegeln',
  Flip: 'Umklappen',
  Exposure: 'Belichtung',
  Straighten: 'Begradigen',
  'Crop & Align': 'Zuschnitt & Winkel',
  'Noise and color fringes are only for the whole photo.':
    'Rauschen und Farbsäume gibt es nur für das ganze Foto.',
  Looks: 'Looks',
  Profile: 'Profil',
  Levels: 'Tonwerte',
  'Point Color': 'Punktfarbe',
  'Point color': 'Punktfarbe',
  'Black & White': 'Schwarz-Weiß',
  'Color Grading': 'Color-Grading',
  Grading: 'Grading',
  'Split Toning': 'Teiltonung',
  'Split tone': 'Teiltonung',
  'Lookup Table': 'Farbtabelle (LUT)',
  'Detail & Denoise': 'Details & Entrauschen',
  Detail: 'Details',
  Retouch: 'Retusche',
  Grain: 'Körnung',
  Vignette: 'Vignette',
  Geometry: 'Geometrie',
  Versions: 'Versionen',
  Develop: 'Entwickeln',
  'Developing a photo needs a server.': 'Um ein Foto zu entwickeln, braucht es einen Server.',
  'Your server can develop this photo as soon as it has it.':
    'Dein Server kann dieses Foto entwickeln, sobald er es hat.',
  'Is this a scan? Then develop it here.': 'Ist das ein Scan? Dann entwickle ihn hier.',
  'Is this a scan of film? Turn on “Analog photography” to develop it. The switch is also in the menu ⋮.':
    'Ist das ein Scan von Film? Schalte „Analoge Fotografie“ ein, um ihn zu entwickeln. Der Schalter ist auch im Menü ⋮.',
  'Turn on Analog photography': 'Analoge Fotografie einschalten',
  '“Geometry” makes them upright with lines.': '„Geometrie“ richtet sie mit Linien auf.',
  'The photo is not tilted, but its walls run together. {hint}':
    'Das Foto ist nicht schief, aber seine Wände laufen zusammen. {hint}',
  'Its walls run together.': 'Seine Wände laufen zusammen.',
  'Arciva found no clear lines that are tilted. The photo stays as it is.':
    'Arciva hat keine deutlichen schiefen Linien gefunden. Das Foto bleibt, wie es ist.',
  'Straightened by {angle}.': 'Um {angle} begradigt.',
  'The perspective of this photo was set with lines, so the crop stays.':
    'Die Perspektive dieses Fotos ist mit Linien eingestellt, deshalb bleibt der Zuschnitt.',
  'Straightened by {angle}, in place of your crop.':
    'Um {angle} begradigt, anstelle deines Zuschnitts.',
  '{n} photo changed.': '{n} Foto geändert.',
  '{n} photos changed.': '{n} Fotos geändert.',
  'The others have this development already.': 'Die anderen haben diese Entwicklung schon.',
  'The camera was set to “Auto”.': 'Die Kamera stand auf „Auto“.',
  'Select a photo to start adjusting it.': 'Wähle ein Foto aus, um es zu bearbeiten.',
  'Undo (Ctrl+Z)': 'Rückgängig (Strg+Z)',
  'Redo (Ctrl+Shift+Z)': 'Wiederholen (Strg+Umschalt+Z)',
  'Edit all {selectionCount} selected photos':
    'Alle {selectionCount} ausgewählten Fotos bearbeiten',
  'Changes apply to {editedCount} photos.': 'Änderungen gelten für {editedCount} Fotos.',
  'Changes apply only to the open photo.': 'Änderungen gelten nur für das offene Foto.',
  'Updating the photo…': 'Foto wird aktualisiert…',
  Editing: 'Aktive Ebene:',
  Contrast: 'Kontrast',
  Highlights: 'Lichter',
  Shadows: 'Tiefen',
  Whites: 'Weiß',
  Blacks: 'Schwarz',
  Brightness: 'Helligkeit',
  Temperature: 'Temperatur',
  Tint: 'Tönung',
  Vibrance: 'Dynamik',
  'Change crop': 'Zuschnitt ändern',
  'Crop photo': 'Foto zuschneiden',
  'Left and right change places': 'Vertauscht links und rechts',
  'Top and bottom change places': 'Vertauscht oben und unten',
  Sharpness: 'Schärfe',
  'Sharpen Radius': 'Schärferadius',
  'Sharpen only edges': 'Nur Kanten schärfen',
  Texture: 'Struktur',
  Clarity: 'Klarheit',
  Dehaze: 'Dunst entfernen',
  Denoise: 'Entrauschen',
  'Color fringes at edges': 'Farbsäume an Kanten',
  Amount: 'Stärke',
  Midpoint: 'Mittelpunkt',
  Roundness: 'Rundheit',
  Feather: 'Weiche Kante',
  Vertical: 'Vertikal',
  Horizontal: 'Horizontal',
  Distortion: 'Verzeichnung',
  'Lens distortion': 'Objektivverzeichnung',
  'Fine correction': 'Feinkorrektur',
  'Reset removes all edits of this photo.':
    'Zurücksetzen entfernt alle Bearbeitungen dieses Fotos.',
  'This photo has no edits.': 'Dieses Foto ist nicht bearbeitet.',
  'Reset all': 'Alles zurücksetzen',
  'Reset {editedCount} photos': '{editedCount} Fotos zurücksetzen',
  'Removes all edits of {editedCount} photos, with their crops.':
    'Entfernt alle Bearbeitungen von {editedCount} Fotos, auch den Zuschnitt.',
  'These photos have no edits.': 'Diese Fotos haben keine Bearbeitungen.',
  // features/workspace/components/QuickFixSlider.tsx
  '{label} value': 'Wert für {label}',
  '{label} {text}, enter a number': '{label} {text}, Zahl eingeben',
  'Enter a number': 'Zahl eingeben',
  'Reset {label}': '{label} zurücksetzen',
  'Hold to show the photo without {title}': 'Halten zeigt das Foto ohne {title}',
  'All edits': 'Alle Bearbeitungen',
  'Parts of the edits': 'Bereiche der Bearbeitung',
  'Light ¦ brightness': 'Licht',
  'Copy edits (C)': 'Bearbeitung kopieren (C)',
  'Paste edits (V)': 'Bearbeitung einfügen (V)',
  'Painted layers cannot be copied.': 'Gemalte Ebenen lassen sich nicht kopieren.',
  'There are no edits to copy.': 'Es gibt keine Bearbeitung zum Kopieren.',
  'Copy the edits of a photo first.': 'Kopiere zuerst die Bearbeitung eines Fotos.',
  'Edits copied.': 'Bearbeitung kopiert.',
  '{n} painted layer was not copied.': '{n} gemalte Ebene wurde nicht kopiert.',
  '{n} painted layers were not copied.': '{n} gemalte Ebenen wurden nicht kopiert.',
  'Edits pasted to {n} photo.': 'Bearbeitung in {n} Foto eingefügt.',
  'Edits pasted to {n} photos.': 'Bearbeitung in {n} Fotos eingefügt.',
  'The photos have these edits already.': 'Die Fotos haben diese Bearbeitung schon.',
  // features/workspace/components/QuickFixSplitToning.tsx
  Balance: 'Abgleich',
  // features/workspace/components/ReadingFiles.tsx
  'Reading the folder…': 'Ordner wird gelesen…',
  'Waiting for the browser…': 'Warten auf den Browser…',
  'Waiting for the folder…': 'Warten auf den Ordner…',
  'Choose it in the window that has opened.': 'Wähle ihn in dem Fenster, das aufgegangen ist.',
  'Choose a folder. The browser then asks whether this page may view the files.':
    'Wähle einen Ordner. Der Browser fragt danach, ob diese Seite die Dateien ansehen darf.',
  'Agree to it: Arciva only looks for photos and videos in this folder, and nothing is imported before you say so.':
    'Stimme zu: Arciva sucht nur Fotos und Videos in diesem Ordner, und nichts wird importiert, bevor du es sagst.',
  '{n} file found': '{n} Datei gefunden',
  '{n} files found': '{n} Dateien gefunden',
  'Nothing is imported yet. Next, you see all folders and choose what you want.':
    'Noch wird nichts importiert. Gleich siehst du alle Ordner und wählst aus, was du möchtest.',
  'Once you have chosen a folder, the browser looks at every file in it. With thousands of photos, this can take a minute or more.':
    'Wenn du einen Ordner ausgewählt hast, sieht sich der Browser jede Datei darin an. Bei Tausenden Fotos kann das eine Minute oder länger dauern.',
  'It then asks whether to upload the files. Agree to it: Arciva still shows you all folders first, and nothing is imported before you say so.':
    'Danach fragt er, ob die Dateien hochgeladen werden sollen. Stimme zu: Arciva zeigt dir trotzdem erst alle Ordner und importiert nichts, bevor du es bestätigst.',
  'Quicker, and without that question: drop the folder onto this window.':
    'Schneller und ohne diese Frage: Zieh den Ordner auf dieses Fenster.',
  // features/workspace/components/RetouchTool.tsx
  Remove: 'Entfernen',
  'Paint over something, with its shadow, or tap it. What could be behind it takes its place.':
    'Übermale etwas samt Schatten oder tippe es an. An seine Stelle kommt, was dahinter sein könnte.',
  Heal: 'Reparieren',
  'Paint over spots and small things. A similar place replaces them and is fitted to the light around.':
    'Übermale Flecken und kleine Dinge. Eine ähnliche Stelle ersetzt sie und wird an das Licht ringsum angepasst.',
  Clone: 'Klonen',
  'Paint over a place to cover it with an exact copy of another one.':
    'Übermale eine Stelle, um sie mit der genauen Kopie einer anderen zu verdecken.',
  Dust: 'Staub',
  'Finds the spots that dust on the sensor leaves, and covers all of them. Tap a spot to change or delete it, and paint over one that was missed.':
    'Findet die Flecken, die Staub auf dem Sensor hinterlässt, und verdeckt sie alle. Tippe auf einen Fleck, um ihn zu ändern oder zu löschen, und übermale Flecken, die übersehen wurden.',
  'Healed place': 'Reparierte Stelle',
  'Copied place': 'Geklonte Stelle',
  'Removed object': 'Entferntes Objekt',
  'No dust was found.': 'Kein Staub gefunden.',
  '{n} spot covered': '{n} Fleck verdeckt',
  '{n} spots covered': '{n} Flecken verdeckt',
  'Retouch tools': 'Retuschewerkzeuge',
  'What to remove': 'Was entfernt werden soll',
  'Tap an object': 'Objekt antippen',
  'Search again': 'Erneut suchen',
  'Remove dust': 'Staub entfernen',
  'Bring back': 'Zurückholen',
  Sensitivity: 'Empfindlichkeit',
  'Show faint spots': 'Schwache Flecken zeigen',
  'Drag the source on the photo to use another place.':
    'Verschiebe die Quelle im Foto, um eine andere Stelle zu verwenden.',
  '{n} repair': '{n} Reparatur',
  '{n} repairs': '{n} Reparaturen',
  'Delete all': 'Alle löschen',
  // features/workspace/components/Sidebar.tsx
  Sidebar: 'Seitenleiste',
  'Collapse sidebar': 'Seitenleiste einklappen',
  'Only the photos loaded so far': 'Nur die bisher geladenen Fotos',
  'No dates available.': 'Keine Aufnahmedaten vorhanden.',
  'Months of {label}': 'Monate von {label}',
  'Days of {label}': 'Tage von {label}',
  Overview: 'Übersicht',
  'The project details could not be loaded.': 'Die Projektdetails konnten nicht geladen werden.',
  'Loading project details…': 'Projektdetails werden geladen…',
  'Add photos to this project.': 'Füge diesem Projekt Fotos hinzu.',
  'Sidebar rail': 'Eingeklappte Seitenleiste',
  'Expand Project Overview panel': 'Projektübersicht ausklappen',
  'Remove tag {tag}': 'Tag {tag} entfernen',
  'No tags': 'Keine Tags',
  'Add tag': 'Neuer Tag',
  Files: 'Dateien',
  Created: 'Erstellt',
  'Not saved yet. Your text is still here. {updateError}':
    'Noch nicht gespeichert. Dein Text ist noch da. {updateError}',
  // features/workspace/components/Slideshow.tsx
  'Pause (Space)': 'Pause (Leertaste)',
  'Play (Space)': 'Abspielen (Leertaste)',
  'Time for each photo': 'Dauer pro Foto',
  '{value} of {count}': '{value} von {count}',
  '{value} of {count} so far': '{value} von bisher {count}',
  // features/workspace/components/SortSelect.tsx
  'Sort: {label}': 'Sortierung: {label}',
  'Sort ¦ the order': 'Sortierung',
  'The order could not be changed. Please try again.':
    'Die Reihenfolge konnte nicht geändert werden. Bitte versuche es erneut.',
  // features/workspace/components/SplitView.tsx
  Before: 'Vorher',
  After: 'Nachher',
  'Line between before and after': 'Linie zwischen vorher und nachher',
  // features/workspace/components/ToProjectDialog.tsx
  '{value} moved to “{name}”.': '{value} nach „{name}“ verschoben.',
  '{value} added to “{name}”.': '{value} zu „{name}“ hinzugefügt.',
  '“{name}” had the selection already.': '„{name}“ enthielt die Auswahl schon.',
  'Stay here': 'Hier bleiben',
  'Open project': 'Projekt öffnen',
  'Open “{name}” now, or stay in “{sourceName}”?':
    '„{name}“ jetzt öffnen oder in „{sourceName}“ bleiben?',
  'Keep ratings and edits': 'Bewertungen und Bearbeitungen übernehmen',
  'Remove from “{sourceName}”': 'Aus „{sourceName}“ entfernen',
  '“{name}” was created, but the photos could not be added. {error}':
    '„{name}“ wurde erstellt, aber die Fotos konnten nicht hinzugefügt werden. {error}',
  'This project': 'Dieses Projekt',
  // features/workspace/components/ColorWheel.tsx
  'Hue {hue}°, saturation {saturation}': 'Farbton {hue}°, Sättigung {saturation}',
  'Left and right change the hue, up and down the saturation.':
    'Links und rechts ändern den Farbton, hoch und runter die Sättigung.',
  // features/workspace/components/ColorGradingTool.tsx
  'Color, {tones}': 'Farbe, {tones}',
  'Brightness, {tones}': 'Helligkeit, {tones}',
  'Enlarge {label}': '{label} vergrößern',
  'All wheels': 'Alle Räder',
  'Press a name for brightness and exact numbers.':
    'Tippe auf einen Namen für Helligkeit und genaue Zahlen.',
  Blending: 'Überblendung',
  // features/workspace/components/ToneTools.tsx
  Range: 'Bereich',
  'All ¦ tones': 'Gesamt',
  'Channel of the levels': 'Kanal der Tonwerte',
  'Black point': 'Schwarzpunkt',
  'White point': 'Weißpunkt',
  'Darkest tone': 'Dunkelster Ton',
  'Brightest tone': 'Hellster Ton',
  Reds: 'Rottöne',
  Oranges: 'Orangetöne',
  Yellows: 'Gelbtöne',
  Greens: 'Grüntöne',
  Aquas: 'Aquamarintöne',
  Blues: 'Blautöne',
  Purples: 'Lilatöne',
  Magentas: 'Magentatöne',
  'Color filter': 'Farbfilter',
  'None ¦ filter': 'Keiner',
  'Sets how bright each color becomes. You can change it below.':
    'Legt fest, wie hell jede Farbe wird. Unten kannst du es ändern.',
  'Chosen colors': 'Gewählte Farben',
  'Take a color from the photo, and change only colors that are similar to it.':
    'Nimm eine Farbe aus dem Foto auf und ändere nur Farben, die ihr ähnlich sind.',
  'Tap the color in the photo.': 'Tippe im Foto auf die Farbe.',
  'Take a color': 'Farbe aufnehmen',
  'Even out': 'Angleichen',
  'Even out makes similar colors more alike, for example red spots on skin.':
    'Angleichen macht ähnliche Farben einheitlicher, zum Beispiel bei roten Flecken auf der Haut.',
  'Remove this color': 'Diese Farbe entfernen',
  // features/workspace/components/ToneDroppers.tsx, for the levels and curves
  'Pick a tone in the photo': 'Ton im Foto wählen',
  'Choose a place. Its tone becomes a point on the curve that you can drag.':
    'Wähle eine Stelle. Ihr Ton wird ein Punkt auf der Kurve, den du ziehen kannst.',
  'Choose the brightness of a place in the photo': 'Helligkeit einer Stelle im Foto wählen',
  // features/workspace/components/tools/ColorOrGray.tsx and parts/ColorPart.tsx
  'Color or black and white': 'Farbe oder Schwarz-Weiß',
  Toning: 'Tonung',
  'Mix ¦ of colors': 'Mischer',
  'Changes which colors there are to mix.': 'Ändert, welche Farben es zu mischen gibt.',
  'A black and white negative has no colors to change or to mix. You can tone it.':
    'Ein Schwarz-Weiß-Negativ hat keine Farben, die sich ändern oder mischen lassen. Tonen geht.',
  'Use a color profile': 'Farbprofil verwenden',
  'The profile “{name}” has already taken the colors out of this photo, so there is nothing to change or to mix.':
    'Das Profil „{name}“ hat diesem Foto die Farben schon genommen. Es gibt nichts zu ändern oder zu mischen.',
  'The whole photo is black and white, so this layer has no colors to change or to mix.':
    'Das ganze Foto ist schwarz-weiß. Diese Ebene hat keine Farben, die sich ändern oder mischen lassen.',
  'Temperature and tint can still color its grays.':
    'Temperatur und Tönung können seine Grautöne noch färben.',
  'Set colors aside': 'Farbwerte zurücklegen',
  'Remove the look': 'Look entfernen',
  'This tool needs an update of the server. An older one would lose what you set here.':
    'Dieses Werkzeug braucht ein Update des Servers. Ein älterer würde verlieren, was du hier einstellst.',
  'Grain like film needs an update of the server. The simple grain works.':
    'Korn wie bei Film braucht ein Update des Servers. Das einfache Korn geht.',
  'Lines need an update of the server. What you set by hand works.':
    'Linien brauchen ein Update des Servers. Was du von Hand einstellst, geht.',
  'The server needs an update to save this edit. Until then, it stays on this device.':
    'Der Server braucht ein Update, um diese Bearbeitung zu speichern. Bis dahin bleibt sie auf diesem Gerät.',
  'The look “{name}” takes {share} of the colors out of this photo, after all tools here. This includes toning.':
    'Der Look „{name}“ nimmt diesem Foto {share} der Farben, und zwar nach allen Werkzeugen hier. Das gilt auch für eine Tonung.',
  'Saturation, vibrance, HSL or point colors of this photo still change its grays. Set aside, they only come back with “Color”.':
    'Sättigung, Dynamik, HSL oder Punktfarben dieses Fotos ändern noch seine Grautöne. Zurückgelegt kommen sie erst mit „Farbe“ wieder.',
  // features/workspace/components/tools/ExposureGroup.tsx
  Midtones: 'Mitteltöne',
  'Exposure changes all tones, as more light would. Midtones leaves black and white as they are.':
    'Belichtung ändert alle Töne, wie mehr Licht. Mitteltöne lässt Schwarz und Weiß, wie sie sind.',
  // features/workspace/components/TopBar.tsx
  Videos: 'Videos',
  'Back to projects': 'Zurück zu den Projekten',
  'Picks only': 'Nur behaltene',
  'Filters, {filterCount} active': 'Filter, {filterCount} aktiv',
  'Analog photography': 'Analoge Fotografie',
  'Develop film scans': 'Filmscans entwickeln',
  'Undo last edit': 'Letzte Bearbeitung rückgängig machen',
  'Compare {selectedCount} photos': '{selectedCount} Fotos vergleichen',
  'Slideshow of {n} photo': 'Diashow mit {n} Foto',
  'Slideshow of {n} photos': 'Diashow mit {n} Fotos',
  'Next photo after rating': 'Nach dem Bewerten weiter',
  'Rename project': 'Projekt umbenennen',
  Breadcrumb: 'Navigationspfad',
  'Thumbnail size': 'Größe der Vorschaubilder',
  'Compare the selected photos (Shift + C)': 'Ausgewählte Fotos vergleichen (Umschalt + C)',
  'Automatic corrections': 'Automatische Korrekturen',
  'Export {n} photo': '{n} Foto exportieren',
  'Export {n} photos': '{n} Fotos exportieren',
  'Select at least one photo to export': 'Wähle mindestens ein Foto für den Export aus',
  'Share and print': 'Teilen und drucken',
  'Show {value}{value2}': '{value}{value2} anzeigen',
  'No photos match{value}': 'Keine passenden Fotos{value}',
  'Custom date range': 'Eigener Zeitraum',
  Exports: 'Exporte',
  'Hide rejects': 'Aussortierte ausblenden',
  'Minimum rating': 'Mindestbewertung',
  'Any rating': 'Jede Bewertung',
  'At least {n} star': 'Mindestens {n} Stern',
  'At least {n} stars': 'Mindestens {n} Sterne',
  'No color label': 'Keine Farbmarkierung',
  // features/workspace/ProjectWorkspace.tsx
  'You see the project as you left it. What is new could not be loaded yet.':
    'Du siehst das Projekt so, wie du es verlassen hast. Neues konnte noch nicht geladen werden.',
  // features/workspace/components/VersionsTool.tsx
  'The version could not be saved. {message}':
    'Die Version konnte nicht gespeichert werden. {message}',
  'The version could not be deleted.': 'Die Version konnte nicht gelöscht werden.',
  'The versions could not be loaded.': 'Die Versionen konnten nicht geladen werden.',
  'No connection. Your versions are here again as soon as it is back.':
    'Keine Verbindung. Deine Versionen sind wieder hier, sobald sie zurück ist.',
  'Versions of this photo': 'Versionen dieses Fotos',
  'Save the edits as a version': 'Bearbeitung als Version speichern',
  'With the crop, for this photo in this project.':
    'Samt Zuschnitt, für dieses Foto in diesem Projekt.',
  // features/workspace/components/Views.tsx
  photo: 'Foto',
  Missing: 'Fehlt',
  Picked: 'Behalten',
  Rejected: 'Aussortiert',
  'Open {value}': '{value} öffnen',
  Error: 'Fehler',
  'Could not be processed': 'Verarbeitung fehlgeschlagen',
  'File is incomplete': 'Datei ist unvollständig',
  'Stack of {count} photos': 'Stapel mit {count} Fotos',
  'Close the stack (Shift + S)': 'Stapel schließen (Umschalt + S)',
  'Open the stack (Shift + S)': 'Stapel öffnen (Umschalt + S)',
  'Has adjustments': 'Bearbeitet',
  'Without edits': 'Ohne Bearbeitung',
  'Image paginator': 'Vor und zurück',
  'View {name}': '{name} ansehen',
  'stack of {count} photos': 'Stapel mit {count} Fotos',
  Incomplete: 'Unvollständig',
  'Photo {problem}': 'Foto: {problem}',
  Processing: 'In Arbeit',
  'Asset processing': 'Foto wird verarbeitet',
  'Processing error': 'Fehler bei der Verarbeitung',
  'Missing source': 'Original fehlt',
  Duplicate: 'Duplikat',
  'Duplicate asset': 'Foto ist ein Duplikat',
  'Status: {status}': 'Status: {status}',
  // features/workspace/components/ZoomControls.tsx
  Zoom: 'Zoom',
  'Fit the photo': 'Foto einpassen',
  'Show the controls (F)': 'Bedienelemente anzeigen (F)',
  'Only the photo (F)': 'Nur das Foto (F)',
  // features/workspace/components/photoActions.tsx
  'Print…': 'Drucken…',
  'Social media image': 'Bild für soziale Medien',
  'Social media image…': 'Bild für soziale Medien…',
  'Merge to HDR': 'Zu HDR zusammenfügen',
  'Merge to HDR…': 'Zu HDR zusammenfügen…',
  'Merge to panorama': 'Zum Panorama zusammenfügen',
  'Merge to panorama…': 'Zum Panorama zusammenfügen…',
  'Copy edits': 'Bearbeitung kopieren',
  'Paste edits': 'Bearbeitung einfügen',
  'Paste some edits…': 'Bearbeitung teilweise einfügen…',
  'Close stack': 'Stapel schließen',
  'Open stack': 'Stapel öffnen',
  'Dissolve stack': 'Stapel auflösen',
  'Ctrl + Shift + G': 'Strg + Umschalt + G',
  'Remove from project': 'Aus dem Projekt entfernen',
  'Print {n} photo…': '{n} Foto drucken…',
  'Print {n} photos…': '{n} Fotos drucken…',
  'Share gallery of {n} photo': 'Galerie mit {n} Foto teilen',
  'Share gallery of {n} photos': 'Galerie mit {n} Fotos teilen',
  'Paste edits to {selectedCount} photos': 'Bearbeitung in {selectedCount} Fotos einfügen',
  'Stack {selectedCount} photos': '{selectedCount} Fotos stapeln',
  'Put on top of the stack': 'Oben auf den Stapel legen',
  'Add this photo to project…': 'Dieses Foto zu Projekt hinzufügen…',
  'Add {n} photos to project…': '{n} Fotos zu Projekt hinzufügen…',
  'New project from this photo…': 'Neues Projekt aus diesem Foto…',
  'New project from {n} photos…': 'Neues Projekt aus {n} Fotos…',
  // features/workspace/grain
  'Fine 50': 'Fein 50',
  'Classic 400': 'Klassisch 400',
  'Modern 100': 'Modern 100',
  'Modern 400': 'Modern 400',
  'Pushed 1600': 'Gepusht 1600',
  'Pushed 3200': 'Gepusht 3200',
  'Portrait 160': 'Porträt 160',
  'Portrait 400': 'Porträt 400',
  'Everyday 200': 'Alltag 200',
  'Low light 800': 'Nacht 800',
  'Slide 50': 'Dia 50',
  'Slide 100': 'Dia 100',
  'Daylight 50': 'Tageslicht 50',
  'Daylight 250': 'Tageslicht 250',
  'Tungsten 500': 'Kunstlicht 500',
  'Slide ¦ film': 'Dia',
  'Simple ¦ grain': 'Einfach',
  'None ¦ grain': 'Ohne',
  'Kinds of film': 'Arten von Film',
  'This photo has its own setting instead of the grain of the look “{name}”.':
    'Dieses Foto hat eine eigene Einstellung statt der Körnung vom Look „{name}“.',
  'The look “{name}” brings this grain: {grain}. What you choose or change here takes its place.':
    'Der Look „{name}“ bringt diese Körnung mit: {grain}. Was du hier wählst oder änderst, ersetzt sie.',
  'Use the grain of the look': 'Körnung des Looks verwenden',
  Roughness: 'Rauheit',
  'Film format': 'Filmformat',
  'Medium ¦ film format': 'Mittel',
  'Large ¦ film format': 'Groß',
  'On a larger film, the same grain is smaller in the photo.':
    'Auf größerem Film ist dieselbe Körnung im Foto feiner.',
  'Color share': 'Farbanteil',
  'Loading all pixels of the photo…': 'Alle Pixel des Fotos werden geladen…',
  'Judge grain at {percent}. A smaller picture shows less of it.':
    'Körnung bei {percent} beurteilen. Ein kleineres Bild zeigt weniger davon.',
  'Judge grain at {percent}.': 'Körnung bei {percent} beurteilen.',
  'An export in full size has this grain.': 'Ein Export in voller Größe hat diese Körnung.',
  'This photo has no grain.': 'Dieses Foto hat keine Körnung.',
  'Only the grain. The colors stay.': 'Nur die Körnung. Die Farben bleiben.',
  'Choose a grain, then set its strength here.':
    'Wähle eine Körnung. Hier stellst du dann ihre Stärke ein.',
  'Exposed in little light and developed for longer, which makes the grain coarse.':
    'Bei wenig Licht belichtet und länger entwickelt, darum ist das Korn grob.',
  'Film for the warm light of lamps. Here only its grain counts, not its colors.':
    'Film für das warme Licht von Lampen. Hier zählt nur seine Körnung, nicht seine Farben.',
}

export default texts
