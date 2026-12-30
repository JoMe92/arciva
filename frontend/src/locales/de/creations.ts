import type { Texts } from '../../shared/i18n'

const texts: Texts = {
  // features/color/CalibrationTool.tsx
  'Your films': 'Deine Filme',
  'Calibration with a color chart': 'Kalibrierung mit einer Farbtafel',
  'No calibration': 'Keine Kalibrierung',
  '{name} (as applied)': '{name} (wie angewendet)',
  'White balance from a color chart': 'Weißabgleich aus einer Farbtafel',
  'Use a color chart…': 'Farbtafel verwenden…',
  'Your calibrations could not be loaded.': 'Deine Kalibrierungen konnten nicht geladen werden.',
  'For a photo that shows a ColorChecker Classic. <0>Manage color profiles</0>':
    'Für ein Foto, auf dem ein ColorChecker Classic zu sehen ist. <0>Farbprofile verwalten</0>',
  // features/color/ChartDialog.tsx
  'Light ¦ that shines': 'Licht',
  'My camera': 'Meine Kamera',
  'The calibration could not be saved.': 'Die Kalibrierung konnte nicht gespeichert werden.',
  'Only this photo': 'Nur dieses Foto',
  'The {selectionCount} selected RAW photos': 'Die {selectionCount} ausgewählten RAW-Fotos',
  'All RAW photos of the {camera} in this project': 'Alle RAW-Fotos der {camera} in diesem Projekt',
  'Use a color chart': 'Farbtafel verwenden',
  'Applying…': 'Wird angewendet…',
  'Save and apply': 'Speichern und anwenden',
  Apply: 'Anwenden',
  'Only RAW photos that Arciva can develop calibrate a camera. In this file, the camera has already changed the colors.':
    'Eine Kamera lässt sich nur mit RAW-Fotos kalibrieren, die Arciva entwickeln kann. In dieser Datei hat die Kamera die Farben schon verändert.',
  'Take from the chart': 'Aus der Farbtafel übernehmen',
  'True colors of the camera': 'Naturgetreue Farben der Kamera',
  'White balance<0>Suits photos in the same light only.</0>':
    'Weißabgleich<0>Passt nur für Fotos im selben Licht.</0>',
  'Add to {name}': 'Zu {name} hinzufügen',
  'New calibration': 'Neue Kalibrierung',
  'Measured: about {value}. With charts in daylight and lamp light, one calibration suits every light between them. This replaces the light of the same name.':
    'Gemessen: etwa {value}. Mit Farbtafeln bei Tageslicht und bei Kunstlicht passt eine Kalibrierung für jedes Licht dazwischen. Das Licht mit demselben Namen wird ersetzt.',
  'Measured: about {value}. With charts in daylight and lamp light, one calibration suits every light between them.':
    'Gemessen: etwa {value}. Mit Farbtafeln bei Tageslicht und bei Kunstlicht passt eine Kalibrierung für jedes Licht dazwischen.',
  'With charts in daylight and lamp light, one calibration suits every light between them. This replaces the light of the same name.':
    'Mit Farbtafeln bei Tageslicht und bei Kunstlicht passt eine Kalibrierung für jedes Licht dazwischen. Das Licht mit demselben Namen wird ersetzt.',
  'With charts in daylight and lamp light, one calibration suits every light between them.':
    'Mit Farbtafeln bei Tageslicht und bei Kunstlicht passt eine Kalibrierung für jedes Licht dazwischen.',
  'Apply to': 'Anwenden auf',
  // features/color/ChartFinder.tsx
  'Since Nov. 2014': 'Ab Nov. 2014',
  Older: 'Früher',
  'Could not read the chart. {error}': 'Die Farbtafel konnte nicht gelesen werden. {error}',
  'Looking for the color chart…': 'Farbtafel wird gesucht…',
  'This is no color chart. Drag the corners to those of the 24 patches, with dark skin first.':
    'Das ist keine Farbtafel. Zieh die Ecken auf die Ecken der 24 Farbfelder, die erste auf „dunkle Haut“.',
  'This is another kind of chart. Arciva knows the ColorChecker Classic with 24 patches, also in the Passport.':
    'Das ist eine andere Art von Farbtafel. Arciva kennt den ColorChecker Classic mit 24 Farbfeldern, auch im Passport.',
  'No ColorChecker Classic was found in this photo.':
    'In diesem Foto wurde kein ColorChecker Classic gefunden.',
  'Look for a small chart': 'Nach kleiner Farbtafel suchen',
  'Mark it myself': 'Selbst markieren',
  'Correct the chart': 'Farbtafel korrigieren',
  'Drag the round corners, if the marks do not lie on the patches.':
    'Zieh an den runden Ecken, wenn die Markierungen nicht auf den Farbfeldern liegen.',
  'Turn the marks by a quarter': 'Markierungen um 90° drehen',
  'Chart made': 'Farbtafel hergestellt',
  'The date is on the back of the chart.': 'Das Datum steht auf der Rückseite der Farbtafel.',
  // features/color/ChartPairs.tsx
  '{stops} stops': '{stops} Blenden',
  'as measured': 'wie gemessen',
  'RAW photo': 'RAW-Foto',
  Goal: 'Ziel',
  'Change the photo: {label}': 'Foto ändern: {label}',
  'Reading the filename…': 'Dateiname wird gelesen…',
  'Photo unavailable. Its colors are kept.': 'Foto nicht verfügbar. Seine Farben bleiben erhalten.',
  'Chart read': 'Farbtafel gelesen',
  'Choose a photo…': 'Foto auswählen…',
  'The photo is gone, its colors are kept.': 'Das Foto ist weg, seine Farben bleiben.',
  'Exposure {value}': 'Belichtung {value}',
  'One more exposure': 'Weitere Belichtung',
  'Remove exposure {value}': 'Belichtung {value} entfernen',
  'Exposure {value} will be removed from this profile. The photos stay in your library.':
    'Belichtung {value} wird aus diesem Profil entfernt. Die Fotos bleiben in deiner Mediathek.',
  '{value}, exposure {value2}': '{value}, Belichtung {value2}',
  'Choose a photo': 'Foto auswählen',
  '{value}, with the color chart': '{value}, mit der Farbtafel',
  // features/color/ChartPhoto.tsx
  white: 'Weiß',
  black: 'Schwarz',
  'dark skin': 'dunkle Haut',
  'bluish green': 'Blaugrün',
  'The photo could not be loaded.': 'Das Foto konnte nicht geladen werden.',
  'Photo with the color chart': 'Foto mit der Farbtafel',
  'Corner at {value}. Arrow keys move it.':
    'Ecke bei „{value}“. Mit den Pfeiltasten verschiebst du sie.',
  // features/color/ChartResult.tsx
  read: 'gelesen',
  'Patches of the chart': 'Farbfelder der Farbtafel',
  'difference {difference}': 'Abweichung {difference}',
  'left out': 'ausgelassen',
  'Top half: as it should be. Bottom half: with the calibration.':
    'Obere Hälfte: wie es sein soll. Untere Hälfte: mit der Kalibrierung.',
  'Top half: the chart. Bottom half: this picture, with gray made neutral.':
    'Obere Hälfte: die Farbtafel. Untere Hälfte: dieses Bild, mit neutralem Grau.',
  '{text} On average {average}, and {before} without calibration.':
    '{text} Abweichung im Schnitt {average}, ohne Kalibrierung {before}.',
  // features/color/NewFilmDialog.tsx
  'RAW photo and film': 'RAW-Foto und Film',
  'For your RAW photos, and as a lookup table for all others. The best quality.':
    'Für deine RAW-Fotos und als Farbtabelle für alle anderen. Die beste Qualität.',
  'Two finished pictures': 'Zwei fertige Bilder',
  'Without RAW photos, for example to match two scans. Becomes a lookup table only.':
    'Ohne RAW-Fotos, zum Beispiel um zwei Scans einander anzugleichen. Ergibt nur eine Farbtabelle.',
  Daylight: 'Tageslicht',
  'Create profile': 'Profil erstellen',
  'Portra 400, my scanner': 'Portra 400, mein Scanner',
  'Made from': 'Erstellt aus',
  // features/color/PairChartDialog.tsx
  'Check the chart': 'Farbtafel prüfen',
  'Use this chart': 'Diese Farbtafel verwenden',
  'Another photo': 'Anderes Foto',
  'Arciva cannot develop this file. Take a RAW photo of a camera that it knows.':
    'Arciva kann diese Datei nicht entwickeln. Nimm ein RAW-Foto von einer Kamera, die Arciva kennt.',
  'The negative is developed as in its project.':
    'Das Negativ wird wie in seinem Projekt entwickelt.',
  // features/color/PhotoPicker.tsx
  'Read the chart': 'Farbtafel lesen',
  'Choose a photo, not a video.': 'Wähle ein Foto, kein Video.',
  'Choose a RAW photo here.': 'Wähle hier ein RAW-Foto.',
  // features/color/TableTool.tsx
  'Your lookup tables could not be loaded.': 'Deine Farbtabellen konnten nicht geladen werden.',
  'A lookup table (LUT) gives the finished photo the colors of a film or of a style. Import a file, or make one of the edits of a photo.':
    'Eine Farbtabelle (LUT) gibt dem fertigen Foto die Farben eines Films oder eines Stils. Importiere eine Datei oder erstelle eine aus den Bearbeitungen eines Fotos.',
  'File of a lookup table': 'Datei einer Farbtabelle',
  'Import a lookup table…': 'Farbtabelle importieren…',
  'Save the colors of this photo as a lookup table':
    'Farben dieses Fotos als Farbtabelle speichern',
  'Tones and colors only: no crop, layers, sharpness, grain or vignette.':
    'Nur Tonwerte und Farben: ohne Zuschnitt, Ebenen, Schärfe, Körnung und Vignette.',
  'Manage lookup tables': 'Farbtabellen verwalten',
  // features/color/colorValues.ts
  gray: 'Grau',
  cyan: 'Cyan',
  magenta: 'Magenta',
  yellow: 'Gelb',
  red: 'Rot',
  green: 'Grün',
  blue: 'Blau',
  purple: 'Violett',
  orange: 'Orange',
  foliage: 'Laub',
  'light skin': 'helle Haut',
  'blue sky': 'Himmelblau',
  'blue flower': 'blaue Blüte',
  'purplish blue': 'Violettblau',
  'moderate red': 'mittleres Rot',
  'yellow green': 'Gelbgrün',
  'orange yellow': 'Orangegelb',
  'light gray': 'helles Grau',
  'dark gray': 'dunkles Grau',
  'darker gray': 'dunkleres Grau',
  'Very good: the difference can hardly be seen.': 'Sehr gut: Der Unterschied ist kaum zu sehen.',
  'Good: small differences remain.': 'Gut: Kleine Unterschiede bleiben.',
  'Usable, but some colors stay a little off.':
    'Brauchbar, aber einige Farben weichen noch etwas ab.',
  'The colors do not fit this chart. Check the corners and the edition of the chart.':
    'Die Farben passen nicht zu dieser Farbtafel. Prüfe die Ecken und wann die Farbtafel hergestellt wurde.',
  '{length} patches': '{length} Farbfelder',
  'Too bright: {patches}. These patches are left out. Expose a little less.':
    'Zu hell: {patches}. Diese Farbfelder werden ausgelassen. Belichte etwas knapper.',
  'The chart is very dark. Noise makes the result less exact. Expose more.':
    'Die Farbtafel ist sehr dunkel. Rauschen macht das Ergebnis ungenauer. Belichte reichlicher.',
  'The chart is small in the photo. Go closer for a more exact result.':
    'Die Farbtafel ist klein im Foto. Geh näher heran, dann wird das Ergebnis genauer.',
  'The light on the chart is uneven by {value} stops. This is evened out, but even light is better.':
    'Das Licht auf der Farbtafel ist um {value} Blenden ungleichmäßig. Das wird ausgeglichen, aber gleichmäßiges Licht ist besser.',
  'The light on the chart is uneven. This is evened out, but even light is better.':
    'Das Licht auf der Farbtafel ist ungleichmäßig. Das wird ausgeglichen, aber gleichmäßiges Licht ist besser.',
  'Something reflects in the dark patches. Tilt the chart a little.':
    'In den dunklen Farbfeldern spiegelt sich etwas. Kipp die Farbtafel ein wenig.',
  'Covered or dirty: {patches}. These patches are left out.':
    'Verdeckt oder verschmutzt: {patches}. Diese Farbfelder werden ausgelassen.',
  'Lamp light': 'Kunstlicht',
  'Fluorescent light': 'Leuchtstofflampe',
  Shade: 'Schatten',
  // features/color/useColorChart.ts
  'The photo could not be read.': 'Das Foto konnte nicht gelesen werden.',
  // features/color/useTableImport.ts
  'not imported': 'nicht importiert',
  // features/creations/AddPhotosDialog.tsx
  'Add photos and videos': 'Fotos und Videos hinzufügen',
  'Only {most} more fit on this page.': 'Auf dieser Seite ist nur noch Platz für {most}.',
  // features/creations/ProjectDrafts.tsx
  'Pages with several photos and text, photo books and films of this project appear here.':
    'Hier erscheinen Seiten mit mehreren Fotos und Text, Fotobücher und Filme dieses Projekts.',
  'New…': 'Neu…',
  'Starts with the {photos} you selected.': 'Beginnt mit den {photos}, die du ausgewählt hast.',
  'Select the photos for it first, or start with an empty page.':
    'Wähle zuerst die Fotos dafür aus, oder beginne mit einer leeren Seite.',
  // features/creations/ExportCreationDialog.tsx
  'None ¦ margin': 'Ohne',
  'Film (MP4)': 'Film (MP4)',
  'For social media, messages and most print shops.':
    'Für soziale Medien, Nachrichten und die meisten Druckereien.',
  'Without any loss, but with large files.': 'Ganz ohne Verluste, aber mit großen Dateien.',
  'All pages in one file, for printing.': 'Alle Seiten in einer Datei, zum Drucken.',
  'Full HD, for phones, televisions and social media. A minute of film can take several minutes.':
    'Full HD, für Handys, Fernseher und soziale Medien. Eine Minute Film zu erstellen kann mehrere Minuten dauern.',
  'The draft is not saved yet.': 'Der Entwurf ist noch nicht gespeichert.',
  'Making the film, {percent}': 'Film wird erstellt, {percent}',
  '{completed} of {total} photos…': '{completed} von {total} Fotos…',
  'Creating the file…': 'Datei wird erstellt…',
  '{value} of {pages} images…': 'Bild {value} von {pages}…',
  File: 'Datei',
  '{pages} images.': '{pages} Bilder.',
  '{pages} images in a ZIP archive.': '{pages} Bilder in einem ZIP-Archiv.',
  'Extra paper on each side': 'Zusätzlicher Rand auf jeder Seite (Beschnitt)',
  '{width} mm': '{width} mm',
  'Print shops often ask for 3 mm and cut it off. Photos at an edge go on into it.':
    'Druckereien verlangen oft 3 mm und schneiden sie ab. Fotos am Seitenrand reichen dann bis in den Beschnitt.',
  'The file is ready.': 'Die Datei ist fertig.',
  'This device could not share the export. Try again or download it.':
    'Dieses Gerät konnte den Export nicht teilen. Versuche es erneut oder lade ihn herunter.',
  '{length} images are ready.': '{length} Bilder sind fertig.',
  'Could not export the draft. {error}': 'Der Entwurf konnte nicht exportiert werden. {error}',
  // features/creations/FilmPreview.tsx
  'Preview of the film': 'Vorschau des Films',
  '{value} of {length} · {value2}': '{value} von {length} · {value2}',
  // features/creations/MusicDialog.tsx
  'Keep it': 'Behalten',
  Music: 'Musik',
  'Use only music that you may use for your film.':
    'Nimm nur Musik, die du für deinen Film verwenden darfst.',
  'Music file': 'Musikdatei',
  'Uploading, {value}': 'Wird hochgeladen, {value}',
  'Upload music': 'Musik hochladen',
  'Loading the music…': 'Musik wird geladen…',
  'No music yet. MP3, M4A, AAC, FLAC, OGG, Opus and WAV files up to 100 MB are possible.':
    'Noch keine Musik. Möglich sind MP3, M4A, AAC, FLAC, OGG, Opus und WAV bis 100 MB.',
  'Your music': 'Deine Musik',
  'Delete “{title}”? Films that use it need other music then.':
    '„{title}“ löschen? Filme mit dieser Musik brauchen dann eine andere.',
  'Delete the music': 'Musik löschen',
  'Listen to {title}': '{title} anhören',
  // features/creations/NewCreationDialog.tsx
  Pages: 'Seiten',
  'A cover with the title, and pages with your photos in this order. You can change every page.':
    'Ein Umschlag mit dem Titel und Seiten mit deinen Fotos in dieser Reihenfolge. Du kannst jede Seite ändern.',
  'The pages follow each other in a video. You choose how long they are shown.':
    'Ein Video, das eine Seite nach der anderen zeigt. Du bestimmst, wie lange sie zu sehen sind.',
  'What it becomes': 'Was daraus wird',
  'Only a film can show videos. They are left out here.':
    'Videos gehen nur in einem Film. Hier werden sie weggelassen.',
  'Photos on a page': 'Fotos pro Seite',
  'Different from page to page': 'Von Seite zu Seite verschieden',
  'All on one page': 'Alle auf einer Seite',
  '{pages} are too many. Up to {MAX_PAGES} are possible.':
    '{pages} sind zu viele. Möglich sind bis zu {MAX_PAGES}.',
  '“Fill” cuts the edges off.': '„Füllen“ schneidet die Ränder ab.',
  'Could not create the draft. {message}': 'Der Entwurf konnte nicht erstellt werden. {message}',
  // features/creations/PageOverview.tsx
  'Cover ¦ of a book': 'Umschlag',
  'Page {value}': 'Seite {value}',
  'Open {index}': '{index} öffnen',
  'Move {index} forward': '{index} nach vorn verschieben',
  'Move {index} back': '{index} nach hinten verschieben',
  // features/creations/PageView.tsx, the name of a font that nobody sees
  'Photo missing': 'Foto fehlt',
  // features/creations/Panel.tsx
  '{legend}: own color': '{legend}: eigene Farbe',
  '{min} to {max}': '{min} bis {max}',
  'From left': 'Von links',
  'From top': 'Von oben',
  Width: 'Breite',
  'Whole video': 'Ganzes Video',
  Silent: 'Stumm',
  'Begins at (seconds)': 'Beginnt bei (Sekunden)',
  Volume: 'Lautstärke',
  'Video in its place': 'Video im Rahmen',
  'Photo in its place': 'Foto im Rahmen',
  'Left or right': 'Nach links oder rechts',
  'Up or down': 'Nach oben oder unten',
  Left: 'Links',
  Center: 'Mitte',
  Right: 'Rechts',
  Text: 'Text',
  'Size of the letters ({unit})': 'Schriftgröße ({unit})',
  Alignment: 'Ausrichtung',
  'Text color': 'Textfarbe',
  'To the front': 'Nach vorn',
  'To the back': 'Nach hinten',
  Fade: 'Überblendung',
  Cut: 'Schnitt',
  'Up to {MAX_FILM_MINUTES} minutes are possible.':
    'Möglich sind bis zu {MAX_FILM_MINUTES} Minuten.',
  'Seconds for each page': 'Sekunden pro Seite',
  'Another time for this page': 'Andere Dauer für diese Seite',
  'Seconds for this page': 'Sekunden für diese Seite',
  Transition: 'Übergang',
  'Slow movement': 'Langsame Bewegung',
  'This music was deleted.': 'Diese Musik wurde gelöscht.',
  'Remove the music': 'Musik entfernen',
  'The music begins at (seconds)': 'Musik beginnt bei (Sekunden)',
  'Volume of the music': 'Lautstärke der Musik',
  'Add music': 'Musik hinzufügen',
  'White space around the photos': 'Freier Rand um die Fotos',
  'Between the photos': 'Abstand zwischen den Fotos',
  'Arrange in rows': 'In Reihen anordnen',
  'This puts all photos of the page in rows. Drag a photo to place it freely.':
    'Ordnet alle Fotos der Seite in Reihen an. Zieh ein Foto, um es frei zu platzieren.',
  'Own size': 'Eigene Größe',
  'Width ({unit})': 'Breite ({unit})',
  'Height ({unit})': 'Höhe ({unit})',
  'Show what the apps cover': 'Zeigen, was die Apps verdecken',
  // Names of steps for undo, which nobody sees. They have to differ from each other.
  // features/creations/Stage.tsx
  missing: 'fehlt',
  empty: 'leer',
  'Text: {value}': 'Text: {value}',
  'Photo: {value}': 'Foto: {value}',
  'Edit on this page': 'Auf dieser Seite bearbeiten',
  // features/creations/document.ts
  'Print ¦ printed on paper': 'Druck',
  'Social media': 'Soziale Medien',
  'Portrait 4:5': 'Hochformat 4:5',
  'Portrait 3:4': 'Hochformat 3:4',
  'Square 1:1': 'Quadrat 1:1',
  'Landscape 1.91:1': 'Querformat 1,91:1',
  'Television, YouTube 16:9': 'Fernseher, YouTube 16:9',
  'Story, Reel, TikTok 9:16': 'Story, Reel, TikTok 9:16',
  '20 × 20 cm': '20 × 20 cm',
  '30 × 30 cm': '30 × 30 cm',
  'A4 landscape': 'A4 quer',
  'A3 landscape': 'A3 quer',
  'Your text': 'Dein Text',
}

export default texts
