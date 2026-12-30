import type { Texts } from '../../shared/i18n'

/**
 * What the server says, see `fromServer`. Names and numbers in its sentences are in braces.
 * Only what people can cause or see is here, not the answers to wrong programs.
 */
const texts: Texts = {
  'This update is no longer available.': 'Dieses Update ist nicht mehr verfügbar.',
  'Arciva could not download and check this update.':
    'Arciva konnte dieses Update nicht herunterladen und prüfen.',
  'Download the update first.': 'Lade zuerst das Update herunter.',
  // The app for phones itself, see ServerRequests.kt
  'Arciva may not use mobile data.': 'Arciva darf keine mobilen Daten verwenden.',
  'This would use mobile data, and nobody has allowed it.':
    'Das würde mobile Daten verwenden, und niemand hat es erlaubt.',
  // The app for phones as well, about a memory card, see CardWorker.kt and Sender.kt
  'The file cannot be read.': 'Die Datei lässt sich nicht lesen.',
  'The photo is not there any more.': 'Das Foto ist nicht mehr da.',
  'Saving shared photos without a server needs Android 10.':
    'Geteilte Fotos ohne Server zu speichern braucht Android 10.',
  'This phone does not accept this kind of file.':
    'Dieses Handy nimmt diese Art von Datei nicht an.',
  'The photo could not be saved. The phone may be full.':
    'Das Foto konnte nicht gespeichert werden. Vielleicht ist das Handy voll.',
  'The photo could not be saved.': 'Das Foto konnte nicht gespeichert werden.',
  'This phone does not accept this kind of file. Import the card without copying it to the phone first.':
    'Dieses Handy nimmt diese Art von Datei nicht an. Importiere die Karte, ohne sie vorher aufs Handy zu kopieren.',
  // Log in and accounts
  'Unknown device': 'Unbekanntes Gerät',
  'The owner of this server can add you.': 'Der Inhaber dieses Servers kann dich hinzufügen.',
  'There is an account with this email address already.':
    'Mit dieser E-Mail-Adresse gibt es schon ein Konto.',
  'Wrong email or password.': 'E-Mail oder Passwort ist falsch.',
  'The owner of this server has locked this account.':
    'Der Inhaber dieses Servers hat dieses Konto gesperrt.',
  'The current password is wrong.': 'Das aktuelle Passwort ist falsch.',
  'This device is not logged in any more.': 'Dieses Gerät ist nicht mehr angemeldet.',
  'Account activity has changed. Reload Arciva to check it.':
    'Die Kontoaktivität hat sich geändert. Lade Arciva neu, um sie zu prüfen.',
  'The second factor is on already.': 'Der zweite Faktor ist schon eingeschaltet.',
  'Please start again.': 'Bitte fang noch einmal an.',
  'This code is wrong. Is the clock of the phone right?':
    'Der Code ist falsch. Geht die Uhr des Handys richtig?',
  'The second factor is off already.': 'Der zweite Faktor ist schon ausgeschaltet.',
  'This server requires a second factor.': 'Dieser Server verlangt einen zweiten Faktor.',
  'This server requires a second factor. Set it up.':
    'Dieser Server verlangt einen zweiten Faktor. Richte ihn ein.',
  'This code is wrong or was used already.': 'Der Code ist falsch oder wurde schon benutzt.',
  'Only the owner of this server can do that.': 'Das kann nur der Inhaber dieses Servers.',
  'There is no such account.': 'Dieses Konto gibt es nicht.',
  'This is the account of the owner.': 'Das ist das Konto des Inhabers.',
  'Enter the code of your authenticator app.': 'Gib den Code deiner Authenticator-App ein.',
  'Not authenticated': 'Du bist nicht angemeldet.',
  'Many people are logging in. Please try again in a moment.':
    'Gerade melden sich viele an. Versuch es gleich noch einmal.',
  'Too many requests. Please wait.': 'Zu viele Anfragen. Bitte warte kurz.',
  'Too many attempts. Please try again later.':
    'Zu viele Versuche. Bitte versuch es später noch einmal.',
  'Too many attempts. Please wait a minute.': 'Zu viele Versuche. Bitte warte eine Minute.',
  'This setup code is wrong. The server writes it to its log.':
    'Der Einrichtungscode ist falsch. Der Server schreibt ihn in sein Protokoll.',
  'Use at least {min} characters for the password.':
    'Das Passwort braucht mindestens {min} Zeichen.',
  'Use at most {max} characters for the password.':
    'Das Passwort darf höchstens {max} Zeichen haben.',
  'Use at least {min} characters.': 'Es braucht mindestens {min} Zeichen.',
  'This password is easy to guess. Please choose another one.':
    'Dieses Passwort ist leicht zu erraten. Bitte nimm ein anderes.',
  'This password is too close to your email address.':
    'Dieses Passwort ähnelt deiner E-Mail-Adresse zu sehr.',

  // The server itself
  'Internal server error. See logs.':
    'Auf dem Server ist ein Fehler aufgetreten. Mehr steht in seinem Protokoll.',
  'Another computer has taken over this library. This server accepts no more changes.':
    'Ein anderer Computer hat diese Mediathek übernommen. Dieser Server nimmt keine Änderungen mehr an.',
  'Another computer has taken over this library.':
    'Ein anderer Computer hat diese Mediathek übernommen.',
  'This request came from another website. If this is your server, add its address to ALLOWED_ORIGINS.':
    'Diese Anfrage kam von einer anderen Website. Wenn das dein Server ist, trage seine Adresse in ALLOWED_ORIGINS ein.',
  'Unknown host. If this is the name of your server, add it to ALLOWED_HOSTS.':
    'Diese Adresse ist nicht bekannt. Wenn dein Server so heißt, trage sie bei ALLOWED_HOSTS ein.',
  'The time has to be between the years 1900 and 9000.':
    'Die Zeit muss zwischen den Jahren 1900 und 9000 liegen.',
  'This server is reachable as it was set up.':
    'Dieser Server ist so erreichbar, wie er eingerichtet wurde.',
  'Port {port} is used by another program.': 'Ein anderes Programm benutzt den Port {port}.',
  'The server has too little free space.': 'Auf dem Server ist zu wenig Platz frei.',
  'There is not enough space on the server.': 'Auf dem Server ist nicht genug Platz.',
  'The space for this account is used up. Empty the trash first.':
    'Der Platz für dieses Konto ist aufgebraucht. Leere zuerst den Papierkorb.',
  'The disk with the photos cannot be read.':
    'Der Datenträger mit den Fotos lässt sich nicht lesen.',
  'The disk of the server is full.': 'Der Datenträger des Servers ist voll.',

  // Folders in the window of the desktop application
  'Only the desktop application can do that.': 'Das kann nur die Desktop-Anwendung.',
  'Only the window on this computer can do that.': 'Das kann nur das Fenster auf diesem Computer.',
  'The dialog for the folder is already open.': 'Der Dialog für den Ordner ist schon offen.',
  'This folder cannot be opened.': 'Dieser Ordner lässt sich nicht öffnen.',
  'Choose the folder again.': 'Wähle den Ordner noch einmal.',
  'This file is not in the folder.': 'Diese Datei ist nicht in dem Ordner.',
  'This file is gone. Choose the folder again.':
    'Diese Datei ist nicht mehr da. Wähle den Ordner noch einmal.',
  'This file cannot be read.': 'Diese Datei lässt sich nicht lesen.',

  // Place of the database
  'Enter the whole path of the folder.': 'Gib den ganzen Pfad des Ordners ein.',
  'Arciva cannot write to this folder.': 'Arciva kann in diesen Ordner nicht schreiben.',
  'The folder must not be in that of the photos.': 'Der Ordner darf nicht in dem der Fotos liegen.',
  '{folder} is on a network drive. SQLite can lose data there, and is slow. Choose a folder on a disk of this computer, best on an SSD.':
    '{folder} ist auf einem Netzlaufwerk. Dort ist die Datenbank langsam und kann Daten verlieren. Nimm einen Ordner auf einem Datenträger dieses Computers, am besten auf einer SSD.',
  'The database is in {folder} already.': 'Die Datenbank ist schon in {folder}.',
  '{folder} has a database already. Choose another folder.':
    'In {folder} ist schon eine Datenbank. Nimm einen anderen Ordner.',
  '{folder} needs {size} MB of free space.': '{folder} braucht {size} MB freien Platz.',
  'The copy of the database is damaged. Nothing changed.':
    'Die Kopie der Datenbank ist beschädigt. Es wurde nichts geändert.',
  'The database could not be copied to the folder.':
    'Die Datenbank konnte nicht in den Ordner kopiert werden.',

  // Photos
  'asset not found': 'Dieses Foto gibt es nicht mehr.',
  'assets not found: {missing}': 'Einige dieser Fotos gibt es nicht mehr.',
  'asset not ready': 'Dieses Foto wird noch vorbereitet.',
  'asset not linked to project': 'Dieses Foto ist nicht mehr im Projekt.',
  'assets not linked to project: {missing}': 'Einige dieser Fotos sind nicht mehr im Projekt.',
  'Photo not found': 'Dieses Foto gibt es nicht mehr.',
  'Photo not found in this project': 'Dieses Foto ist nicht mehr im Projekt.',
  'The photo is no longer in this project.': 'Das Foto ist nicht mehr in diesem Projekt.',
  'Some photos are not in this project.': 'Einige Fotos sind nicht in diesem Projekt.',
  'This is no video.': 'Das ist kein Video.',
  'The original is not available.': 'Das Original ist nicht verfügbar.',
  'The photo is not available.': 'Das Foto ist nicht verfügbar.',
  'The file is not available.': 'Die Datei ist nicht verfügbar.',
  'This photo cannot be read.': 'Dieses Foto lässt sich nicht lesen.',
  'This photo has no RAW file.': 'Zu diesem Foto gibt es keine RAW-Datei.',
  'This RAW file cannot be developed.': 'Diese RAW-Datei lässt sich nicht entwickeln.',
  'This profile does not exist.': 'Dieses Profil gibt es nicht.',
  'This image does not exist.': 'Dieses Bild gibt es nicht.',
  'The image is too large.': 'Das Bild ist zu groß.',
  'This part cannot be shown.': 'Dieser Ausschnitt lässt sich nicht zeigen.',
  'This photo cannot be searched.': 'Dieses Foto lässt sich nicht durchsuchen.',
  'These values cannot be used.': 'Diese Werte sind nicht möglich.',
  'A file of these edits is missing.': 'Eine Datei dieser Bearbeitungen fehlt.',
  'The photo was changed meanwhile': 'Das Foto wurde inzwischen geändert.',
  'The photo was changed on another device meanwhile.':
    'Das Foto wurde inzwischen auf einem anderen Gerät geändert.',
  'failed to save quick fix adjustments': 'Die Bearbeitung konnte nicht gespeichert werden.',
  'preview limit ({max}) reached': 'Ein Projekt kann höchstens {max} Titelbilder haben.',
  'The model that finds the top of a photo is missing.':
    'Das Modell, das erkennt, wo bei einem Foto oben ist, fehlt.',
  'There are no photos yet.': 'Es gibt noch keine Fotos.',
  'Name the photos, or choose all': 'Wähle Fotos aus oder nimm alle.',
  'This model does not exist.': 'Dieses Modell gibt es nicht.',
  'The model could not be loaded. The server needs the internet once.':
    'Das Modell konnte nicht geladen werden. Der Server braucht dafür einmal das Internet.',
  'The models could not be loaded. The server needs the internet once.':
    'Die Modelle konnten nicht geladen werden. Der Server braucht dafür einmal das Internet.',
  'This mask cannot be shown.': 'Diese Maske lässt sich nicht zeigen.',
  'There is no clear object at this place.': 'An dieser Stelle ist kein klares Objekt zu erkennen.',
  'Nothing is left of this selection.': 'Von dieser Auswahl bleibt nichts übrig.',
  'Nothing is marked.': 'Es ist nichts markiert.',
  'No sky was found. Choose it as an object with points on it.':
    'Es wurde kein Himmel gefunden. Wähle ihn mit Punkten als Objekt aus.',

  // Import
  'invalid upload token': 'Dieser Import ist abgelaufen. Bitte importiere die Datei noch einmal.',
  'The file has not arrived in full.': 'Die Datei ist nicht vollständig angekommen.',
  'The file changed on the way. Please send it again.':
    'Die Datei hat sich unterwegs verändert. Bitte importiere sie noch einmal.',
  'The upload goes on from another place.': 'Die Übertragung geht an einer anderen Stelle weiter.',
  'The upload goes on in another request.': 'Die Übertragung läuft schon.',
  'The connection broke.': 'Die Verbindung ist abgebrochen.',
  'file too large': 'Die Datei ist zu groß.',
  'The file is too large.': 'Die Datei ist zu groß.',
  'The file is larger than {limit} MB.': 'Die Datei ist größer als {limit} MB.',
  'failed to enqueue ingest job': 'Der Import konnte nicht gestartet werden.',

  // Originals and the storage at home
  'The storage with the originals is not connected.':
    'Der Speicher mit den Originalen ist nicht verbunden.',
  'The storage at home is not connected.': 'Der Speicher zu Hause ist nicht verbunden.',
  'No storage at home is connected.': 'Es ist kein Speicher zu Hause verbunden.',
  'Connect a storage at home first.': 'Verbinde zuerst einen Speicher zu Hause.',
  'This storage is not connected any more.': 'Dieser Speicher ist nicht mehr verbunden.',
  'This photo is at home, and has to be fetched first.':
    'Dieses Foto liegt zu Hause und muss erst geholt werden.',
  'This photo is still on its way from home. Try again.':
    'Dieses Foto ist noch auf dem Weg von zu Hause. Versuch es gleich noch einmal.',
  'This photo is gone.': 'Dieses Foto gibt es nicht mehr.',
  'The file at home differs from the original.':
    'Die Datei zu Hause unterscheidet sich vom Original.',
  'The original is missing at home.': 'Das Original fehlt zu Hause.',
  'The original is neither here nor at home.': 'Das Original ist weder hier noch zu Hause.',
  'At home, another file has the name of this photo.':
    'Zu Hause hat eine andere Datei den Namen dieses Fotos.',
  'This server has too little free space for it.':
    'Auf diesem Server ist dafür zu wenig Platz frei.',
  'The storage at home did not send this photo. It says why there.':
    'Der Speicher zu Hause hat dieses Foto nicht geschickt. Der Grund steht dort.',
  'The storage at home has sent as much as it may on one day. This limit can only be changed there.':
    'Der Speicher zu Hause hat heute so viel geschickt, wie er darf. Diese Grenze lässt sich nur dort ändern.',
  'The storage that should be replaced is gone.':
    'Den Speicher, der ersetzt werden soll, gibt es nicht mehr.',
  'This is another number than before. Connect it again.':
    'Das ist eine andere Nummer als vorher. Verbinde ihn neu.',
  'This storage has not finished connecting. Connect it again.':
    'Dieser Speicher ist noch nicht fertig verbunden. Verbinde ihn neu.',
  'This is another folder, and {number} originals are only in the old one. Use the folder that has them, or a copy of all of it.':
    'Das ist ein anderer Ordner, und {number} Originale liegen nur im alten. Nimm den Ordner mit diesen Dateien oder eine vollständige Kopie davon.',
  'This folder is connected already. Choose “Replace” in the settings.':
    'Dieser Ordner ist schon verbunden. Wähle in den Einstellungen „Ersetzen“.',
  '{number} originals are only there. Switch off “Originals only at home” first and wait until all are back, or replace this storage.':
    '{number} Originale liegen nur dort. Schalte zuerst „Originale nur zu Hause“ aus und warte, bis alle zurück sind, oder ersetze diesen Speicher.',

  // Projects, versions and backups
  'Project not found': 'Projekt nicht gefunden',
  'Project no longer available. Change the filter.':
    'Dieses Projekt ist nicht mehr verfügbar. Ändere den Filter.',
  'Gallery or visitor no longer available. Change the filter.':
    'Die Galerie oder die ausgewählte Person ist nicht mehr verfügbar. Ändere den Filter.',
  'Project title confirmation mismatch': 'Der eingegebene Name passt nicht zum Projekt.',
  'Version not found': 'Diese Version gibt es nicht mehr.',
  'A photo can have {max} versions. Delete one first.':
    'Ein Foto kann {max} Versionen haben. Lösche zuerst eine.',
  'Look not found': 'Diesen Look gibt es nicht mehr.',
  'There is a look with this name already.': 'Es gibt schon einen Look mit diesem Namen.',
  'Template not found': 'Diese Vorlage gibt es nicht mehr.',
  'There is a template with this name already.': 'Es gibt schon eine Vorlage mit diesem Namen.',
  'You can have {most} templates. Delete one first.':
    'Du kannst {most} Vorlagen haben. Lösche zuerst eine.',
  'Album not found': 'Dieses Album gibt es nicht mehr.',
  'You can have {max} albums. Delete one first.':
    'Du kannst {max} Alben haben. Lösche zuerst eins.',
  'Some of these photos are being imported right now. Try again.':
    'Einige dieser Fotos werden gerade importiert. Versuch es gleich noch einmal.',
  'The files of these photos are missing: {names}.': 'Die Dateien dieser Fotos fehlen: {names}.',
  'The project has too many edits for one backup.':
    'Das Projekt hat zu viele Bearbeitungen für eine Sicherung.',
  'This backup was packed again. Choose the file as Arciva made it.':
    'Diese Sicherung wurde neu gepackt. Wähle die Datei so, wie Arciva sie erstellt hat.',
  'The backup is damaged.': 'Die Sicherung ist beschädigt.',
  'The backup is damaged or not complete.': 'Die Sicherung ist beschädigt oder unvollständig.',
  'This is not a backup of an Arciva project.':
    'Das ist keine Sicherung eines Projekts von Arciva.',
  'This backup comes from a newer Arciva. Update this one first.':
    'Diese Sicherung stammt aus einem neueren Arciva. Aktualisiere zuerst dieses hier.',
  '{name} is larger than the {limit} MB that this server allows (MAX_UPLOAD_MB).':
    '{name} ist größer als die {limit} MB, die dieser Server erlaubt (MAX_UPLOAD_MB).',
  'The masks of this backup are too large.': 'Die Masken dieser Sicherung sind zu groß.',
  'BACKUP_DIR must be an absolute path.': 'BACKUP_DIR muss ein vollständiger Pfad sein.',
  'The folder in BACKUP_DIR does not exist.': 'Den Ordner in BACKUP_DIR gibt es nicht.',
  'The drive for the backups is not connected, or another one is.':
    'Das Laufwerk für die Sicherungen ist nicht verbunden, oder es ist ein anderes.',
  'There is too little free space {where} for a backup.':
    'Für eine Sicherung ist zu wenig Platz frei.',
  'The backup cannot be read again.': 'Die Sicherung lässt sich nicht wieder lesen.',
  'The drive did not work: {reason}.': 'Das Laufwerk hat nicht funktioniert: {reason}.',
  'The copy of the database is damaged: {reason}':
    'Die Kopie der Datenbank ist beschädigt: {reason}',
  'Something unexpected happened. The log of the server has more.':
    'Etwas Unerwartetes ist passiert. Mehr steht im Protokoll des Servers.',

  // Exports, galleries and creations
  'Many exports are still running. Wait until some are finished.':
    'Es laufen noch viele Exporte. Warte, bis einige fertig sind.',
  'Videos cannot be printed. Take them out first.':
    'Videos lassen sich nicht drucken. Nimm sie zuerst heraus.',
  'Photo(s) not part of {place}: {missing}': 'Einige dieser Fotos gibt es dort nicht mehr.',
  'The watermark cannot show these characters: {missing}':
    'Diese Zeichen kann das Wasserzeichen nicht darstellen: {missing}',
  'There is no room for the photos. Choose fewer photos per page, a smaller margin or larger paper.':
    'Die Fotos passen nicht auf die Seite. Wähle weniger Fotos pro Seite, einen kleineren Rand oder größeres Papier.',
  'Export job not found': 'Diesen Export gibt es nicht mehr.',
  'Export job not completed': 'Dieser Export ist noch nicht fertig.',
  'Export artifact unavailable': 'Die exportierte Datei gibt es nicht mehr.',
  'Export artifact missing': 'Die exportierte Datei gibt es nicht mehr.',
  'None of the photos could be read. The files may be damaged or missing.':
    'Keins der Fotos konnte gelesen werden. Vielleicht sind die Dateien beschädigt oder fehlen.',
  '{name} could not be read. The file may be damaged or missing.':
    '{name} konnte nicht gelesen werden. Vielleicht ist die Datei beschädigt oder fehlt.',
  'Could not be read: {names}. Replace or remove it, then export again.':
    'Nicht lesbar: {names}. Ersetze oder entferne das, und exportiere noch einmal.',
  'Could not export {name}: {reason}': '{name} konnte nicht exportiert werden: {reason}',
  'Could not remove the location: {reason}': 'Der Ort konnte nicht entfernt werden: {reason}',
  'The server ended twice during this export.':
    'Der Server wurde während dieses Exports zweimal beendet.',
  'The server ended during this export. It has begun again.':
    'Der Server wurde während dieses Exports beendet. Er hat neu begonnen.',
  'The server could not finish the export. Please try again.':
    'Der Server konnte den Export nicht abschließen. Bitte versuch es noch einmal.',
  'The music of the film is no longer there.': 'Die Musik des Films gibt es nicht mehr.',
  'A video or the music on page {pages} could not be read: {reason}':
    'Ein Video oder die Musik auf Seite {pages} konnte nicht gelesen werden: {reason}',
  'Gallery not found': 'Diese Galerie gibt es nicht mehr.',
  'Some of these photos are not there any more.': 'Einige dieser Fotos gibt es nicht mehr.',
  'Some of the photos are gone.': 'Einige der Fotos gibt es nicht mehr.',
  'Galleries cannot have videos. Take them out first.':
    'Galerien können keine Videos enthalten. Nimm sie zuerst heraus.',
  'You can have {max} galleries. Delete one first.':
    'Du kannst {max} Galerien haben. Lösche zuerst eine.',
  'Not all photos could be prepared.': 'Nicht alle Fotos konnten vorbereitet werden.',
  'Enter an address such as https://my-gallery.fly.dev.':
    'Gib eine Adresse wie https://my-gallery.fly.dev ein.',
  'There is no gallery host at this address.':
    'Unter dieser Adresse gibt es keinen Galerie-Server.',
  'The gallery host answers too much.': 'Der Galerie-Server antwortet mit zu vielen Daten.',
  'The gallery host cannot be reached.': 'Der Galerie-Server ist nicht erreichbar.',
  'The gallery host does not accept the key.': 'Der Galerie-Server nimmt den Schlüssel nicht an.',
  'The gallery host is full. Delete galleries, or enlarge it.':
    'Der Galerie-Server ist voll. Lösche Galerien, oder vergrößere ihn.',
  'The gallery host did not accept it (status {status}).':
    'Der Galerie-Server hat es nicht angenommen (Status {status}).',
  'This gallery is no longer online.': 'Diese Galerie ist nicht mehr online.',
  'The gallery host refers to an unknown photo.':
    'Der Galerie-Server verweist auf ein unbekanntes Foto.',
  'The gallery host returned older feedback.':
    'Der Galerie-Server hat einen älteren Stand der Rückmeldungen geliefert.',
  'The gallery host returned conflicting feedback.':
    'Der Galerie-Server hat widersprüchliche Rückmeldungen geliefert.',
  'The feedback changed during the request. Try again.':
    'Die Rückmeldungen haben sich beim Abrufen geändert. Versuche es erneut.',
  'The gallery host answers in another way.': 'Der Galerie-Server antwortet anders als erwartet.',
  'A copy is missing. Update the photos.': 'Eine Kopie fehlt. Aktualisiere die Fotos.',
  'The gallery host lost some of the photos. Trying again.':
    'Dem Galerie-Server fehlen einige Fotos. Es wird noch einmal versucht.',
  'Arciva is not connected to a gallery host.': 'Arciva ist mit keinem Galerie-Server verbunden.',
  'This selection is from before the gallery was put on the internet.':
    'Diese Auswahl ist von vor dem Umzug der Galerie ins Internet.',
  'This gallery is on the internet already.': 'Diese Galerie ist schon im Internet.',
  'Enter the password for visitors again.': 'Gib das Passwort für Besucher noch einmal ein.',
  'Some photos could not be prepared. Update the photos first.':
    'Manche Fotos konnten nicht vorbereitet werden. Aktualisiere zuerst die Fotos.',
  'This gallery is not on the gallery host.': 'Diese Galerie ist nicht auf dem Galerie-Server.',
  'The photos of this gallery are still prepared.':
    'Die Fotos dieser Galerie werden noch vorbereitet.',
  'A gallery can have up to 500 photos.': 'Eine Galerie kann bis zu 500 Fotos haben.',
  'The setup has failed. Please try again.':
    'Die Einrichtung ist fehlgeschlagen. Bitte versuch es noch einmal.',
  'The setup is running already.': 'Die Einrichtung läuft schon.',
  'Use 3 to 30 small letters, digits and hyphens for the name, beginning with a letter.':
    'Nimm für den Namen 3 bis 30 kleine Buchstaben, Ziffern und Bindestriche, zuerst einen Buchstaben.',
  'Fly.io cannot be reached.': 'Fly.io ist nicht erreichbar.',
  'Fly.io does not accept this token.': 'Fly.io nimmt dieses Token nicht an.',
  'Fly.io asks for a way to pay. Add it at fly.io/dashboard, and try again.':
    'Fly.io verlangt ein Zahlungsmittel. Hinterlege es unter fly.io/dashboard, und versuch es noch einmal.',
  'Fly.io did not accept it: {reason}': 'Fly.io hat es nicht angenommen: {reason}',
  'Fly.io does not accept this token. Paste all of it, with “FlyV1” at the beginning, and check that it has not expired.':
    'Fly.io nimmt dieses Token nicht an. Füge es ganz ein, mit „FlyV1“ am Anfang, und prüfe, ob es noch gilt.',
  'This name is taken. Choose another one.': 'Dieser Name ist vergeben. Wähle einen anderen.',
  'This token may not set up anything in your organisation. Create one for the organisation.':
    'Dieses Token darf in deiner Organisation nichts einrichten. Erstelle eines für die Organisation.',
  'Fly.io does not accept this token for this name. Check the name, and that you pasted all of the token, with “FlyV1” at the beginning.':
    'Fly.io nimmt dieses Token für diesen Namen nicht an. Prüfe den Namen, und ob du das ganze Token eingefügt hast, mit „FlyV1“ am Anfang.',
  'Your token does not reach an application with this name. Check the name.':
    'Dein Token erreicht keine Anwendung mit diesem Namen. Prüfe den Namen.',
  'There is no gallery host with this name. Check the name, or set up a new one.':
    'Es gibt keinen Galerie-Server mit diesem Namen. Prüfe den Namen, oder richte einen neuen ein.',
  'Arciva cannot check the gallery host, because GitHub does not answer. Try again later.':
    'Arciva kann den Galerie-Server nicht prüfen, weil GitHub nicht antwortet. Versuch es später noch einmal.',
  'There is no gallery host with this name at Fly.io.':
    'Bei Fly.io gibt es keinen Galerie-Server mit diesem Namen.',
  'The gallery host does not run at Fly.io.': 'Der Galerie-Server läuft nicht bei Fly.io.',
  'The storage has {size} GB already. It can only become larger.':
    'Der Speicher hat schon {size} GB. Er kann nur größer werden.',
  'The gallery host is too old for this. Update it first.':
    'Der Galerie-Server ist dafür zu alt. Aktualisiere ihn zuerst.',
  'There is another application with this name.':
    'Es gibt schon eine andere Anwendung mit diesem Namen.',
  'The gallery host of this version of Arciva is not published yet.':
    'Der Galerie-Server dieser Version von Arciva ist noch nicht veröffentlicht.',
  'The gallery host does not answer yet. Try again. {reason}':
    'Der Galerie-Server antwortet noch nicht. Versuch es noch einmal. {reason}',
  'Draft not found': 'Diesen Entwurf gibt es nicht mehr.',
  'The draft was changed on another device.': 'Der Entwurf wurde auf einem anderen Gerät geändert.',
  'Add a photo first.': 'Füge zuerst ein Foto hinzu.',
  '{number} photo is no longer in the library. Replace or remove the empty places first.':
    '{number} Foto ist nicht mehr in der Mediathek. Ersetze oder entferne zuerst den leeren Platz.',
  '{number} photos are no longer in the library. Replace or remove the empty places first.':
    '{number} Fotos sind nicht mehr in der Mediathek. Ersetze oder entferne zuerst die leeren Plätze.',
  'Videos can only be in films. Take them out, or export a film.':
    'Videos passen nur in Filme. Nimm sie heraus oder exportiere einen Film.',
  'The text cannot show these characters: {unknown}':
    'Diese Zeichen kann der Text nicht darstellen: {unknown}',
  'Only printed pages can have more paper around them.':
    'Nur gedruckte Seiten können einen Beschnitt haben.',
  'The page is too large for more paper around it.': 'Die Seite ist für einen Beschnitt zu groß.',
  'The draft does not have this page.': 'Diese Seite gibt es im Entwurf nicht.',
  'The music was deleted. Choose another, or make the film without.':
    'Die Musik wurde gelöscht. Wähle andere, oder erstelle den Film ohne.',
  'The film would take {minutes} minutes. Up to {max} are possible.':
    'Der Film würde {minutes} Minuten dauern. Möglich sind bis zu {max}.',
  'Page {number} has more than one video. Put each on its own page.':
    'Seite {number} hat mehr als ein Video. Gib jedem eine eigene Seite.',
  'Music not found': 'Diese Musik gibt es nicht mehr.',
  'Delete some music first, there is a lot already.':
    'Lösche zuerst etwas Musik, es ist schon viel da.',
  'Choose an MP3, M4A, AAC, FLAC, OGG, Opus or WAV file.':
    'Wähle eine Datei mit MP3, M4A, AAC, FLAC, OGG, Opus oder WAV.',
  'This file has no music that can be read.': 'In dieser Datei ist keine lesbare Musik.',
  'Music can have up to 100 MB.': 'Musik darf bis zu 100 MB groß sein.',
  'Some photos are not ready yet.': 'Einige Fotos sind noch nicht fertig vorbereitet.',
  'Videos cannot be merged.': 'Videos lassen sich nicht zusammenfügen.',
  'Two different photos are needed.': 'Es braucht zwei verschiedene Fotos.',
  'At most {most} photos can be merged at once.':
    'Höchstens {most} Fotos lassen sich auf einmal zusammenfügen.',
  '“{name}” has no preview yet.': '„{name}“ hat noch keine Vorschau.',
  '“{names}” has too little in common with the other photos.':
    '„{names}“ hat zu wenig mit den anderen Fotos gemeinsam.',
  'The photos could not be merged.': 'Die Fotos konnten nicht zusammengefügt werden.',

  // Color
  'This is another kind of profile.': 'Das ist eine andere Art von Profil.',
  'This profile has no such file.': 'Zu diesem Profil gibt es diese Datei nicht.',
  'Only film profiles become lookup tables.': 'Nur aus Filmprofilen werden Farbtabellen.',
  'This lookup table does not exist.': 'Diese Farbtabelle gibt es nicht.',
  'These edits do not change any colors.': 'Diese Bearbeitung ändert keine Farben.',
  'These edits cannot become a lookup table.':
    'Aus dieser Bearbeitung lässt sich keine Farbtabelle machen.',
  'These charts say too little about the film.': 'Diese Farbtafeln sagen zu wenig über den Film.',
  'This profile was not made from RAW photos.': 'Dieses Profil stammt nicht aus RAW-Fotos.',
  'This is no lookup table that Arciva knows. Use a .cube or .3dl file, or a HaldCLUT picture.':
    'Diese Farbtabelle kennt Arciva nicht. Nimm eine .cube- oder .3dl-Datei oder ein HaldCLUT-Bild.',
  'The file is not complete.': 'Die Datei ist nicht vollständig.',
  'The file has numbers that cannot be read.': 'In der Datei stehen Zahlen, die nicht lesbar sind.',
  'The lookup table is too large.': 'Die Farbtabelle ist zu groß.',
  'At least one pair of charts is needed.': 'Es braucht mindestens ein Paar Farbtafeln.',
  'Too few patches of these charts can be used.':
    'Von diesen Farbtafeln sind zu wenige Felder brauchbar.',
  'This profile is not finished yet.': 'Dieses Profil ist noch nicht fertig.',
  'The colors of this camera are not known well enough.':
    'Die Farben dieser Kamera sind nicht genau genug bekannt.',

  // AI, assistant, people and things
  'Please switch on the AI functions first.': 'Schalte zuerst die KI-Funktionen ein.',
  'Please sign in to {name} first.': 'Melde dich zuerst bei {name} an.',
  'Please sign in to {name} again.': 'Melde dich noch einmal bei {name} an.',
  'This photo was not judged yet.': 'Dieses Foto wurde noch nicht bewertet.',
  'Please enter a key for {name} first.': 'Gib zuerst einen Schlüssel für {name} ein.',
  'This is not a key. Copy the whole key, please.':
    'Das ist kein Schlüssel. Bitte kopiere den ganzen Schlüssel.',
  'The stored key cannot be read any more. Please enter it again.':
    'Der gespeicherte Schlüssel lässt sich nicht mehr lesen. Bitte gib ihn noch einmal ein.',
  'The search did not work. Please try again.':
    'Die Suche hat nicht geklappt. Bitte versuch es noch einmal.',
  '{name} cannot be reached at the moment. The key was not saved.':
    '{name} ist gerade nicht erreichbar. Der Schlüssel wurde nicht gespeichert.',
  '{name} cannot be reached at the moment.': '{name} ist gerade nicht erreichbar.',
  'Another account is logged in by now. Please reload the page.':
    'Inzwischen ist ein anderes Konto angemeldet. Bitte lade die Seite neu.',
  '{name} does not accept the key. Check the key and your credit there.':
    '{name} nimmt den Schlüssel nicht an. Prüfe den Schlüssel und dein Guthaben dort.',
  'Already signed in to Codex. Please reload the page.':
    'Du bist schon bei Codex angemeldet. Bitte lade die Seite neu.',
  'Codex could not start the sign-in. Try again or use the command.':
    'Codex konnte die Anmeldung nicht starten. Versuche es erneut oder verwende den Befehl im Terminal.',
  '{program} is not installed on the server.': '{program} ist auf dem Server nicht installiert.',
  'The {kind} limit of your {program} plan is reached.':
    'Das Limit deines Tarifs bei {program} ist erreicht ({kind}).',
  'The AI gave no answer.': 'Die KI hat nicht geantwortet.',
  'The photo has no preview.': 'Das Foto hat keine Vorschau.',
  'The answer took too long.': 'Die Antwort hat zu lange gedauert.',
  'The result could not be stored.': 'Das Ergebnis konnte nicht gespeichert werden.',
  'There is no such request.': 'Diese Anfrage gibt es nicht mehr.',
  'There is no such picture.': 'Dieses Bild gibt es nicht mehr.',
  'This question is no longer open.': 'Diese Frage ist nicht mehr offen.',
  'Please stop the current request first.': 'Stoppe zuerst die laufende Anfrage.',
  'There is nothing to take back.': 'Es gibt nichts zurückzunehmen.',
  'Your last changes are still being taken back. Please wait.':
    'Deine letzten Änderungen werden noch zurückgenommen. Bitte warte kurz.',
  'Please write this request again.': 'Bitte schreib diese Anfrage noch einmal.',
  'Please attach the picture again.': 'Bitte hänge das Bild noch einmal an.',
  'The assistant is still working on your last request.':
    'Der Assistent arbeitet noch an deiner letzten Anfrage.',
  'The assistant is still working in another chat.':
    'Der Assistent arbeitet noch in einem anderen Chat.',
  'Please start a new chat.': 'Bitte fang einen neuen Chat an.',
  'This chat is in the archive. Unarchive it to go on.':
    'Dieser Chat ist im Archiv. Hol ihn heraus, um weiterzumachen.',
  'This request is too old to go on with. Please ask again.':
    'Diese Anfrage ist zu alt, um damit weiterzumachen. Bitte frag noch einmal.',
  'There is no such chat.': 'Diesen Chat gibt es nicht mehr.',
  'The assistant is busy. Please try again in a moment.':
    'Der Assistent ist beschäftigt. Bitte versuch es gleich noch einmal.',
  'Arciva was restarted meanwhile.': 'Arciva wurde inzwischen neu gestartet.',
  'The AI functions were switched off.': 'Die KI-Funktionen wurden ausgeschaltet.',
  'Nothing has happened for {minutes} minutes.': 'Seit {minutes} Minuten ist nichts passiert.',
  'There is nothing left to do.': 'Es ist nichts mehr zu tun.',
  'You have asked for something else since. Please ask again.':
    'Du hast inzwischen etwas anderes gefragt. Bitte frag noch einmal.',
  'No photos were changed.': 'Es wurden keine Fotos geändert.',
  '1 photo was changed.': '1 Foto wurde geändert.',
  '{n} photos were changed.': '{n} Fotos wurden geändert.',
  '1 photo is left.': '1 Foto ist noch offen.',
  '{n} photos are left.': '{n} Fotos sind noch offen.',
  '{n} of them may be changed already.': '{n} davon sind vielleicht schon geändert.',
  '1 photo had these values already.': '1 Foto hatte diese Werte schon.',
  '{n} photos had these values already.': '{n} Fotos hatten diese Werte schon.',
  '1 photo could not be changed.': '1 Foto ließ sich nicht ändern.',
  '{n} photos could not be changed.': '{n} Fotos ließen sich nicht ändern.',
  '1 photo does not look like a scan of film.': '1 Foto sieht nicht nach einem Scan von Film aus.',
  '{n} photos do not look like scans of film.': '{n} Fotos sehen nicht nach Scans von Film aus.',
  'The steps above say what else was done.': 'Was sonst passiert ist, steht in den Schritten oben.',
  '“Continue” goes on with the rest.': '„Weiter“ macht mit dem Rest weiter.',
  '“Continue” goes on with your request.': '„Weiter“ macht mit deiner Anfrage weiter.',
  'The assistant did not finish. Please try again.':
    'Der Assistent ist nicht fertig geworden. Bitte versuch es noch einmal.',
  'The server is signed out of {name}.': 'Der Server ist bei {name} abgemeldet.',
  'There are too many pictures. Please start a new chat.':
    'Es sind zu viele Bilder. Bitte fang einen neuen Chat an.',
  'This file is no picture that can be read.': 'Diese Datei ist kein lesbares Bild.',
  'This picture is too large.': 'Dieses Bild ist zu groß.',
  'This picture is too small to see a look in it.':
    'Dieses Bild ist zu klein, um darin einen Look zu erkennen.',
  'Please turn on the recognition first.': 'Schalte zuerst die Erkennung ein.',
  'This was not found in any photo.': 'Das wurde in keinem Foto gefunden.',
  'There is no such person or thing.': 'Diese Person oder dieses Ding gibt es nicht mehr.',
  'Arciva has not looked at this photo yet.': 'Arciva hat sich dieses Foto noch nicht angesehen.',
  'A photo cannot be both.': 'Ein Foto kann nicht beides sein.',
  'There is nothing to be found here.': 'Hier ist nichts zu finden.',
  'A person and a thing cannot be the same.':
    'Eine Person und ein Ding können nicht dasselbe sein.',

  // Switching from another app
  'catalog not found': 'Diesen Katalog gibt es nicht mehr.',
  'The catalog is still being read.': 'Der Katalog wird noch gelesen.',
  'The catalog is not read yet.': 'Der Katalog ist noch nicht gelesen.',
  'The catalog is too large.': 'Der Katalog ist zu groß.',
  'The catalog could not be read.': 'Der Katalog konnte nicht gelesen werden.',
  'The catalog is damaged.': 'Der Katalog ist beschädigt.',
  'The catalog has no photos.': 'Im Katalog sind keine Fotos.',
  'The file is damaged, or no catalog.': 'Die Datei ist beschädigt oder kein Katalog.',
  'This is a ZIP file. Unpack it and choose the catalog in it.':
    'Das ist eine ZIP-Datei. Entpacke sie, und wähle den Katalog darin.',
  'The file is no catalog of Lightroom Classic or Capture One.':
    'Die Datei ist kein Katalog von Lightroom Classic oder Capture One.',
  'The server was started again. Choose the catalog once more.':
    'Der Server wurde neu gestartet. Wähle den Katalog noch einmal.',

  // Helpers
  'This computer is not connected any more.': 'Dieser Computer ist nicht mehr verbunden.',
  'This code is wrong or too old. Ask the server for a new one.':
    'Der Code ist falsch oder zu alt. Hol dir auf dem Server einen neuen.',
  'The network card of this computer is not known.':
    'Die Netzwerkkarte dieses Computers ist nicht bekannt.',
  'The server cannot reach its network.': 'Der Server erreicht das Netzwerk nicht.',
  'The helper disappeared.': 'Der Helfer war plötzlich weg.',
  'It did not say why.': 'Er hat keinen Grund genannt.',
  'The server could not store the result.': 'Der Server konnte das Ergebnis nicht speichern.',
  'The result is too large to send.': 'Das Ergebnis ist zu groß zum Übertragen.',
  'The models could not be loaded from the internet.':
    'Die Modelle konnten nicht aus dem Internet geladen werden.',
  'No graphics card was found that Arciva can use.':
    'Es wurde keine Grafikkarte gefunden, die Arciva nutzen kann.',
  'This package of Arciva cannot use graphics cards.':
    'Dieses Paket von Arciva kann keine Grafikkarten nutzen.',
  'The graphics card calculates wrong numbers.': 'Die Grafikkarte rechnet falsch.',
  'The graphics card finds other things than the processor.':
    'Die Grafikkarte findet andere Dinge als der Prozessor.',
  'The graphics card is not faster than the processor.':
    'Die Grafikkarte ist nicht schneller als der Prozessor.',
  'The graphics card did not answer.': 'Die Grafikkarte hat nicht geantwortet.',
  'The driver of the graphics card has crashed.': 'Der Treiber der Grafikkarte ist abgestürzt.',
  'The graphics card cannot be used.': 'Die Grafikkarte ist nicht nutzbar.',
  'The graphics card cannot be used: {reason}': 'Die Grafikkarte ist nicht nutzbar: {reason}',

  // Questions of the assistant before a change, their buttons, and its steps. In the braces
  // are also words of the server, see `WORDS` in shared/i18n.ts.
  '“{name}”': '„{name}“',
  '{doing} ({done} of {all})': '{doing} ({done} von {all})',
  '{doing}, read {first} to {last}': '{doing}, gelesen {first} bis {last}',
  'Adjust {photos}?': '{photos} bearbeiten?',
  'Adding {photos}': 'Fügt {photos} hinzu',
  'Adjusting {photos}': 'Bearbeitet {photos}',
  'Adjusted {photos}: {list}': '{photos} bearbeitet: {list}',
  'Correct {photos}?': '{photos} korrigieren?',
  'Correcting {photos}': 'Korrigiert {photos}',
  'Corrected {photos}': '{photos} korrigiert',
  'Reset {photos}?': '{photos} zurücksetzen?',
  'Resetting {photos}': 'Setzt {photos} zurück',
  'Reset {photos}': '{photos} zurückgesetzt',
  'Copy adjustments to {photos}?': 'Einstellungen auf {photos} übertragen?',
  'Copying adjustments to {photos}': 'Überträgt Einstellungen auf {photos}',
  'Copied adjustments to {photos}': 'Einstellungen auf {photos} übertragen',
  'Apply the look to {photos}?': 'Look auf {photos} anwenden?',
  'Applying {title} to {photos}': 'Wendet {title} auf {photos} an',
  'Applied {title} to {photos}': '{title} auf {photos} angewendet',
  'Change the look of {photos}?': 'Look von {photos} ändern?',
  'Matching {photos} to the look of the example': 'Gleicht {photos} an das Beispiel an',
  'Matched {photos} to the look of the example': '{photos} an das Beispiel angeglichen',
  'Matching {photos} to the style of {name}': 'Gleicht {photos} an den Stil von {name} an',
  'Matched {photos} to the style of {name}': '{photos} an den Stil von {name} angeglichen',
  'Turn {photos}?': '{photos} drehen?',
  'Turning {photos}': 'Dreht {photos}',
  'Turned {photos}': '{photos} gedreht',
  'Rate {photos}?': '{photos} bewerten?',
  'Rating {photos}': 'Bewertet {photos}',
  'Marked {photos}: {list}': '{photos} markiert: {list}',
  'Take over the suggested stars of {photos}?': 'Vorgeschlagene Sterne von {photos} übernehmen?',
  'Taking over the suggested stars of {photos}':
    'Übernimmt die vorgeschlagenen Sterne von {photos}',
  'Took over the stars of {photos}': 'Sterne von {photos} übernommen',
  'Change the date of {photos}?': 'Datum von {photos} ändern?',
  'Changing the date of {photos}': 'Ändert das Datum von {photos}',
  'Changed the date of {photos}': 'Datum von {photos} geändert',
  'Change the place of {photos}?': 'Ort von {photos} ändern?',
  'Changing the place of {photos}': 'Ändert den Ort von {photos}',
  'Changed the place of {photos}': 'Ort von {photos} geändert',
  'Remove {photos} from {title}?': '{photos} aus {title} entfernen?',
  'Removing {photos} from {title}': 'Entfernt {photos} aus {title}',
  'Removed {photos} from {title}': '{photos} aus {title} entfernt',
  'Move {photos} to the trash?': '{photos} in den Papierkorb legen?',
  'Moving {photos} to the trash': 'Legt {photos} in den Papierkorb',
  'Moved {photos} to the trash': '{photos} in den Papierkorb gelegt',
  'Restore {photos}?': '{photos} wiederherstellen?',
  'Restoring {photos}': 'Stellt {photos} wieder her',
  'Restored {photos}': '{photos} wiederhergestellt',
  'Export {photos}?': '{photos} exportieren?',
  'Exporting {photos}': 'Exportiert {photos}',
  'Exporting {photos} ({done} done)': 'Exportiert {photos} ({done} fertig)',
  'Exported {photos}': '{photos} exportiert',
  'Sort {photos} into {projects}?': '{photos} auf {projects} verteilen?',
  '{title} ({number}),': '{title} ({number}),',
  '{title} ({number})': '{title} ({number})',
  'Sorting {photos} into {projects}': 'Verteilt {photos} auf {projects}',
  'Sorted {photos} into {projects}': '{photos} auf {projects} verteilt',
  'Created the project {title} with {photos}': 'Projekt {title} mit {photos} angelegt',
  'Created the project {title}': 'Projekt {title} angelegt',
  'Added {photos} to {title}': '{photos} zu {title} hinzugefügt',
  'Changing a project': 'Ändert ein Projekt',
  'Changed the project {title}: {list}': 'Projekt {title} geändert: {list}',
  'You gave 5 stars to {number} of them yourself.':
    'Davon hast du {number} selbst mit 5 Sternen bewertet.',
  'You gave stars to {number} of them yourself.': 'Davon hast du {number} selbst bewertet.',
  'You gave {stars} stars or more to {number} of them yourself.':
    'Davon hast du {number} selbst mit mindestens {stars} Sternen bewertet.',
  'You gave these stars to none of them yourself.': 'Davon hast du keins selbst so bewertet.',
  'They only have stars that the AI suggested.': 'Die Sterne sind nur ein Vorschlag der KI.',
  'The other one only has stars that the AI suggested.':
    'Beim anderen sind die Sterne nur ein Vorschlag der KI.',
  'The other {number} only have stars that the AI suggested.':
    'Bei den anderen {number} sind die Sterne nur ein Vorschlag der KI.',
  'All {number}': 'Alle {number}',
  'Only my {number}': 'Nur meine {number}',
  'Only my photo': 'Nur mein Foto',
  Sort: 'Verteilen',
  'Have {photos} described by {name}?': '{photos} von {name} beschreiben lassen?',
  'Have {photos} judged again by {name}?': '{photos} von {name} neu beurteilen lassen?',
  'This counts towards your plan.': 'Das zählt zum Verbrauch deines Tarifs.',
  'Your own stars stay.': 'Deine eigenen Sterne bleiben.',
  Describe: 'Beschreiben',
  'Judge again': 'Neu beurteilen',
  'Looked for photos without a description': 'Fotos ohne Beschreibung gesucht',
  'Has {photos} described in the background': 'Lässt {photos} im Hintergrund beschreiben',
  'Looked for photos to judge again': 'Fotos für eine neue Bewertung gesucht',
  'Has {photos} judged again in the background': 'Lässt {photos} im Hintergrund neu beurteilen',
  'Looked at your library': 'Mediathek angesehen',
  'Looked at who Arciva recognises': 'Nachgesehen, wen Arciva erkennt',
  'Searching your photos': 'Durchsucht deine Fotos',
  'Searching {title}': 'Sucht {title}',
  'Searched: {photos}': 'Gesucht: {photos}',
  // Before the next one, which would take “a” in “b” as one title.
  'Searched for {title} in {project}: {photos}': '{title} in {project} gesucht: {photos}',
  'Searched for {title}: {photos}': '{title} gesucht: {photos}',
  'Searched in {title}: {photos}': 'In {title} gesucht: {photos}',
  'Searched in the trash: {photos}': 'Im Papierkorb gesucht: {photos}',
  'Searched for {title} in the trash: {photos}': '{title} im Papierkorb gesucht: {photos}',
  'Looked for similar photos': 'Ähnliche Fotos gesucht',
  'Looked for similar photos: 1 group': 'Ähnliche Fotos gesucht: 1 Gruppe',
  'Looked for similar photos: {number} groups': 'Ähnliche Fotos gesucht: {number} Gruppen',
  'Read the details of a photo': 'Angaben zu einem Foto gelesen',
  'Looking at your example picture': 'Sieht sich dein Beispielbild an',
  'Looking at {photos}': 'Sieht sich {photos} an',
  'Looked at the guide: {topic}': 'In der Anleitung nachgesehen',
  'Looked at {photos} together': '{photos} zusammen angesehen',
  'Looked at a photo': 'Ein Foto angesehen',
  'Looked at the library of photographers': 'Sammlung der Fotografen angesehen',
  'Looked at {name}': '{name} angesehen',
  'Checking the mask of {title}': 'Prüft die Maske von {title}',
  'Working on {title}': 'Arbeitet an {title}',
  'Removed the layer {title} from {photos}': 'Ebene {title} von {photos} entfernt',
  'Looked at the films': 'Filme angesehen',
  'Developing {photos}': 'Entwickelt {photos}',
  'Develop {photos} as film?': '{photos} als Film entwickeln?',
  'Developed {photos}': '{photos} entwickelt',
  'Developed {photos}: {list}': '{photos} entwickelt: {list}',
  'Warm 200': 'Warm 200',
  'Lively 400': 'Lebhaft 400',
  'Portrait 400': 'Porträt 400',
  'Landscape 100': 'Landschaft 100',
  'Fresh 200': 'Frisch 200',
  'Green 400': 'Grün 400',
  'Tungsten 800': 'Kunstlicht 800',
  'Vivid 50': 'Kräftig 50',
  'Neutral 100': 'Neutral 100',
  'Cool 100': 'Kühl 100',
  'Classic 64': 'Klassisch 64',
  'Classic 400': 'Klassisch 400',
  'Modern 100': 'Modern 100',
  'Soft 400': 'Weich 400',
  'Classic 125': 'Klassisch 125',
  'Low light 3200': 'Nacht 3200',
  'Crisp 100': 'Klar 100',
  Flat: 'Flach',
  'Lab print': 'Laborabzug',
  'Portrait print': 'Porträtabzug',
  Vivid: 'Kräftig',
  Golden: 'Golden',
  'Cool green': 'Kühles Grün',
  Cinema: 'Kino',
  'Faded print': 'Verblasster Abzug',
  'Normal paper': 'Normales Papier',
  'Hard paper': 'Hartes Papier',
  'Warm paper': 'Warmtonpapier',
  Selenium: 'Selen',
  Sepia: 'Sepia',
  Cyanotype: 'Cyanotypie',
  'Looked at the templates for layers': 'Vorlagen für Ebenen angesehen',
  'Prepared {title} in {photos}': '{title} in {photos} vorbereitet',
  'Adjusted {title} in {photos}': '{title} in {photos} bearbeitet',
  'Measuring {photos}': 'Misst {photos}',
  'Compared {photos} side by side': '{photos} nebeneinander verglichen',
  'Compared with the look of the example': 'Mit dem Beispiel verglichen',
  'Compared with the style of {name}': 'Mit dem Stil von {name} verglichen',
  '{title} is not in the library of photographers':
    '{title} ist nicht in der Sammlung der Fotografen',
  'Read about {name}': 'Über {name} gelesen',
  'Saved the look {title}': 'Look {title} gespeichert',
  'Removed the look {title}': 'Look {title} entfernt',
  'Looked up: {list}': 'Nachgelesen: {list}',
  'Shows you: {topic}': 'Zeigt dir, wo es ist',
  'Calculated it': 'Ausgerechnet',
  'Checked the storage': 'Speicherplatz geprüft',
  'Opened a photo': 'Foto geöffnet',
  'Opened the project {title}': 'Projekt {title} geöffnet',
  'Opened the projects': 'Projekte geöffnet',
  'Opened the library': 'Mediathek geöffnet',
  'Opened people and things': 'Personen und Dinge geöffnet',
  'Opened the archive': 'Archiv geöffnet',
  'Opened the trash': 'Papierkorb geöffnet',
  'Opened the similar photos': 'Ähnliche Fotos geöffnet',
  'Opened the settings': 'Einstellungen geöffnet',
  'Switched to light colors': 'Helle Farben eingestellt',
  'Switched to dark colors': 'Dunkle Farben eingestellt',
  'Switched to the colors of the device': 'Farben des Geräts eingestellt',

  // What a change has set, for `{list}` above
  exposure: 'Belichtung',
  contrast: 'Kontrast',
  highlights: 'Lichter',
  shadows: 'Tiefen',
  temperature: 'Temperatur',
  tint: 'Tönung',
  vibrance: 'Dynamik',
  saturation: 'Sättigung',
  clarity: 'Klarheit',
  dehaze: 'Dunst entfernen',
  sharpen: 'Schärfe',
  vignette: 'Vignette',
  curves: 'Kurven',
  'split toning': 'Teiltonung',
  'color grading': 'Color Grading',
  'black and white': 'Schwarz-Weiß',
  levels: 'Tonwerte',
  texture: 'Struktur',
  'point color': 'Punktfarbe',
  'strength of the look': 'Stärke des Looks',
  defringe: 'Farbsäume',
  grain: 'Körnung',
  denoise: 'Rauschen',
  crop: 'Zuschnitt',
  geometry: 'Geometrie',
  distortion: 'Verzeichnung',
  profile: 'Profil',
  '1 star': '1 Stern',
  '{number} stars': '{number} Sterne',
  picked: 'behalten',
  'not picked': 'nicht mehr behalten',
  rejected: 'aussortiert',
  'not rejected': 'nicht mehr aussortiert',
  'no color label': 'ohne Farbmarkierung',
  title: 'Titel',
  client: 'Kunde',
  note: 'Notiz',
  tags: 'Tags',
  'stacked pairs': 'Paare gestapelt',
  archived: 'archiviert',
  'taken from the archive': 'aus dem Archiv geholt',
  cover: 'Titelbild',
  'red label': 'Farbmarkierung Rot',
  'green label': 'Farbmarkierung Grün',
  'blue label': 'Farbmarkierung Blau',
  'yellow label': 'Farbmarkierung Gelb',
  'purple label': 'Farbmarkierung Lila',

  // Topics the assistant reads about, for `{list}` above
  basics: 'Grundlagen',
  import: 'Import',
  projects: 'Projekte',
  find: 'Suchen',
  albums: 'Alben',
  select: 'Auswählen',
  rate: 'Bewerten',
  edit: 'Bearbeiten',
  layers: 'Ebenen',
  'copy edits': 'Einstellungen übertragen',
  film: 'Film',
  looks: 'Looks',
  'color chart': 'Farbtafel',
  'lookup tables': 'Farbtabellen',
  versions: 'Versionen',
  turn: 'Drehen',
  dates: 'Datum',
  texts: 'Texte',
  export: 'Export',
  'social media': 'Soziale Medien',
  similar: 'Ähnliche Fotos',
  trash: 'Papierkorb',
  'download everything': 'Alles herunterladen',
  storage: 'Speicherplatz',
  ai: 'KI',
  settings: 'Einstellungen',
  keyboard: 'Tastatur',
  'phone app': 'Handy-App',
  assistant: 'Assistent',
  'aperture and depth of field': 'Blende und Schärfentiefe',
  'shutter speed and motion': 'Belichtungszeit und Bewegung',
  'iso and noise': 'ISO und Rauschen',
  'metering and compensation': 'Belichtungsmessung und Korrektur',
  'histogram and clipping': 'Histogramm und ausgefressene Stellen',
  'white balance': 'Weißabgleich',
  'focal length and perspective': 'Brennweite und Perspektive',
  'sensor size and crop factor': 'Sensorgröße und Cropfaktor',
  focusing: 'Fokussieren',
  'sharpness and diffraction': 'Schärfe und Beugung',
  'raw and jpeg': 'RAW und JPEG',
  'dynamic range': 'Dynamikumfang',
  light: 'Licht',
  'golden and blue hour': 'Goldene und blaue Stunde',
  flash: 'Blitz',
  filters: 'Filter',
  composition: 'Bildaufbau',
  color: 'Farbe',
  portraits: 'Porträts',
  landscapes: 'Landschaften',
  'street photography': 'Straßenfotografie',
  'night and long exposure': 'Nacht und Langzeitbelichtung',
  macro: 'Makro',
  'printing and resolution': 'Druck und Auflösung',
  'color spaces': 'Farbräume',
  'order of editing': 'Reihenfolge beim Bearbeiten',
  'editing sliders': 'Regler beim Bearbeiten',
  'film looks': 'Filmlooks',
  'rights to photos': 'Rechte an Fotos',
  // Camera profiles, see native/src/profiles.json
  'Amber highlights, rich shadows': 'Bernsteinfarbene Lichter, satte Schatten',
  'Balanced, for everything': 'Ausgewogen, für alles',
  'Black and white with rich detail': 'Schwarz-Weiß mit vielen Details',
  'Bright and lively': 'Hell und lebendig',
  'Bright and simple': 'Hell und schlicht',
  'Bright, airy and soft': 'Hell, luftig und weich',
  'Brown toned': 'Braun getönt',
  'Clean highlights': 'Klare Lichter',
  'Colors as measured in daylight': 'Farben wie bei Tageslicht gemessen',
  'Crisp, for everything': 'Knackig, für alles',
  'Dark and dense': 'Dunkel und dicht',
  'Dark black and white': 'Dunkles Schwarz-Weiß',
  'Dark skies, more contrast': 'Dunkler Himmel, mehr Kontrast',
  'Gentle contrast, fine structures': 'Sanfter Kontrast, feine Strukturen',
  'Glowing reds and oranges': 'Leuchtendes Rot und Orange',
  'Hard tones, like a print from color negative film': 'Harte Töne, wie ein Abzug vom Farbnegativ',
  'Less contrast in the dark': 'Weniger Kontrast in den Tiefen',
  'Lively blues and greens': 'Lebendiges Blau und Grün',
  'Matte, with less contrast': 'Matt, mit weniger Kontrast',
  'Moody, with calm greens and skies': 'Stimmungsvoll, mit ruhigem Grün und Himmel',
  'Muted colors, firm shadows': 'Gedämpfte Farben, kräftige Schatten',
  'Natural, smooth skin': 'Natürliche, glatte Haut',
  'Neutral, for the RAW files of all cameras': 'Neutral, für die RAW-Dateien aller Kameras',
  'Pale colors, high contrast': 'Blasse Farben, hoher Kontrast',
  'Plain black and white': 'Schlichtes Schwarz-Weiß',
  'Pleasant skin': 'Angenehme Hauttöne',
  'Portraits with more color': 'Porträts mit mehr Farbe',
  'Portraits with soft tones': 'Porträts mit weichen Tönen',
  'Portraits with some contrast': 'Porträts mit etwas Kontrast',
  'Restrained, for editing': 'Zurückhaltend, zum Bearbeiten',
  'Slightly darker skies': 'Etwas dunklerer Himmel',
  'Smooth, rosy skin': 'Glatte, rosige Haut',
  'Soft black and white': 'Weiches Schwarz-Weiß',
  'Soft colors, flat like a movie': 'Weiche Farben, flach wie im Kino',
  'Soft skin': 'Weiche Haut',
  'Soft tones, lively colors': 'Weiche Töne, lebendige Farben',
  'Strong blues and greens': 'Kräftiges Blau und Grün',
  'Strong colors and contrast': 'Kräftige Farben und Kontraste',
  'Strong colors, for landscapes': 'Kräftige Farben, für Landschaften',
  'Strong reds and yellows': 'Kräftiges Rot und Gelb',
  'True colors, crisp tones': 'Echte Farben, klare Töne',
  'Very little contrast, for editing': 'Sehr wenig Kontrast, zum Bearbeiten',
  'Very strong colors and contrast': 'Sehr kräftige Farben und Kontraste',
}

export default texts
