import type { Texts } from '../../shared/i18n'

const texts: Texts = {
  // features/workspace/ExportDialog.tsx
  'Export all photos': 'Alle Fotos exportieren',
  'Export all {counted}': 'Alle {counted} exportieren',
  'Export {counted}': '{counted} exportieren',
  'The export failed.': 'Der Export ist fehlgeschlagen.',
  'This device could not share the photos. The download still works.':
    'Dieses Gerät konnte die Fotos nicht teilen. Herunterladen geht trotzdem.',
  'Export ready': 'Export fertig',
  'in a ZIP archive': 'in einem ZIP-Archiv',
  'It goes to the folder arciva-exports of your storage at home.':
    'Das Foto kommt in den Ordner arciva-exports auf deinem Speicher zu Hause.',
  'They go to the folder arciva-exports of your storage at home.':
    'Die Fotos kommen in den Ordner arciva-exports auf deinem Speicher zu Hause.',
  'It goes to the folder arciva-exports of your storage at home, as soon as it is connected again. This has to be within a day.':
    'Das Foto kommt in den Ordner arciva-exports auf deinem Speicher zu Hause, sobald er wieder verbunden ist. Das muss innerhalb eines Tages sein.',
  'They go to the folder arciva-exports of your storage at home, as soon as it is connected again. This has to be within a day.':
    'Die Fotos kommen in den Ordner arciva-exports auf deinem Speicher zu Hause, sobald er wieder verbunden ist. Das muss innerhalb eines Tages sein.',
  'The download has started.': 'Der Download hat begonnen.',
  'Send it to an app, or save it to the photos of this device.':
    'Sende es an eine App oder speichere es in den Fotos dieses Geräts.',
  'Send them to an app, or save them to the photos of this device.':
    'Sende sie an eine App oder speichere sie in den Fotos dieses Geräts.',
  'Share or save to photos': 'Teilen oder in Fotos speichern',
  'Download again': 'Erneut herunterladen',
  'Exporting…': 'Wird exportiert…',
  'Cancel export': 'Export abbrechen',
  'Exported photos': 'Exportierte Fotos',
  '{completed} of {total} photos': '{completed} von {total} Fotos',
  'Not all photos are loaded yet. The export can start as soon as they are.':
    'Es sind noch nicht alle Fotos geladen. Sobald sie da sind, kann der Export beginnen.',
  'Export as JPEG': 'Als JPEG exportieren',
  'Without a connection, this phone exports JPEG files with your edits.':
    'Ohne Verbindung exportiert dieses Handy JPEG-Dateien mit deinen Bearbeitungen.',
  'Only settings and presets for quality and size are available. Videos, location, watermarks and contact sheets need a server.':
    'Du kannst nur Qualität und Größe einstellen und passende Vorgaben wählen. Videos, Aufnahmeort, Wasserzeichen und Kontaktabzüge brauchen einen Server.',
  'The server will export the photos with the settings below.':
    'Der Server exportiert die Fotos mit den folgenden Einstellungen.',
  'Largest available size': 'Maximale Auflösung',
  'Up to {DEVICE_MEGAPIXELS} megapixels from originals on this phone or {DEVICE_EDGE} px from previews.':
    'Bis zu {DEVICE_MEGAPIXELS} Megapixel bei Originalen auf diesem Handy oder {DEVICE_EDGE} px bei Vorschaubildern.',
  Purpose: 'Zweck',
  'With a frame or filled, for posts and stories: 4:5, 3:4, 1:1, 9:16':
    'Mit Rahmen oder formatfüllend, für Beiträge und Storys: 4:5, 3:4, 1:1, 9:16',
  'With my edits<0>From the project it was added to last</0>':
    'Mit meiner Bearbeitung<0>Aus dem Projekt, zu dem es zuletzt hinzugefügt wurde</0>',
  'With my edits<0>From the project each photo was added to last</0>':
    'Mit meinen Bearbeitungen<0>Aus dem Projekt, zu dem das jeweilige Foto zuletzt hinzugefügt wurde</0>',
  'Include where it was taken': 'Mit Aufnahmeort',
  'Include where they were taken': 'Mit Aufnahmeorten',
  'Store on the storage at home<0>In the folder arciva-exports, instead of a download</0>':
    'Auf dem Speicher zu Hause ablegen<0>Im Ordner arciva-exports, statt als Download</0>',
  'Own settings': 'Eigene Einstellungen',
  'Name of the preset': 'Name der Vorgabe',
  'A server preset has this name. Choose another name.':
    'Eine Vorgabe für den Server hat schon diesen Namen. Wähle einen anderen.',
  'Delete preset “{name}”…': 'Vorgabe „{name}“ löschen…',
  'Delete the preset': 'Vorgabe löschen',
  'The preset “{name}” will be deleted for good.': 'Die Vorgabe „{name}“ wird endgültig gelöscht.',
  'Save as preset…': 'Als Vorgabe speichern…',
  'You find the files in a folder at home.': 'Du findest die Dateien in einem Ordner zu Hause.',
  'You get an image file.': 'Du bekommst eine Bilddatei.',
  'You get image files.': 'Du bekommst Bilddateien.',
  'You get a ZIP archive with all files.': 'Du bekommst ein ZIP-Archiv mit allen Dateien.',
  // features/workspace/ExportSettingsForm.tsx
  'None ¦ text': 'Kein Text',
  'None ¦ contact sheet': 'Keiner',
  White: 'Weiß',
  Black: 'Schwarz',
  Off: 'Aus',
  'Choose between {MIN_LONG_EDGE} and {MAX_LONG_EDGE} px.':
    'Wähle zwischen {MIN_LONG_EDGE} und {MAX_LONG_EDGE} px.',
  'Choose between {MIN_FILE_KB} and {MAX_FILE_KB} KB.':
    'Wähle zwischen {MIN_FILE_KB} und {MAX_FILE_KB} KB.',
  'As the original': 'Wie das Original',
  'Original and number': 'Original und Nummer',
  'Date and number': 'Datum und Nummer',
  'Project and number': 'Projekt und Nummer',
  '{value} is unknown.': '{value} ist unbekannt.',
  'AVIF files are smaller than JPEG.': 'AVIF-Dateien sind kleiner als JPEG.',
  Quality: 'Qualität',
  'JPEG quality': 'JPEG-Qualität',
  'Longest side in pixels': 'Längste Seite in Pixeln',
  'Original size': 'Originalgröße',
  'Contact sheet': 'Kontaktabzug',
  PDF: 'PDF',
  'Pairs of RAW and JPEG': 'Paare aus RAW und JPEG',
  'Use the JPEG of the camera': 'JPEG der Kamera verwenden',
  'Develop the RAW file': 'RAW-Datei entwickeln',
  'Largest file in KB': 'Maximale Dateigröße in KB',
  'No limit': 'Keine Grenze',
  'Sharpen for the output': 'Für die Ausgabe schärfen',
  Low: 'Niedrig',
  Standard: 'Standard',
  High: 'Hoch',
  '“High” is for matte paper.': '„Hoch“ ist für mattes Papier.',
  'File names': 'Dateinamen',
  'Own pattern': 'Eigenes Muster',
  'Pattern of the names': 'Muster für die Namen',
  'Possible: {value}': 'Möglich: {value}',
  Watermark: 'Wasserzeichen',
  'Place of the watermark': 'Position des Wasserzeichens',
  'Bottom right': 'Unten rechts',
  'Bottom left': 'Unten links',
  'Top right': 'Oben rechts',
  'Top left': 'Oben links',
  Centre: 'Mitte',
  'Colour of the watermark': 'Farbe des Wasserzeichens',
  'Width of the watermark': 'Breite des Wasserzeichens',
  'Opacity of the watermark': 'Deckkraft des Wasserzeichens',
  // features/workspace/MergeDialog.tsx
  'Arciva takes the shape that fits.': 'Arciva nimmt die passende Form.',
  'Keeps lines straight.': 'Linien bleiben gerade.',
  Cylinder: 'Zylinder',
  'For wide panoramas.': 'Für breite Panoramen.',
  Sphere: 'Kugel',
  'For several rows.': 'Für mehrere Reihen.',
  'Could not show the preview.': 'Die Vorschau konnte nicht angezeigt werden.',
  'The photo could not be made.': 'Das Foto konnte nicht erstellt werden.',
  'Merging…': 'Wird zusammengefügt…',
  Merge: 'Zusammenfügen',
  'Preview of the merged photo': 'Vorschau des zusammengefügten Fotos',
  'Making a preview…': 'Vorschau wird erstellt…',
  Shape: 'Form',
  'Stack the photos below the new one': 'Fotos unter dem neuen stapeln',
  'The new photo is a JPEG next to the others, which stay as they are. Their edits are not used.':
    'Das neue Foto ist ein JPEG neben den anderen, die bleiben, wie sie sind. Ihre Bearbeitungen werden nicht verwendet.',
  'The new photo is a JPEG next to the others, which stay as they are.':
    'Das neue Foto ist ein JPEG neben den anderen, die bleiben, wie sie sind.',
  // features/workspace/PhotoMenu.tsx
  Stack: 'Stapeln',
  // features/workspace/PrintDialog.tsx
  'Finished photos': 'Fertige Fotos',
  'The pages could not be made.': 'Die Seiten konnten nicht erstellt werden.',
  'This device could not share the pages. The download still works.':
    'Dieses Gerät konnte die Seiten nicht teilen. Herunterladen geht trotzdem.',
  'Ready to print': 'Bereit zum Drucken',
  'Open the PDF and print it from there. Choose <0>Actual size</0> or 100 %, so that the margins are right.':
    'Öffne das PDF und drucke es von dort. Wähle <0>Tatsächliche Größe</0> oder 100 %, damit die Ränder stimmen.',
  'Open PDF': 'PDF öffnen',
  'Share or print': 'Teilen oder drucken',
  'Making the pages…': 'Seiten werden erstellt…',
  '{completed} of {value}': '{completed} von {value}',
  'Print {value}': '{value} drucken',
  'Create PDF': 'PDF erstellen',
  'Your edits are not shown here, but printed.':
    'Deine Bearbeitungen sind hier nicht zu sehen, werden aber gedruckt.',
  Paper: 'Papier',
  Portrait: 'Hochformat',
  Landscape: 'Querformat',
  'Photos per page': 'Fotos pro Seite',
  'Below each photo': 'Unter jedem Foto',
  Nothing: 'Nichts',
  'File name': 'Dateiname',
  Margin: 'Rand',
  'Space between photos': 'Abstand zwischen Fotos',
  'Turn photos to use the paper better': 'Fotos drehen, um das Papier besser zu nutzen',
  'There is no room for the photos. Choose fewer photos per page, a smaller margin or larger paper.':
    'Die Fotos passen nicht auf die Seite. Wähle weniger Fotos pro Seite, einen kleineren Rand oder größeres Papier.',
  'The first page': 'Die erste Seite',
  // features/workspace/ProjectWorkspace.tsx
  'Developing {done} of {all}…': '{done} von {all} werden entwickelt…',
  'The selected photos are developed already.': 'Die ausgewählten Fotos sind schon entwickelt.',
  '“Film development” is now under “Edit”, in the part “Develop”.':
    '„Filmentwicklung“ ist jetzt unter „Bearbeiten“ im Bereich „Entwickeln“.',
  'Could not be changed. {message}': 'Das konnte nicht geändert werden. {message}',
  '{value} removed from “{projectName}”. Still in the library.':
    '{value} aus „{projectName}“ entfernt. Weiterhin in der Mediathek.',
  '{width} pixels': '{width} Pixel',
  'Not all photos are loaded yet. Please try again when the list is complete.':
    'Es sind noch nicht alle Fotos geladen. Bitte versuche es erneut, wenn die Liste vollständig ist.',
  'Unknown month': 'Unbekannter Monat',
  'Unknown day': 'Unbekannter Tag',
  'Untitled asset': 'Unbenanntes Foto',
  'Project id missing': 'Projekt-ID fehlt',
  'Unable to rename project': 'Das Projekt konnte nicht umbenannt werden',
  'Unable to update project details': 'Die Projektdetails konnten nicht geändert werden',
  'Undone: {description}': 'Rückgängig gemacht: {description}',
  'Done again: {description}': 'Wiederholt: {description}',
  'The stack could not be changed. {message}': 'Der Stapel konnte nicht geändert werden. {message}',
  'Everything is saved.': 'Alles ist gespeichert.',
  'A photo': '1 Foto',
  '{which} could not be saved. {reason}': 'Nicht gespeichert: {which}. {reason}',
  'A photo was also edited on another device. The later edits are shown, and the others are among its versions.':
    'Ein Foto wurde auch auf einem anderen Gerät bearbeitet. Du siehst die spätere Bearbeitung, die andere findest du unter seinen Versionen.',
  '{n} photos were also edited on another device. The later edits are shown, and the others are among their versions.':
    '{n} Fotos wurden auch auf einem anderen Gerät bearbeitet. Du siehst die späteren Bearbeitungen, die anderen findest du unter ihren Versionen.',
  'Quick Fix Adjustment': 'Bearbeitung',
  'Reset all edits': 'Alle Bearbeitungen zurücksetzen',
  'Edits of {n} photo removed.': 'Bearbeitungen von {n} Foto entfernt.',
  'Edits of {n} photos removed.': 'Bearbeitungen von {n} Fotos entfernt.',
  'The adjustments in “{name}” are the same.': 'Die Bearbeitung in „{name}“ ist identisch.',
  'Adjustments of “{name}” applied.': 'Bearbeitung aus „{name}“ übernommen.',
  'The adjustments of “{name}” could not be loaded.':
    'Die Bearbeitung aus „{name}“ konnte nicht geladen werden.',
  'Look “{name}”': 'Look „{name}“',
  'Strength of “{name}”': 'Stärke von „{name}“',
  'Strength of the table': 'Stärke der Tabelle',
  'Remove look': 'Look entfernen',
  '“{name}” also set the camera profile in “Develop”.':
    '„{name}“ hat auch das Kameraprofil in „Entwickeln“ gesetzt.',
  '“{name}” only has a camera profile, which changes nothing but RAW photos.':
    '„{name}“ hat nur ein Kameraprofil. Das ändert nur RAW-Fotos.',
  'Apply version': 'Version anwenden',
  'The photos could not be changed.': 'Die Fotos konnten nicht geändert werden.',
  'The photos could not be changed. {reason}': 'Die Fotos konnten nicht geändert werden. {reason}',
  'Remove photos': 'Fotos entfernen',
  Calibrate: 'Kalibrieren',
  '{value} calibrated.': '{value} kalibriert.',
  'Unable to load metadata': 'Die Metadaten konnten nicht geladen werden',
  '{length} selected photos': '{length} ausgewählte Fotos',
  'Detail view': 'Einzelansicht',
  'Use development': 'Entwicklung übernehmen',
  '{actionCount} of {length}{soFar} selected': '{actionCount} von {length}{soFar} ausgewählt',
  '{picked} picked': '{picked} behalten',
  'The photos could not be loaded.': 'Die Fotos konnten nicht geladen werden.',
  'The server did not answer as expected. Nothing was changed or deleted.':
    'Der Server hat nicht wie erwartet geantwortet. Es wurde nichts geändert oder gelöscht.',
  'No photos in this project yet': 'Noch keine Fotos in diesem Projekt',
  'Import photos from this device, or add some from your library.':
    'Importiere Fotos von diesem Gerät oder füge welche aus deiner Mediathek hinzu.',
  'Back to all photos': 'Zurück zu allen Fotos',
  'Back to photos': 'Zurück zu den Fotos',
  Collapsed: 'Eingeklappt',
  'Resize Project Overview panel': 'Breite der Projektübersicht ändern',
  'Resize photo panel': 'Breite des Fotobereichs ändern',
  'Something went wrong. Please close this and try again.':
    'Etwas ist schiefgegangen. Bitte schließe das Fenster und versuche es erneut.',
  'The new photo is being made. It takes a moment.':
    'Das neue Foto wird erstellt. Das dauert einen Moment.',
  // features/workspace/SkippedPhotos.tsx
  '{value} could not be read and was left out: <0>{value2}</0> and {more} more':
    '{value} konnte nicht gelesen werden und wurde ausgelassen: <0>{value2}</0> und {more} weitere',
  '{value} could not be read and were left out: <0>{value2}</0> and {more} more':
    '{value} konnten nicht gelesen werden und wurden ausgelassen: <0>{value2}</0> und {more} weitere',
  '{value} could not be read and was left out: <0>{value2}</0>':
    '{value} konnte nicht gelesen werden und wurde ausgelassen: <0>{value2}</0>',
  '{value} could not be read and were left out: <0>{value2}</0>':
    '{value} konnten nicht gelesen werden und wurden ausgelassen: <0>{value2}</0>',
  // features/workspace/activeFilters.ts
  '“{search}”': '„{search}“',
  'No color': 'Ohne Farbmarkierung',
  'Without JPEG': 'Ohne JPEG',
  'Without RAW': 'Ohne RAW',
  'Without videos': 'Ohne Videos',
  'Without exports': 'Ohne Exporte',
  'With rejects': 'Mit aussortierten',
  // features/workspace/autoActions.ts
  horizon: 'Horizont',
  exposure: 'Belichtung',
  'White balance': 'Weißabgleich',
  'All corrections': 'Alle Korrekturen',
  'white balance': 'Weißabgleich',
  // features/workspace/builtInLooks.ts
  Vivid: 'Kräftig',
  Warm: 'Warm',
  Faded: 'Verblasst',
  Mono: 'Mono',
  Cool: 'Kühl',
  'Golden light': 'Goldenes Licht',
  Pastel: 'Pastell',
  'Strong ¦ look': 'Hart',
  'Soft ¦ look': 'Weich',
  'Dark sky': 'Dunkler Himmel',
  'Portrait film': 'Porträtfilm',
  'Slide film ¦ look': 'Diafilm',
  'Instant picture': 'Sofortbild',
  // features/workspace/lookSteps.ts
  'Levels and curves': 'Tonwerte und Kurven',
  'Sharpness and clarity': 'Schärfe und Klarheit',
  // features/workspace/cropUtils.ts
  Free: 'Frei',
  Own: 'Eigenes',
  // features/workspace/deviceExport.ts
  'The canvas could not be saved': 'Das Bild konnte nicht gespeichert werden',
  'Failed to fetch image ({status})': 'Das Bild konnte nicht geladen werden ({status})',
  'Could not get a canvas': 'Der Browser stellt keine Zeichenfläche bereit',
  'These photos are not on this phone.': 'Diese Fotos sind nicht auf diesem Handy.',
  // features/workspace/exportPresets.ts
  'To share': 'Zum Teilen',
  'JPEG, up to 2048 px. Small and quick to send.':
    'JPEG, bis 2048 px. Klein und schnell verschickt.',
  'Full size': 'Volle Größe',
  'JPEG with all pixels. For printing and keeping.':
    'JPEG mit allen Pixeln. Zum Drucken und Aufbewahren.',
  'To edit further': 'Zum Weiterbearbeiten',
  'TIFF without loss. Large files for other programs.':
    'TIFF ohne Verluste. Große Dateien für andere Programme.',
  'Preset name required': 'Die Vorgabe braucht einen Namen',
  // features/workspace/film/FilmTool.tsx
  'Turns all scans that are not developed into photos':
    'Macht aus allen Scans, die noch nicht entwickelt sind, Fotos',
  'Turns the scan of a negative into a photo': 'Macht aus dem Scan eines Negativs ein Foto',
  'Developing…': 'Wird entwickelt…',
  'Develop all {photos} shown': 'Alle {photos} der Liste entwickeln',
  'Use for the whole roll ({n} other)': 'Für die ganze Rolle ({n} weiteres Foto)',
  'Use for the whole roll ({n} others)': 'Für die ganze Rolle ({n} weitere Fotos)',
  'Choose a place in the photo that should be white.':
    'Wähle eine Stelle im Foto, die weiß sein soll.',
  'Choose a place in the photo that should be black: best the clear edge of the film, beside the picture.':
    'Wähle eine Stelle im Foto, die schwarz sein soll: am besten den klaren Filmrand neben dem Bild.',
  'Choose a place in the photo that should be black.':
    'Wähle eine Stelle im Foto, die schwarz sein soll.',
  Positive: 'Positiv',
  'Film data of {selectionCount} photos…': 'Filmdaten von {selectionCount} Fotos…',
  'Develop film': 'Film entwickeln',
  'Arciva finds the picture in the scan, crops it, and turns a negative into a photo. The scan itself does not change.':
    'Arciva findet das Bild im Scan, schneidet es zu und macht aus einem Negativ ein Foto. Der Scan selbst bleibt unverändert.',
  'Kind of film': 'Art des Films',
  'Black and white of the film': 'Schwarz und Weiß des Films',
  'Room in the shadows': 'Spielraum in den Tiefen',
  'Room in the highlights': 'Spielraum in den Lichtern',
  'This photo still has contrast or saturation from an earlier version of this tool.':
    'Dieses Foto hat noch Kontrast oder Sättigung aus einer früheren Version dieses Werkzeugs.',
  'Remove contrast and saturation': 'Kontrast und Sättigung entfernen',
  'Exposure, contrast and colors follow in “Light” and “Color”.':
    'Belichtung, Kontrast und Farben folgen unter „Licht“ und „Farbe“.',
  'Develop {selectionCount}': '{selectionCount} entwickeln',
  'Develop photo': 'Foto entwickeln',
  'Finds brightness and colors again': 'Ermittelt Helligkeit und Farben neu',
  'Develop again': 'Neu entwickeln',
  'Show scan': 'Scan zeigen',
  'Removes the development. The crop stays.': 'Entfernt die Entwicklung. Der Zuschnitt bleibt.',
  'Back to the scan': 'Zurück zum Scan',
  'Development profile': 'Entwicklungsprofil',
  'Pick black': 'Schwarz wählen',
  'Pick white': 'Weiß wählen',
  'The place you pick becomes neutral.': 'Die gewählte Stelle wird neutral.',
  'For black, pick the clear edge of the film, beside the picture.':
    'Nimm für Schwarz den klaren Filmrand neben dem Bild.',
  'Use this development for {n} other': 'Entwicklung für {n} weiteres Foto übernehmen',
  'Use this development for {n} others': 'Entwicklung für {n} weitere Fotos übernehmen',
  'The same values for a whole roll keep its photos alike, for example in one light.':
    'Mit den gleichen Werten für die ganze Rolle wirken ihre Fotos einheitlich, zum Beispiel bei gleichem Licht.',
  'Film development': 'Filmentwicklung',
  // features/workspace/film/ProfileChoice.tsx
  'The films and styles are approximations by Arciva, not measurements, and not made by the makers of the films.':
    'Die Filme und Stile sind Annäherungen von Arciva, keine Messungen, und stammen nicht von den Filmherstellern.',
  'Print style': 'Stil des Abzugs',
  // features/workspace/film/filmThumb.ts
  'The browser could not store the picture': 'Der Browser konnte das Bild nicht speichern',
  // features/workspace/film/profiles.ts
  'Warm 200': 'Warm 200',
  'Lively 400': 'Lebhaft 400',
  'Landscape 100': 'Landschaft 100',
  'Fresh 200': 'Frisch 200',
  'Green 400': 'Grün 400',
  'Tungsten 800': 'Kunstlicht 800',
  'Vivid 50': 'Kräftig 50',
  'Neutral 100': 'Neutral 100',
  'Cool 100': 'Kühl 100',
  'Classic 64': 'Klassisch 64',
  'Soft 400': 'Weich 400',
  'Classic 125': 'Klassisch 125',
  'Low light 3200': 'Nacht 3200',
  'Crisp 100': 'Klar 100',
  'Warm and golden, with strong yellows and reds': 'Warm und golden, mit kräftigem Gelb und Rot',
  'Bright and lively, a little warm': 'Hell und lebendig, etwas warm',
  'Soft, with natural skin and calm colors': 'Weich, mit natürlichen Hauttönen und ruhigen Farben',
  'Clear and very colorful, for landscapes': 'Klar und sehr farbig, für Landschaften',
  'Light and fresh, with cool greens': 'Hell und frisch, mit kühlem Grün',
  'Strong greens and cool shadows': 'Kräftiges Grün und kühle Schatten',
  'Blue shadows, for artificial light': 'Blaue Schatten, für Kunstlicht',
  'Very strong colors and deep blacks': 'Sehr kräftige Farben und tiefes Schwarz',
  'Neutral and clear': 'Neutral und klar',
  'Clean colors, a little cool': 'Saubere Farben, etwas kühl',
  'Rich reds and dark, warm shadows': 'Sattes Rot und dunkle, warme Schatten',
  'Strong contrast and deep blacks': 'Starker Kontrast und tiefes Schwarz',
  'Fine steps and clear highlights': 'Feine Abstufungen und klare Lichter',
  'Soft contrast with open shadows': 'Weicher Kontrast mit offenen Schatten',
  'Balanced, with a classic look': 'Ausgewogen, mit klassischer Wirkung',
  'Pale blacks, for little light': 'Blasses Schwarz, für wenig Licht',
  'Crisp middle tones and dark skies': 'Klare Mitteltöne und dunkler Himmel',
  'Portrait ¦ photo of a person': 'Porträt',
  Flat: 'Flach',
  'All tones, little contrast. A start for own edits':
    'Alle Töne, wenig Kontrast. Als Ausgangspunkt für eigene Bearbeitungen',
  'Lab print': 'Laborabzug',
  'Clear contrast and clean colors, as from a photo lab':
    'Klarer Kontrast und saubere Farben, wie aus dem Fotolabor',
  'Soft, with calm colors and warm skin': 'Weich, mit ruhigen Farben und warmen Hauttönen',
  'Strong colors and deep blacks, for landscapes':
    'Kräftige Farben und tiefes Schwarz, für Landschaften',
  Golden: 'Golden',
  'Warm and yellow, like holiday photos of the nineties':
    'Warm und gelb, wie Urlaubsfotos aus den Neunzigern',
  'Cool green': 'Kühles Grün',
  'Cool shadows and fresh greens': 'Kühle Tiefen und frisches Grün',
  Cinema: 'Kino',
  'Muted, blue shadows and warm light, like a film copy':
    'Gedämpft, blaue Tiefen und warmes Licht, wie eine Kinokopie',
  'Faded print': 'Verblasster Abzug',
  'Pale, with gray blacks, like an old print': 'Blass, mit grauem Schwarz, wie ein alter Abzug',
  'Normal paper': 'Normales Papier',
  'Balanced contrast, neutral tone': 'Ausgewogener Kontrast, neutraler Ton',
  'Hard paper': 'Hartes Papier',
  'High contrast, for thin negatives': 'Hoher Kontrast, für dünne Negative',
  'Warm paper': 'Warmtonpapier',
  'Cream whites and brown blacks': 'Cremiges Weiß und bräunliches Schwarz',
  Selenium: 'Selen',
  'Deep blacks with a touch of violet': 'Tiefes Schwarz mit einem Hauch Violett',
  Sepia: 'Sepia',
  'Brown tones of an old print': 'Brauntöne eines alten Abzugs',
  Cyanotype: 'Cyanotypie',
  'Prussian blue on white paper': 'Preußischblau auf weißem Papier',
  // features/workspace/film/useFilmDeveloper.ts
  '{value} cropped to the picture.': '{value} auf das Bild zugeschnitten.',
  '{value} developed.': '{value} entwickelt.',
  'No edge was found around the picture.': 'Um das Bild herum wurde kein Rand gefunden.',
  'No edges were found.': 'Es wurden keine Ränder gefunden.',
  'The crop fits already.': 'Der Zuschnitt passt schon.',
  'The crops fit already.': 'Die Zuschnitte passen schon.',
  'Cropped to the picture.': 'Auf das Bild zugeschnitten.',
  'Cropped to the picture, in place of your crop.':
    'Auf das Bild zugeschnitten, anstelle deines Zuschnitts.',
  // features/workspace/layers/PhotoToolOverlay.tsx
  'Drag the points to place the circle.': 'Zieh an den Punkten, um den Kreis zu platzieren.',
  'Drag the points to place the gradient.': 'Zieh an den Punkten, um den Verlauf zu platzieren.',
  'Paint over what is not to be edited.': 'Übermale, was nicht bearbeitet werden soll.',
  'Paint over what you want to edit.': 'Übermale, was du bearbeiten möchtest.',
  'Tap the color that you want to edit.': 'Tippe auf die Farbe, die du bearbeiten möchtest.',
  'This layer is hidden.': 'Diese Ebene ist ausgeblendet.',
  'Move the cross with the arrow keys and press Enter.':
    'Bewege das Kreuz mit den Pfeiltasten und drücke Enter.',
  'Choose the brightness with “From” and “To”.': 'Wähle die Helligkeit mit „Von“ und „Bis“.',
  'Tap what is to be added or taken away.': 'Tippe auf das, was dazukommen oder wegfallen soll.',
  'Tap the object to which the layer is limited.':
    'Tippe auf das Objekt, auf das die Ebene begrenzt wird.',
  'Tap the object that you want to edit.': 'Tippe auf das Objekt, das du bearbeiten möchtest.',
  'Tap the object. Everything around it gets edited.':
    'Tippe auf das Objekt. Bearbeitet wird alles drum herum.',
  'Choose a place that becomes white': 'Stelle wählen, die weiß wird',
  'Choose a place that becomes black': 'Stelle wählen, die schwarz wird',
  Height: 'Höhe',
  'Choose the color of a place in the photo': 'Farbe einer Stelle im Foto wählen',
  'Remove the object at a place': 'Objekt an einer Stelle entfernen',
  'Choose the object at a place': 'Objekt an einer Stelle auswählen',
  'Move the gradient': 'Verlauf verschieben',
  'Full strength up to here': 'Bis hier volle Stärke',
  'No effect from here on': 'Ab hier keine Wirkung',
  'Move the ellipse': 'Ellipse verschieben',
  'Width and angle': 'Breite und Winkel',
  'Dust {value}': 'Staub {value}',
  'Repair {value}': 'Reparatur {value}',
  'Move the source': 'Quelle verschieben',
  // features/workspace/layers/layerState.ts
  Gradient: 'Verlauf',
  Circle: 'Kreis',
  Object: 'Objekt',
  // features/workspace/layers/maskDisplay.ts
  Always: 'Immer',
  'While painting': 'Beim Malen',
  Never: 'Nie',
  // features/workspace/layers/photoPixels.ts
  'The browser has no canvas': 'Der Browser hat keine Zeichenfläche',
  // features/workspace/layers/useEditWork.ts and WorkOnPhoto.tsx
  'Done.': 'Fertig.',
  '{description} did not work.': '„{description}“ hat nicht geklappt.',
  'Cancelled. The photo is as it was.': 'Abgebrochen. Das Foto ist wie vorher.',
  // features/workspace/layers/useLayerKeys.ts
  'The mask is shown.': 'Die Maske ist zu sehen.',
  'The mask is hidden.': 'Die Maske ist ausgeblendet.',
  // features/workspace/layers/useLocalEdits.ts
  'Nothing would be left of the object. Please tap another place.':
    'Vom Objekt bliebe nichts übrig. Bitte tippe auf eine andere Stelle.',
  'Change layer': 'Ebene ändern',
  '{description} did not work. Please try again.':
    '„{description}“ hat nicht geklappt. Bitte versuche es erneut.',
  'Change mask': 'Maske ändern',
  'Change mask of “{name}”': 'Maske von „{name}“ ändern',
  'Move layer': 'Ebene verschieben',
  'Copy mask': 'Maske kopieren',
  'Reset values of layer “{name}”': 'Werte der Ebene „{name}“ zurücksetzen',
  'Values of layer “{name}” reset.': 'Werte der Ebene „{name}“ zurückgesetzt.',
  'Layer “{name}” deleted.': 'Ebene „{name}“ gelöscht.',
  'No room for more areas in this mask. Delete one under “More”, or add a layer.':
    'In dieser Maske ist kein Platz für weitere Bereiche. Lösche einen unter „Mehr“ oder lege eine Ebene an.',
  'Part of the mask deleted.': 'Teil der Maske gelöscht.',
  'Choosing a color': 'Farbe wählen',
  'Choosing a value': 'Wert wählen',
  'Nothing was found here. Please tap another place.':
    'Hier wurde nichts gefunden. Bitte tippe auf eine andere Stelle.',
  'Finding the object': 'Objekt finden',
  'Finding the object…': 'Objekt wird gesucht…',
  'Changing the object': 'Objekt ändern',
  'Nothing was found here. Please paint over it.':
    'Hier wurde nichts gefunden. Bitte übermale die Stelle.',
  Removing: 'Entfernen',
  'Removing the object…': 'Objekt wird entfernt…',
  'Healing the place…': 'Stelle wird repariert…',
  'Copying…': 'Stelle wird geklont…',
  'Looking for dust…': 'Staub wird gesucht…',
  'Removing dust': 'Staub entfernen',
  'Delete dust repairs': 'Staubreparaturen löschen',
  Healing: 'Reparieren',
  Copying: 'Klonen',
  'Change repair': 'Reparatur ändern',
  'Delete repair': 'Reparatur löschen',
  // features/workspace/marks.ts
  '{n} star on {which}': '{n} Stern für {which}',
  '{n} stars on {which}': '{n} Sterne für {which}',
  'stars removed from {which}': 'Sterne von {which} entfernt',
  'label removed from {which}': 'Farbmarkierung von {which} entfernt',
  '{tag} label on {which}': 'Farbmarkierung {tag} für {which}',
  '{which} picked': '{which} behalten',
  '{which} rejected': '{which} aussortiert',
  'pick or reject removed from {which}': 'Auswahl für {which} aufgehoben',
  // features/workspace/modals/SocialMediaExportModal.tsx
  'Share or save': 'Teilen oder speichern',
  Sand: 'Sand',
  Charcoal: 'Anthrazit',
  'Own color': 'Eigene Farbe',
  Fill: 'Füllen',
  Background: 'Hintergrund',
  'Could not load the photo. Close this window and try again.':
    'Das Foto konnte nicht geladen werden. Schließe dieses Fenster und versuche es erneut.',
  'Could not create the image.': 'Das Bild konnte nicht erstellt werden.',
  '{made} of {length}…': '{made} von {length}…',
  'Create {length} images': '{length} Bilder erstellen',
  'Download {length} images': '{length} Bilder herunterladen',
  '{length} photos in one image as {label}, {description}':
    '{length} Fotos in einem Bild als {label}, {description}',
  '{value} as {label}, {description}': '{value} als {label}, {description}',
  '{length} photos': '{length} Fotos',
  'One image each': 'Einzelbilder',
  'All in one image': 'Alle in einem Bild',
  'Up to {MAX_COLLAGE} photos fit into one image.':
    'In ein Bild passen bis zu {MAX_COLLAGE} Fotos.',
  Section: 'Ausschnitt',
  'Or drag the photo.': 'Oder das Foto verschieben.',
  Border: 'Rand',
  // features/workspace/models/objectModels.ts
  'No answer': 'Keine Antwort',
  'The worker failed': 'Der Hintergrundprozess ist abgestürzt',
  // features/workspace/photoFacts.ts
  unknown: 'unbekannt',
  Yes: 'Ja',
  'Video ({value})': 'Video ({value})',
  Unknown: 'Unbekannt',
  'Roll {roll}': 'Rolle {roll}',
  'Frame {frame}': 'Bild {frame}',
  Dimensions: 'Abmessungen',
  'File type': 'Dateityp',
  Folder: 'Ordner',
  'Export, not the original': 'Export, nicht das Original',
  'File size': 'Dateigröße',
  'Import date': 'Importdatum',
  'could not be processed': 'Verarbeitung fehlgeschlagen',
  'file is incomplete': 'Datei unvollständig',
  'not uploaded': 'nicht hochgeladen',
  ', {count} not uploaded': ', {count} nicht hochgeladen',
  'Not uploaded': 'Nicht hochgeladen',
  'The import ended before this photo arrived. Import the file again to fill this place, or move it to the trash.':
    'Der Import endete, bevor dieses Foto ankam. Importiere die Datei noch einmal, dann füllt sie diesen Platz. Oder lege ihn in den Papierkorb.',
  'The file is empty. If you still have the photo, import it again.':
    'Die Datei ist leer. Falls du das Foto noch hast, importiere es erneut.',
  'macOS makes such files next to photos for its own notes. There is no picture in it, so you can delete it.':
    'macOS legt solche Dateien für eigene Notizen neben Fotos an. Sie enthält kein Bild, du kannst sie also löschen.',
  'This file is no photo or video, although its name looks like one.':
    'Diese Datei ist kein Foto oder Video, auch wenn ihr Name so aussieht.',
  'The picture has more pixels than this server accepts. The file is not damaged. Whoever runs the server can raise the limit.':
    'Das Bild hat mehr Pixel, als dieser Server annimmt. Die Datei ist nicht beschädigt. Wer den Server betreibt, kann die Grenze erhöhen.',
  'The original file is missing.': 'Die Originaldatei fehlt.',
  'The file could not be read. It may be damaged. If you still have the photo, import it again.':
    'Die Datei konnte nicht gelesen werden. Vielleicht ist sie beschädigt. Falls du das Foto noch hast, importiere es erneut.',
  'The file ends too early, so a part of the photo is missing. If you still have it on the memory card, import it again.':
    'Die Datei endet zu früh, deshalb fehlt ein Teil des Fotos. Falls du es noch auf der Speicherkarte hast, importiere es erneut.',
  'The RAW file could not be read completely, so the preview may be missing.':
    'Die RAW-Datei konnte nicht vollständig gelesen werden, deshalb fehlt vielleicht die Vorschau.',
  // features/workspace/photoFinder.ts
  'Newest first': 'Neueste zuerst',
  Newest: 'Neueste',
  Oldest: 'Älteste',
  Added: 'Zuletzt',
  'Oldest first': 'Älteste zuerst',
  'Last added first': 'Zuletzt hinzugefügt',
  // features/workspace/printLayout.ts
  '10 × 15 cm': '10 × 15 cm',
  '13 × 18 cm': '13 × 18 cm',
  'US Letter': 'US Letter',
  // features/workspace/edits/
  Calibration: 'Kalibrierung',
  'Lookup table': 'Farbtabelle',
  // features/workspace/socialCanvas.ts
  'Could not get canvas context': 'Der Browser stellt keine Zeichenfläche bereit',
  Tall: 'Hoch',
  Square: 'Quadrat',
  Wide: 'Breit',
  Story: 'Story',
  // features/workspace/analyzePhotos.ts
  'The preview may not be ready yet.': 'Vielleicht ist die Vorschau noch nicht fertig.',
  'The photo could not be analysed.': 'Das Foto konnte nicht analysiert werden.',
  '{missed} could not be analysed.': 'Für {missed} war keine Analyse möglich.',
  'Please check your connection and try again.':
    'Bitte prüfe deine Verbindung und versuche es erneut.',
  // features/workspace/useAutoAdjust.ts
  'Correcting photos: {start} of {length}…': 'Fotos werden korrigiert: {start} von {length}…',
  'Automatic correction': 'Automatische Korrektur',
  'They are not saved yet, Arciva tries again.':
    'Noch nicht gespeichert, Arciva versucht es erneut.',
  'There is nothing to correct in this photo.': 'An diesem Foto gibt es nichts zu korrigieren.',
  'There is nothing to correct in these photos.': 'An diesen Fotos gibt es nichts zu korrigieren.',
  '{rest} did not need it.': 'Bei {rest} war das nicht nötig.',
  '{value} corrected.': '{value} korrigiert.',
  'Corrected: {parts}.': 'Korrigiert: {parts}.',
  // features/workspace/useKeptProject.ts
  'The project could not be loaded. {message}':
    'Das Projekt konnte nicht geladen werden. {message}',
  'The project is removed from this phone. Nothing changes on the server.':
    'Das Projekt wird von diesem Handy entfernt. Auf dem Server ändert sich nichts.',
  'The project is loaded onto this phone. Keep Arciva open until it is done.':
    'Das Projekt wird auf dieses Handy geladen. Lass Arciva geöffnet, bis es fertig ist.',
  'Keep on this phone': 'Auf diesem Handy behalten',
  'Remove from this phone ({value} loaded)': 'Von diesem Handy entfernen ({value} geladen)',
  'Remove from this phone': 'Von diesem Handy entfernen',
  // features/workspace/usePhotoStacks.ts
  'stack of {length} photos': 'Stapel mit {length} Fotos',
  'stack dissolved': 'Stapel aufgelöst',
  // features/workspace/useTurnPhotos.ts
  'Their edits could not be saved.': 'Ihre Bearbeitungen konnten nicht gespeichert werden.',
  'Turning photos: {started} of {length}…': 'Fotos werden gedreht: {started} von {length}…',
  '{missed} could not be turned. {reason}': 'Nicht gedreht: {missed}. {reason}',
  'Turn photos': 'Fotos drehen',
  '{count} turned back.': '{count} zurückgedreht.',
  '{value} turned.': '{value} gedreht.',
  'Checking photos: {start} of {length}…': 'Fotos werden geprüft: {start} von {length}…',
  'The photos could not be checked. {reason}': 'Die Fotos konnten nicht geprüft werden. {reason}',
  'No photo was found that needs to be turned.': 'Kein Foto muss gedreht werden.',
}

export default texts
