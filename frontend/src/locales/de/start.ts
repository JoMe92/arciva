import type { Texts } from '../../shared/i18n'

const texts: Texts = {
  'Your photos on this phone': 'Deine Fotos auf diesem Handy',
  'Choose albums and edit photos without an account. You can connect a server later in Settings.':
    'Wähle Alben aus und bearbeite Fotos ohne Konto. In den Einstellungen kannst du später einen Server verbinden.',
  'Use on this phone': 'Auf diesem Handy verwenden',
  // components/ActionBar.tsx
  'Selected photos': 'Ausgewählte Fotos',
  More: 'Mehr',
  // components/ActiveFilters.tsx
  'Active filters': 'Aktive Filter',
  'Remove filter: {label}': 'Filter entfernen: {label}',
  'Clear all': 'Alle zurücksetzen',
  // components/AppLockSettings.tsx
  'App lock': 'App-Sperre',
  'Lock Arciva on this phone': 'Arciva auf diesem Handy sperren',
  'Arciva asks for your fingerprint, face or the code of this phone when you open it, and when you were away for a minute. The overview of open apps does not show your photos.':
    'Arciva fragt nach Fingerabdruck, Gesicht oder dem Code dieses Handys, wenn du es öffnest und wenn du eine Minute weg warst. Die Übersicht der offenen Apps zeigt deine Fotos nicht.',
  'Set up a screen lock in the settings of this phone first.':
    'Richte zuerst in den Einstellungen dieses Handys eine Bildschirmsperre ein.',
  // components/AppMenu.tsx
  Projects: 'Projekte',
  'Shift + P': 'Umschalt + P',
  Library: 'Mediathek',
  'Shift + L': 'Umschalt + L',
  Archive: 'Archiv',
  'Shift + A': 'Umschalt + A',
  Open: 'Öffnen',
  'Open in new tab': 'In neuem Tab öffnen',
  'Copy link': 'Link kopieren',
  'Keyboard shortcuts': 'Tastenkürzel',
  Settings: 'Einstellungen',
  Link: 'Link',
  Page: 'Seite',
  // components/AppNav.tsx
  '{label}, {n} new selection': '{label}, {n} neue Auswahl',
  '{label}, {n} new selections': '{label}, {n} neue Auswahlen',
  Main: 'Hauptmenü',
  '{label} ({news} new)': '{label} ({news} neu)',
  'Back to the library': 'Zurück zur Mediathek',
  'Application settings': 'Einstellungen der App',
  'User guide': 'Anleitung',
  'Log out': 'Abmelden',
  'Could not log out. {message}': 'Das Abmelden hat nicht geklappt. {message}',
  'Your server did not send the present stars and edits. Try again.':
    'Dein Server hat die aktuellen Sterne und Bearbeitungen nicht geschickt. Versuche es noch einmal.',
  // components/AppearanceSettings.tsx
  'Automatic ¦ short': 'Auto',
  System: 'System',
  Light: 'Hell',
  Dark: 'Dunkel',
  Small: 'Klein',
  Medium: 'Mittel',
  Large: 'Groß',
  Automatic: 'Automatisch',
  'Light gray': 'Hellgrau',
  Gray: 'Grau',
  'Dark gray': 'Dunkelgrau',
  Appearance: 'Darstellung',
  'Light or dark. “System” follows this device.':
    'Hell oder dunkel. „System“ richtet sich nach diesem Gerät.',
  'Around an open photo': 'Rund um ein geöffnetes Foto',
  'A neutral gray, so that you see the colors of the photo as they are.':
    'Ein neutrales Grau, damit du die Farben des Fotos unverfälscht siehst.',
  Thumbnails: 'Vorschaubilder',
  'You can also pinch with two fingers on the photos.':
    'Du kannst die Fotos auch mit zwei Fingern größer oder kleiner ziehen.',
  // components/BackupSettings.tsx
  'Arciva may not see all photos of this device. Allow “Full Access” in the Settings, under Apps, Arciva, Photos.':
    'Arciva darf nicht alle Fotos dieses Geräts sehen. Erlaube in den Einstellungen unter Apps, Arciva, Fotos den „Vollen Zugriff“.',
  'Arciva may not see all photos of this phone. To change access, touch and hold this app’s icon. Open App info, then Permissions and Photos and videos.':
    'Arciva darf nicht alle Fotos dieses Handys sehen. Um den Zugriff zu ändern, halte das Symbol dieser App gedrückt. Öffne „App-Info“, dann „Berechtigungen“ und „Fotos und Videos“.',
  'The backup belongs to another account of this server. Turn it off and on again to use yours.':
    'Die Sicherung gehört zu einem anderen Konto dieses Servers. Schalte sie aus und wieder ein, um deines zu verwenden.',
  'You were logged out. The backup goes on after the next login.':
    'Du wurdest abgemeldet. Die Sicherung geht weiter, sobald du dich wieder anmeldest.',
  'Another device has the address of your server in this network. The backup waits for yours. If it was set up anew, choose it again on the login page.':
    'In diesem Netzwerk hat ein anderes Gerät die Adresse deines Servers. Die Sicherung wartet auf deinen. Wenn er neu eingerichtet wurde, wähle ihn auf der Anmeldeseite noch einmal aus.',
  'Arciva cannot read its library on this phone. Until then, nothing is sent, as you may have removed some of the photos. The backup tries it again by itself. If this stays, restart the phone.':
    'Arciva kann seine Bibliothek auf diesem Handy nicht lesen. Bis dahin wird nichts gesendet, denn du hast vielleicht Fotos davon entfernt. Die Sicherung versucht es von selbst wieder. Bleibt das so, starte das Handy neu.',
  'The server does not answer. The backup tries it again later.':
    'Der Server antwortet nicht. Die Sicherung versucht es später noch einmal.',
  'There are no photos in the chosen albums.': 'In den ausgewählten Alben sind keine Fotos.',
  '{done} of {all} backed up. Backing up now.': '{done} von {all} gesichert. Die Sicherung läuft.',
  '{done} of {all} backed up. {waiting} waiting.':
    '{done} von {all} gesichert. {waiting} in der Warteschlange.',
  'Backup of this phone': 'Sicherung dieses Handys',
  'Back up new photos and videos': 'Neue Fotos und Videos sichern',
  'They go to your library, also while the app is closed. Until then, you see them there with “On phone”. Photos you delete in Arciva stay on the phone and are not sent again.':
    'Sie kommen in deine Mediathek, auch wenn die App geschlossen ist. Bis dahin siehst du sie dort mit dem Hinweis „Auf dem Handy“. Fotos, die du in Arciva löschst, bleiben auf dem Handy und werden nicht noch einmal gesendet.',
  'iOS decides how often this happens in the background. Open Arciva now and then to be sure.':
    'iOS entscheidet, wie oft das im Hintergrund geschieht. Öffne Arciva ab und zu, um sicherzugehen.',
  'Also with mobile data': 'Auch über mobile Daten',
  Albums: 'Alben',
  '{value} could not be backed up': '{value} nicht gesichert',
  'Back up now': 'Jetzt sichern',
  'Free up space': 'Speicherplatz freigeben',
  // components/BrokenPhoto.tsx
  'Could not be read': 'Nicht lesbar',
  // components/DialogHeader.tsx
  // components/ErrorBoundary.tsx
  'Something went wrong while loading this panel. Close it and try again.':
    'Beim Laden dieses Bereichs ist etwas schiefgegangen. Schließe ihn und versuche es noch einmal.',
  // components/FreeSpaceDialog.tsx
  'Older than a year': 'Älter als ein Jahr',
  'Older than 3 months': 'Älter als 3 Monate',
  'Older than 30 days': 'Älter als 30 Tage',
  'None of them': 'Keine davon',
  'Also what I deleted in Arciva': 'Auch was ich in Arciva gelöscht habe',
  'Of every age. Photos in the trash stay until you empty it, or Arciva does so after some time.':
    'Egal wie alt. Fotos im Papierkorb bleiben, bis du ihn leerst oder Arciva es nach einiger Zeit tut.',
  'Android does not ask about {value} of them, because it does not know this file as a photo, such as a RAW file. Afterwards, there is no copy any more.':
    'Nach {value} davon fragt Android nicht, weil es diese Datei nicht als Foto kennt, etwa eine RAW-Datei. Danach gibt es keine Kopie mehr.',
  'Android does not ask about {value} of them, because it does not know these files as photos, such as RAW files. Afterwards, there is no copy any more.':
    'Nach {value} davon fragt Android nicht, weil es diese Dateien nicht als Fotos kennt, etwa RAW-Dateien. Danach gibt es keine Kopie mehr.',
  'Asking your server about each photo…': 'Dein Server wird nach jedem Foto gefragt…',
  '{value} of them is deleted in Arciva, and is gone for good afterwards.':
    '{value} davon ist in Arciva gelöscht und danach endgültig weg.',
  '{value} of them are deleted in Arciva, and are gone for good afterwards.':
    '{value} davon sind in Arciva gelöscht und danach endgültig weg.',
  '{value} stays, because it is still in the trash of Arciva.':
    '{value} bleibt, weil es noch im Papierkorb von Arciva ist.',
  '{value} stay, because they are still in the trash of Arciva.':
    '{value} bleiben, weil sie noch im Papierkorb von Arciva sind.',
  '1 photo or video': '1 Foto oder Video',
  '{count} photos and videos': '{count} Fotos und Videos',
  'Delete from this phone': 'Von diesem Handy löschen',
  'Photos that were backed up are deleted from this phone, and stay in Arciva. Right before, Arciva checks that the server still has each file.':
    'Gesicherte Fotos werden von diesem Handy gelöscht und bleiben in Arciva. Unmittelbar davor prüft Arciva, ob der Server jede Datei noch hat.',
  'Live Photos, bursts and photos that you edited in the Photos app stay, because the server does not have everything of them. If you use iCloud Photos, the others also disappear from your other devices. iOS keeps deleted photos for 30 days under Recently Deleted, and frees the space afterwards.':
    'Live Photos, Serienbilder und Fotos, die du in der App „Fotos“ bearbeitet hast, bleiben, weil der Server nicht alles davon hat. Wenn du iCloud-Fotos nutzt, verschwinden die anderen auch von deinen übrigen Geräten. iOS behält gelöschte Fotos 30 Tage lang unter „Zuletzt gelöscht“ und gibt den Platz erst danach frei.',
  Photos: 'Fotos',
  'This needs Android 11 or later.': 'Dafür brauchst du Android 11 oder neuer.',
  'There is nothing to delete.': 'Es gibt nichts zu löschen.',
  '{value} deleted from this phone.': '{value} von diesem Handy gelöscht.',
  'Nothing was deleted.': 'Es wurde nichts gelöscht.',
  '{value} stays, because the server does not have exactly this file, or iOS does not allow it.':
    '{value} bleibt, weil der Server genau diese Datei nicht hat oder iOS es nicht erlaubt.',
  '{value} stay, because the server does not have exactly these files, or iOS does not allow it.':
    '{value} bleiben, weil der Server genau diese Dateien nicht hat oder iOS es nicht erlaubt.',
  '{value} stays, because the server does not have exactly this file, or Android does not allow it.':
    '{value} bleibt, weil der Server genau diese Datei nicht hat oder Android es nicht erlaubt.',
  '{value} stay, because the server does not have exactly these files, or Android does not allow it.':
    '{value} bleiben, weil der Server genau diese Dateien nicht hat oder Android es nicht erlaubt.',
  // components/AnalogSettings.tsx
  'Show the tools for film': 'Werkzeuge für Film zeigen',
  'Develops scans of negatives and slides, and adds film and camera. Counts on all your devices. Developed photos stay as they are.':
    'Entwickelt Scans von Negativen und Dias und ergänzt Film und Kamera. Gilt auf allen deinen Geräten. Entwickelte Fotos bleiben, wie sie sind.',
  // components/LanguageSettings.tsx
  'Counts on this device. “Automatic” follows the browser.':
    'Gilt auf diesem Gerät. „Automatisch“ richtet sich nach dem Browser.',
  Language: 'Sprache',
  'Try again when all photos and changes are on the server.':
    'Versuche es noch einmal, wenn alle Fotos und Änderungen auf dem Server sind.',
  // components/DatabaseSettings.tsx
  'Place of the database': 'Ort der Datenbank',
  'If your photos are on a hard disk, large projects open faster with the database on an SSD. The photos stay where they are.':
    'Wenn deine Fotos auf einer Festplatte liegen, öffnen sich große Projekte schneller, wenn die Datenbank auf einer SSD ist. Die Fotos bleiben, wo sie sind.',
  'Close Arciva and start it again. It then moves the database to this folder:':
    'Schließe Arciva und starte es neu. Dann zieht die Datenbank in diesen Ordner um:',
  'Do not move it': 'Nicht verschieben',
  'The database was not moved: {problem}': 'Die Datenbank wurde nicht verschoben: {problem}',
  'New folder on a disk of this computer': 'Neuer Ordner auf einem Datenträger dieses Computers',
  'Move at the next start': 'Beim nächsten Start verschieben',
  // components/NetworkSettings.tsx
  'Only this computer': 'Nur dieser Computer',
  'Other devices cannot open Arciva.': 'Andere Geräte können Arciva nicht öffnen.',
  'My devices with Tailscale': 'Meine Geräte mit Tailscale',
  'Encrypted, also on the way. Needs the free app Tailscale on both devices.':
    'Verschlüsselt, auch unterwegs. Braucht die kostenlose App Tailscale auf beiden Geräten.',
  'This home network': 'Dieses Heimnetz',
  'Not encrypted: others in this network can read your password and your photos. Arciva closes as soon as this computer is in another network.':
    'Nicht verschlüsselt: Andere in diesem Netzwerk können dein Passwort und deine Fotos mitlesen. Sobald dieser Computer in einem anderen Netzwerk ist, ist Arciva für andere Geräte geschlossen.',
  'Phone and other devices': 'Handy und andere Geräte',
  'Who can open Arciva while it runs here': 'Wer Arciva öffnen kann, während es hier läuft',
  'Open this address in the browser of the other device, and log in:':
    'Öffne diese Adresse im Browser des anderen Geräts und melde dich an:',
  'Tailscale does not run on this computer at the moment.':
    'Tailscale läuft auf diesem Computer gerade nicht.',
  'Other devices cannot reach Arciva. Connect to your home network or allow access here if you trust everyone on this network.':
    'Andere Geräte können Arciva nicht erreichen. Verbinde dich mit deinem Heimnetz oder erlaube den Zugriff hier, wenn du allen in diesem Netzwerk vertraust.',
  'Allowing access…': 'Zugriff wird eingerichtet…',
  'Allow access on this network': 'Zugriff in diesem Netzwerk erlauben',
  // components/NewVersion.tsx
  'A new version of Arciva is ready.': 'Eine neue Version von Arciva ist bereit.',
  Later: 'Später',
  'Load it': 'Laden',
  // components/NoticeBar.tsx
  'Close message': 'Meldung schließen',
  // components/WorkMessage.tsx
  '{value} s': '{value} s',
  'Loading the model': 'Modell wird geladen',
  'Loading the model, {value}': 'Modell wird geladen, {value}',
  '{value} more after this': 'Danach noch {value}',
  // components/OfflineNotice.tsx
  'Another account is logged in. Try again.':
    'Ein anderes Konto ist angemeldet. Versuche es noch einmal.',
  'The photo is just being saved. Try again in a moment.':
    'Das Foto wird gerade gespeichert. Versuche es gleich noch einmal.',
  'No connection. Your changes are sent later.':
    'Keine Verbindung. Deine Änderungen werden später gesendet.',
  'No connection. You see what is on this phone.':
    'Keine Verbindung. Du siehst, was auf diesem Handy ist.',
  'Mobile data is off for Arciva. Your changes wait for Wi-Fi.':
    'Mobile Daten sind für Arciva aus. Deine Änderungen warten auf WLAN.',
  'Mobile data is off for Arciva. You see what is on this phone.':
    'Mobile Daten sind für Arciva aus. Du siehst, was auf diesem Handy ist.',
  'Photos and projects of your server are missing until it can be reached.':
    'Fotos und Projekte deines Servers fehlen, bis er wieder erreichbar ist.',
  'Opens only with the server': 'Öffnet sich nur mit dem Server',
  // components/PlaceSign.tsx
  'opens only with the server': 'öffnet sich nur mit dem Server',
  'opens without a connection': 'öffnet sich ohne Verbindung',
  // components/OriginalsSettings.tsx
  'This folder is not prepared yet. Run the command from the documentation on the server.':
    'Dieser Ordner ist noch nicht vorbereitet. Führe auf dem Server den Befehl aus der Dokumentation aus.',
  'Not connected. You can look at your photos, but imports wait, and exports and full size need the originals.':
    'Nicht verbunden. Du kannst deine Fotos ansehen, aber Importe warten, und für Exporte und die volle Größe fehlen die Originale.',
  'Arciva is not allowed to write to this folder.': 'Arciva darf in diesen Ordner nicht schreiben.',
  'Another computer has taken over this drive. This is the earlier server, and it accepts no changes.':
    'Ein anderer Computer hat dieses Laufwerk übernommen. Das hier ist der frühere Server, er nimmt keine Änderungen an.',
  'Storage of the originals': 'Speicherort der Originale',
  'The server keeps the originals on a drive of their own.':
    'Der Server hält die Originale auf einem eigenen Laufwerk.',
  'How full the disk of the server is, and how many more photos fit on it.':
    'Wie voll die Festplatte des Servers ist, und wie viele Fotos noch darauf passen.',
  'Download originals': 'Originale herunterladen',
  // components/OverflowMenu.tsx
  'More actions': 'Weitere Aktionen',
  // components/OwnerQuestions.tsx
  'May Arciva look for new versions?': 'Darf Arciva nach neuen Versionen suchen?',
  'Ask me later': 'Später fragen',
  No: 'Nein',
  'Yes, once a day': 'Ja, einmal am Tag',
  'It asks GitHub, which then sees the internet address of this server, and nothing else. You can change it in the settings.':
    'Arciva fragt bei GitHub nach. GitHub sieht dabei die Internetadresse dieses Servers, sonst nichts. Du kannst das in den Einstellungen ändern.',
  'Other people of this computer can open your photos':
    'Andere Personen an diesem Computer können deine Fotos öffnen',
  'How to close the folder': 'So schützt du den Ordner',
  'Windows lets every account into {names}.': 'Windows gibt jedem Konto Zugriff auf {names}.',
  // components/PairSettings.tsx
  'RAW and JPEG': 'RAW und JPEG',
  'Loading the RAW and JPEG setting…': 'Die Einstellung für RAW und JPEG wird geladen…',
  'Could not load the RAW and JPEG setting. {message}':
    'Die Einstellung für RAW und JPEG konnte nicht geladen werden. {message}',
  'Stack RAW and JPEG pairs': 'Paare aus RAW und JPEG stapeln',
  'Both files of a shot are shown as one photo, in the library and in all projects.':
    'Beide Dateien einer Aufnahme erscheinen als ein Foto, in der Mediathek und in allen Projekten.',
  // components/PendingPhoto.tsx
  '{name}, no picture yet': '{name}, noch kein Bild',
  'The picture of this photo is being prepared.': 'Dieses Foto wird gerade vorbereitet.',
  // components/PhotoWarnings.tsx
  // components/ProjectTile.tsx
  'Open {title}': '{title} öffnen',
  'Actions for {title}': 'Aktionen für {title}',
  'Edit {title}': '{title} bearbeiten',
  'Project settings': 'Projekteinstellungen',
  // components/PageBoundary.tsx
  'This page could not be shown': 'Diese Seite konnte nicht angezeigt werden',
  Reload: 'Neu laden',
  'Something in Arciva went wrong. What you had saved is still there.':
    'In Arciva ist ein Fehler aufgetreten. Was gespeichert war, ist noch da.',
  // components/InstallSettings.tsx
  'Arciva gets its own icon and its own window, without the bars of the browser.':
    'Arciva bekommt ein eigenes Symbol und ein eigenes Fenster, ohne die Leisten des Browsers.',
  // components/modals/RestoreDialog.tsx
  'Restore a backup': 'Sicherung wiederherstellen',
  // components/PwaInstallPrompt.tsx
  'To install Arciva on iOS, open the Share menu in Safari and pick “Add to Home Screen”.':
    'Um Arciva auf iOS zu installieren, tippe in Safari auf „Teilen“ und dann auf „Zum Home-Bildschirm“.',
  'Install Arciva': 'Arciva installieren',
  'Add Arciva to your home screen for fullscreen access and offline caching.':
    'Leg Arciva auf deinen Startbildschirm. Dann läuft es im Vollbild und hält Daten auch ohne Verbindung bereit.',
  'Not now': 'Nicht jetzt',
  Install: 'Installieren',
  'Install on iOS': 'Auf iOS installieren',
  'Got it': 'Verstanden',
  // components/RawPlaceholder.tsx
  'Placeholder image': 'Platzhalterbild',
  // components/NoConnection.tsx
  'Nothing is lost. This loads by itself as soon as the connection is back.':
    'Es ist nichts verloren. Sobald die Verbindung wieder da ist, wird das hier von selbst geladen.',
  // components/SaveStatus.tsx
  '{waiting} not saved yet': '{waiting} noch nicht gespeichert',
  'No connection': 'Keine Verbindung',
  'The server does not answer': 'Der Server antwortet nicht',
  'The server has not answered yet. Try again.':
    'Der Server hat noch nicht geantwortet. Versuche es noch einmal.',
  'The server needs an update to save this': 'Der Server braucht ein Update, um das zu speichern',
  'The server needs an update for this. Update Arciva there first.':
    'Der Server braucht dafür ein Update. Aktualisiere zuerst dort Arciva.',
  'The server needs an update for this. Arciva does not send it, as a part would be lost.':
    'Der Server braucht dafür ein Update. Arciva sendet es nicht, weil ein Teil verloren ginge.',
  '{why}. {what}. Arciva keeps the changes on this device and tries again by itself.':
    '{why}. {what}. Arciva behält die Änderungen auf diesem Gerät und versucht es von selbst noch einmal.',
  '{waiting} unsaved': '{waiting} ungespeichert',
  'Saving…': 'Wird gespeichert…',
  Saved: 'Gespeichert',
  // components/SelectMark.tsx
  'Select {name}': '{name} auswählen',
  // components/ShortcutsDialog.tsx
  'A right-click on a photo, a project or the page shows what can be done with it. With Shift, the browser shows its own menu.':
    'Ein Rechtsklick auf ein Foto, ein Projekt oder die Seite zeigt, was du damit machen kannst. Mit Umschalt erscheint das Menü des Browsers.',
  // components/Splash.tsx
  'Loading…': 'Wird geladen…',
  'Loading the film data…': 'Filmdaten werden geladen…',
  'Loading the place…': 'Ort wird geladen…',
  'Loading the texts…': 'Texte werden geladen…',
  // components/StorageSettings.tsx
  Storage: 'Speicher',
  'Used storage': 'Belegter Speicher',
  '{value} of {value2} used': '{value} von {value2} belegt',
  '{value} free': '{value} frei',
  'Room for about {n} more photo. Your latest ones take {value} each, with previews.':
    'Platz für etwa {n} weiteres Foto. Deine neuesten brauchen je {value}, samt Vorschau.',
  'Room for about {n} more photos. Your latest ones take {value} each, with previews.':
    'Platz für etwa {n} weitere Fotos. Deine neuesten brauchen je {value}, samt Vorschau.',
  'The disk is almost full. Photos that you delete in the trash make space.':
    'Die Festplatte ist fast voll. Platz entsteht, wenn du Fotos im Papierkorb endgültig löschst.',
  'Checking the storage…': 'Speicher wird geprüft…',
  // components/UpdateNotice.tsx and UpdateAction.tsx
  'Arciva {version} is available. Install it?':
    'Arciva {version} ist verfügbar. Möchtest du die neue Version installieren?',
  'Arciva {version} is available for the server.': 'Für den Server ist Arciva {version} verfügbar.',
  'What is new': 'Was ist neu?',
  'Android update': 'Android-App aktualisieren',
  'Arciva {version} is available for Android.': 'Arciva {version} ist für Android verfügbar.',
  'Download for Android': 'Für Android herunterladen',
  'Open the downloaded file and confirm the update in Android.':
    'Öffne die heruntergeladene Datei und bestätige das Update in Android.',
  'How to update': 'So geht das Update',
  'Update Arciva to {version}': 'Arciva auf {version} aktualisieren',
  'Back up your library first. Update any computers that help to the same version.':
    'Sichere zuerst deine Mediathek. Aktualisiere auch alle helfenden Computer auf dieselbe Version.',
  'On the computer running Arciva, open the first Arciva window. Choose Settings, Updates, then Install.':
    'Öffne auf dem Computer, auf dem Arciva läuft, das erste Arciva-Fenster. Wähle dort unter „Einstellungen“ bei „Updates“ den Knopf „Installieren“.',
  'On the computer running Arciva, stop the server. Run the new Windows setup or replace the Linux program folder. Start the server again.':
    'Beende den Server auf dem Computer, auf dem Arciva läuft. Starte unter Windows das neue Setup oder ersetze unter Linux den Programmordner. Starte danach den Server wieder.',
  'On the server, update the files and the Docker image for both the app and the worker. Restart them together. Then reload this page.':
    'Aktualisiere auf dem Server die Dateien und das Docker-Image für App und Worker. Starte beide zusammen neu. Lade danach diese Seite neu.',
  'Open the update guide': 'Anleitung zum Update öffnen',
  'Closing Arciva…': 'Arciva wird geschlossen…',
  'Close and install': 'Schließen und installieren',
  'Download update': 'Update herunterladen',
  'Arciva will check the download. When you are ready, close Arciva here and follow Windows setup.':
    'Arciva prüft den Download. Wenn du bereit bist, schließe Arciva hier und folge den Schritten im Windows-Setup.',
  'Arciva will check the download. When you are ready, it will replace the program and restart.':
    'Arciva prüft den Download. Wenn du bereit bist, ersetzt Arciva die Programmdateien und startet neu.',
  'Downloading update': 'Update wird heruntergeladen',
  'Checking the update…': 'Update wird geprüft…',
  '{received} of {total}': '{received} von {total}',
  'The update is ready. Make sure nobody else is using Arciva before closing it.':
    'Das Update ist bereit. Stelle vor dem Schließen sicher, dass niemand sonst Arciva benutzt.',
  'Download size: {size}': 'Größe des Downloads: {size}',
  'Wait until the import ends.': 'Warte, bis der Import abgeschlossen ist.',
  'Arciva could not check for updates. It will try again later.':
    'Arciva konnte nicht nach Updates suchen und versucht es später erneut.',
  'For the published Docker image with the arciva alias, run this in the repository folder. If you pinned a version or build your own image, follow the guide.':
    'Für das veröffentlichte Docker-Image mit dem Alias „arciva“ führe diesen Befehl im Projektordner aus. Wenn du eine Version festgelegt hast oder dein Image selbst baust, folge der Anleitung.',
  'Check now': 'Jetzt prüfen',
  'Checking for updates…': 'Suche nach Updates…',
  'Arciva is up to date.': 'Arciva ist auf dem neuesten Stand.',
  'The new package is not ready yet.': 'Das neue Paket ist noch nicht verfügbar.',
  // components/UpdateSettings.tsx
  Updates: 'Updates',
  'Look for new versions': 'Nach neuen Versionen suchen',
  'Asks GitHub once a day. GitHub then sees the internet address of this server, and nothing else.':
    'Fragt einmal am Tag bei GitHub nach. GitHub sieht dabei die Internetadresse dieses Servers, sonst nichts.',
  'Version {version} is available. <0>What is new</0>':
    'Version {version} ist verfügbar. <0>Was ist neu?</0>',
  // components/navPages.ts
  'All projects': 'Alle Projekte',
  'Back to the projects': 'Zurück zu den Projekten',
  'All photos': 'Alle Fotos',
  Map: 'Karte',
  'People and things': 'Personen und Dinge',
  'Similar photos': 'Ähnliche Fotos',
  'Shared galleries': 'Geteilte Galerien',
  'Color profiles': 'Farbprofile',
  Trash: 'Papierkorb',
  // components/modals/CreateModal.tsx
  'Project name is required.': 'Gib dem Projekt einen Namen.',
  'New project': 'Neues Projekt',
  'Creating…': 'Wird erstellt…',
  'Create project': 'Projekt erstellen',
  'The project could not be created. {error}': 'Das Projekt konnte nicht erstellt werden. {error}',
  // components/modals/DeleteModal.tsx
  'Delete project': 'Projekt löschen',
  'This action cannot be undone.': 'Das lässt sich nicht rückgängig machen.',
  'The ratings, edits and versions that the photos have in <0>{title}</0> are lost. The original photos stay, unless you choose otherwise below.':
    'Die Bewertungen, Bearbeitungen und Versionen, die die Fotos in <0>{title}</0> haben, gehen verloren. Die Originale bleiben, wenn du unten nichts anderes auswählst.',
  'The ratings, edits and versions that the photos have in <0>{title}</0> are lost. The photos stay in Arciva and in the gallery. New photos of its albums belong to no project then.':
    'Die Bewertungen, Bearbeitungen und Versionen, die die Fotos in <0>{title}</0> haben, gehen verloren. Die Fotos bleiben in Arciva und in der Galerie. Neue Fotos aus seinen Alben gehören dann zu keinem Projekt.',
  'Type <0>“{normalizedTitle}”</0> to confirm':
    'Gib zur Bestätigung <0>„{normalizedTitle}“</0> ein',
  'Photos of this project': 'Fotos dieses Projekts',
  'Keep photos in the library': 'Fotos in der Mediathek behalten',
  'You can still reuse them in other projects later.':
    'Du kannst sie später in anderen Projekten verwenden.',
  'Move photos to the trash': 'Fotos in den Papierkorb legen',
  'Photos that another project uses stay. The trash is emptied after a while.':
    'Fotos, die ein anderes Projekt verwendet, bleiben. Der Papierkorb wird nach einiger Zeit geleert.',
  // components/modals/FilmDataDialog.tsx
  'Frame ¦ number': 'Bildnummer',
  Camera: 'Kamera',
  Lens: 'Objektiv',
  '50mm f/1.8': '50mm f/1.8',
  Aperture: 'Blende',
  'Exposure time': 'Belichtungszeit',
  Film: 'Film',
  'Exposed at ISO': 'Belichtet mit ISO',
  Format: 'Format',
  '35 mm': '35 mm',
  Roll: 'Rolle',
  Development: 'Entwicklung',
  'C-41, +1 stop': 'C-41, +1 Blende',
  Lab: 'Labor',
  'Own darkroom': 'Eigene Dunkelkammer',
  Scanner: 'Scanner',
  '4 × 5 in': '4 × 5 Zoll',
  'Half frame': 'Halbformat',
  'Black and white': 'Schwarzweiß',
  'Film data': 'Filmdaten',
  'Film data…': 'Filmdaten…',
  'The film data of the photo could not be loaded.':
    'Die Filmdaten des Fotos konnten nicht geladen werden.',
  'Please enter numbers for ISO, aperture and frame.':
    'Gib für ISO, Blende und Bild bitte Zahlen ein.',
  'The film data could not be changed.': 'Die Filmdaten konnten nicht geändert werden.',
  Unchanged: 'Unverändert',
  Save: 'Speichern',
  'Number the frames, beginning with': 'Bilder nummerieren ab',
  'Lab and scan': 'Labor und Scan',
  'The original files are not changed. The search finds this data, and exports contain it.':
    'Die Originale bleiben unverändert. Die Suche findet diese Daten, und Exporte enthalten sie.',
  'Empty fields stay as they are. The original files are not changed. The search finds this data, and exports contain it.':
    'Was du leer lässt, bleibt wie bisher. Die Originale bleiben unverändert. Die Suche findet diese Daten, und Exporte enthalten sie.',
  // components/modals/GeneralSettingsDialog.tsx
  'Finish setting up the second factor under Account.':
    'Schließe die Einrichtung des zweiten Faktors unter „Konto“ ab.',
  General: 'Allgemein',
  Account: 'Konto',
  Server: 'Server',
  'Parts of the settings': 'Bereiche der Einstellungen',
  'Switch from another app': 'Von einer anderen App umsteigen',
  'Bring your photos from Lightroom, Capture One, Apple Photos, Google Photos and others, with ratings, keywords, albums and edits.':
    'Übernimm deine Fotos aus Lightroom, Capture One, Apple Fotos, Google Fotos und anderen, mit Bewertungen, Stichwörtern, Alben und Bearbeitungen.',
  'Choose the app': 'App auswählen',
  'Download all originals': 'Alle Originale herunterladen',
  'Loading the download size…': 'Größe des Downloads wird geladen…',
  'Could not load the download size. {message}':
    'Die Größe des Downloads konnte nicht geladen werden. {message}',
  'One ZIP archive with every photo of the library as it was imported, in a folder for each day. Your adjustments are not in it.':
    'Ein ZIP-Archiv mit allen Fotos der Mediathek, so wie sie importiert wurden, mit einem Ordner für jeden Tag. Deine Bearbeitungen sind nicht dabei.',
  '{n} photo, {value}': '{n} Foto, {value}',
  '{n} photos, {value}': '{n} Fotos, {value}',
  'There are no photos yet.': 'Es gibt noch keine Fotos.',
  // components/modals/ModalShell.tsx
  // components/modals/PhotoDateDialog.tsx
  Set: 'Festlegen',
  Move: 'Verschieben',
  'From file': 'Aus Datei',
  Days: 'Tage',
  Hours: 'Stunden',
  Minutes: 'Minuten',
  'The date could not be changed.': 'Das Datum konnte nicht geändert werden.',
  'Capture date': 'Aufnahmedatum',
  'What to do with the date': 'Was mit dem Datum geschehen soll',
  Date: 'Datum',
  Time: 'Uhrzeit',
  'All photos get the same date.': 'Alle Fotos bekommen dasselbe Datum.',
  Direction: 'Richtung',
  Earlier: 'Früher',
  '{value} becomes {value2}.': '{value} wird zu {value2}.',
  'For a camera whose clock was wrong. The photos keep their distances.':
    'Für eine Kamera, deren Uhr falsch ging. Die zeitlichen Abstände zwischen den Fotos bleiben gleich.',
  'Takes the date that the camera or the scanner stored in the file. If there is none, the capture date is unknown again.':
    'Nimmt das Datum, das Kamera oder Scanner in der Datei gespeichert haben. Wenn es keines gibt, ist das Aufnahmedatum wieder unbekannt.',
  'The original files are not changed. Exports get the new date.':
    'Die Originale bleiben unverändert. Exporte bekommen das neue Datum.',
  'another date': 'einem anderen Datum',
  // components/modals/PhotoPlaceDialog.tsx
  'None ¦ place': 'Kein Ort',
  Track: 'Track',
  None: 'Keine',
  Place: 'Ort',
  'The file could not be read.': 'Die Datei konnte nicht gelesen werden.',
  'The place could not be changed.': 'Der Ort konnte nicht geändert werden.',
  'Where the place comes from': 'Woher der Ort kommt',
  'Town or coordinates': 'Stadt oder Koordinaten',
  'Lisbon, or 38.71, -9.14': 'Hamburg oder 53.55, 9.99',
  Towns: 'Städte',
  'No town with this name. Tap the map instead.':
    'Keine Stadt mit diesem Namen. Tippe stattdessen auf die Karte.',
  'Tap the map to choose the place. All photos get the same one.':
    'Tippe auf die Karte, um den Ort auszuwählen. Alle Fotos bekommen denselben.',
  'Tap the map to choose the place.': 'Tippe auf die Karte, um den Ort auszuwählen.',
  'Many watches, phones and cameras record where you go. Choose the GPX file, and each photo gets the place at its capture time.':
    'Viele Uhren, Handys und Kameras zeichnen deinen Weg auf. Wähle die GPX-Datei aus, und jedes Foto bekommt den Ort zu seiner Aufnahmezeit.',
  'GPX files': 'GPX-Dateien',
  'Choose GPX files': 'GPX-Dateien auswählen',
  '{files}: {value} to {value2}': '{files}: {value} bis {value2}',
  'Time zone of the camera clock': 'Zeitzone der Kamerauhr',
  'First photo: {value}': 'Erstes Foto: {value}',
  'Also photos that have a place already': 'Auch Fotos, die schon einen Ort haben',
  'Takes the place that the phone or the camera stored in the file, if there is one.':
    'Nimmt den Ort, den Handy oder Kamera in der Datei gespeichert haben, falls es einen gibt.',
  'The photos are not on the map any more.': 'Die Fotos sind dann nicht mehr auf der Karte.',
  'The original files are not changed. Exports have the place only if you include it.':
    'Die Originale bleiben unverändert. Exporte enthalten den Ort nur, wenn du das auswählst.',
  // components/modals/PhotoTextsDialog.tsx
  'Title and keywords': 'Titel und Stichwörter',
  'Title and keywords…': 'Titel und Stichwörter…',
  'The texts of the photo could not be loaded.':
    'Die Texte des Fotos konnten nicht geladen werden.',
  'The texts could not be changed.': 'Die Texte konnten nicht geändert werden.',
  Title: 'Titel',
  Caption: 'Bildunterschrift',
  Keywords: 'Stichwörter',
  'Add keywords': 'Stichwörter hinzufügen',
  'Remove keywords': 'Stichwörter entfernen',
  Copyright: 'Copyright',
  'Separate keywords with commas. The original files are not changed. Exports get the new texts.':
    'Trenne Stichwörter mit Kommas. Die Originale bleiben unverändert. Exporte bekommen die neuen Texte.',
  'Separate keywords with commas. Empty fields stay as they are. The original files are not changed. Exports get the new texts.':
    'Trenne Stichwörter mit Kommas. Was du leer lässt, bleibt wie bisher. Die Originale bleiben unverändert. Exporte bekommen die neuen Texte.',
  // components/modals/ProjectFields.tsx
  'Project name': 'Projektname',
  'For example, Summer 2026': 'Zum Beispiel Sommer 2026',
  'Description, client and tags': 'Beschreibung, Kunde und Tags',
  Description: 'Beschreibung',
  Client: 'Kunde',
  Tags: 'Tags',
  'New tag': 'Neuer Tag',
  Add: 'Hinzufügen',
  // components/modals/ProjectSettingsDialog.tsx
  'Archive ¦ put away': 'Archivieren',
  'Discard changes': 'Änderungen verwerfen',
  Unarchive: 'Aus dem Archiv holen',
  'Delete…': 'Löschen…',
  'The project could not be saved. {submitError}':
    'Das Projekt konnte nicht gespeichert werden. {submitError}',
  Cover: 'Titelbild',
  'Preview image {value}': 'Vorschaubild {value}',
  Backup: 'Sicherung',
  'Download a backup': 'Sicherung herunterladen',
  'One file with the photos, ratings, edits and versions of this project. To bring it back, choose “Restore a backup…” on the page of projects, here or in another Arciva.':
    'Eine Datei mit den Fotos, Bewertungen, Bearbeitungen und Versionen dieses Projekts. Zum Zurückholen wählst du auf der Seite der Projekte „Sicherung wiederherstellen…“, hier oder in einem anderen Arciva.',
  // components/modals/RestoreBackup.tsx
  'Stop ¦ give up': 'Abbrechen',
  'Try it again.': 'Versuche es noch einmal.',
  'From a backup': 'Aus einer Sicherung',
  'Restore a backup…': 'Sicherung wiederherstellen…',
  'Makes a new project of a backup file. Your other projects stay as they are.':
    'Macht aus einer Sicherungsdatei ein neues Projekt. Deine anderen Projekte bleiben, wie sie sind.',
  'Restoring the backup': 'Sicherung wird wiederhergestellt',
  'Sending the backup: {value}': 'Sicherung wird gesendet: {value}',
  'Unpacking…': 'Wird entpackt…',
  Stop: 'Stoppen',
  'Backup file': 'Sicherungsdatei',
  'The backup could not be restored. {error}':
    'Die Sicherung konnte nicht wiederhergestellt werden. {error}',
  // features/auth/AccountForm.tsx
  'Your own password': 'Dein eigenes Passwort',
  'That did not work.': 'Das hat nicht geklappt.',
  // features/auth/AccountSettings.tsx
  'Change password': 'Passwort ändern',
  'Change password…': 'Passwort ändern…',
  'You are logged in as {email}.': 'Du bist als {email} angemeldet.',
  'The password is changed. All other devices are logged out.':
    'Das Passwort ist geändert. Alle anderen Geräte sind abgemeldet.',
  'Current password': 'Aktuelles Passwort',
  'New password (at least {MIN_PASSWORD_LENGTH} characters)':
    'Neues Passwort (mindestens {MIN_PASSWORD_LENGTH} Zeichen)',
  'Recent activity': 'Letzte Aktivitäten',
  // features/auth/AuthContext.tsx
  'You are not logged in yet, because the last logout on this phone is not finished. Try again in a moment. {message}':
    'Du bist noch nicht angemeldet, weil das letzte Abmelden auf diesem Handy noch nicht abgeschlossen ist. Versuch es gleich noch einmal. {message}',

  // features/auth/StartWaits.tsx
  'The server has a problem': 'Der Server hat ein Problem',
  'Nothing is lost. Arciva goes on by itself as soon as the server answers again.':
    'Es ist nichts verloren. Arciva macht von selbst weiter, sobald der Server wieder antwortet.',
  // features/auth/AuthGate.tsx
  'Checking for an existing account…': 'Arciva prüft, ob es schon ein Konto gibt…',
  'Arciva will check for an account when the connection is back.':
    'Sobald die Verbindung wieder da ist, prüft Arciva, ob es schon ein Konto gibt.',
  'Arciva could not check for an existing account. Check your connection to the server.':
    'Arciva konnte nicht prüfen, ob es schon ein Konto gibt. Prüfe die Verbindung zum Server.',
  'A different server answered at this address. Check the address before choosing the server again.':
    'Unter dieser Adresse hat ein anderer Server geantwortet. Prüfe die Adresse, bevor du den Server erneut auswählst.',
  'Authentication failed': 'Anmeldung fehlgeschlagen',
  'Log in': 'Anmelden',
  'Create the first account': 'Erstes Konto erstellen',
  'Create account': 'Konto erstellen',
  'Access your Arciva library.': 'Hier geht es zu deiner Mediathek.',
  'Next, you can bring your photos from Lightroom, Capture One or another app. More accounts can be added in the settings later.':
    'Danach kannst du deine Fotos aus Lightroom, Capture One oder einer anderen App übernehmen. Weitere Konten kannst du später in den Einstellungen hinzufügen.',
  Email: 'E-Mail',
  'Enter a valid email address.': 'Gib eine gültige E-Mail-Adresse ein.',
  'Password (at least {MIN_PASSWORD_LENGTH} characters)':
    'Passwort (mindestens {MIN_PASSWORD_LENGTH} Zeichen)',
  'Hide password': 'Passwort ausblenden',
  'Show password': 'Passwort anzeigen',
  Hide: 'Ausblenden',
  Show: 'Anzeigen',
  'Code of your authenticator app': 'Code aus deiner Authenticator-App',
  'Setup code': 'Einrichtungscode',
  'Without your phone, use one of your recovery codes.':
    'Ohne dein Handy nimmst du einen deiner Wiederherstellungscodes.',
  'It is in the log of the server, so that nobody else can set it up.':
    'Er steht im Protokoll des Servers, damit niemand sonst ihn einrichten kann.',
  'This connection is not encrypted. Others in this network can read your password and see your photos.':
    'Diese Verbindung ist nicht verschlüsselt. Andere in diesem Netzwerk können dein Passwort mitlesen und deine Fotos sehen.',
  'Logging in…': 'Wird angemeldet…',
  'Creating account…': 'Konto wird erstellt…',
  'Forgot your password?': 'Passwort vergessen?',
  'Arciva sends no emails. Ask the owner of this server: under Settings, Accounts of this server, the owner can set a new password for you. If you are the owner, <0>set it on the server</0>.':
    'Arciva verschickt keine E-Mails. Frag, wer diesen Server betreibt: Unter Einstellungen, Konten dieses Servers, lässt sich ein neues Passwort für dich festlegen. Wenn du ihn selbst betreibst, <0>lege es auf dem Server fest</0>.',
  '{host} · Change server': '{host} · Server wechseln',
  // features/auth/LogoutDialog.tsx
  'Logging out…': 'Wird abgemeldet…',
  'Arciva is copying your projects to this phone. With many projects, this can take a minute.':
    'Arciva kopiert deine Projekte auf dieses Handy. Bei vielen Projekten kann das eine Minute dauern.',
  'Remove and log out': 'Entfernen und abmelden',
  'You are logged out': 'Du bist abgemeldet',
  'The library of this phone could not be changed as you wanted. What is left of it is locked. {message}':
    'Die Bibliothek dieses Handys ließ sich nicht so ändern, wie du wolltest. Was davon noch da ist, ist gesperrt. {message}',
  'The app could not leave the server, so nobody sees the library of this phone for now. Nothing of it is lost: it comes back when you log in to this account again. {message}':
    'Die App konnte den Server nicht verlassen, deshalb sieht gerade niemand die Bibliothek dieses Handys. Nichts davon ist verloren: Sie ist wieder da, wenn du dich mit diesem Konto anmeldest. {message}',
  '{n} change has not reached the server and is gone for good.':
    '{n} Änderung ist nicht auf dem Server angekommen und ist dann endgültig weg.',
  '{n} changes have not reached the server and are gone for good.':
    '{n} Änderungen sind nicht auf dem Server angekommen und sind dann endgültig weg.',
  'All changes have reached the server.': 'Alle Änderungen sind auf dem Server angekommen.',
  'Projects, stars and edits are removed from this phone. The photos stay in the gallery, and nothing on the server changes.':
    'Projekte, Sterne und Bearbeitungen werden von diesem Handy entfernt. Die Fotos bleiben in der Galerie, und auf dem Server ändert sich nichts.',
  '{n} change is only on this phone. The server does not have it yet.':
    '{n} Änderung ist nur auf diesem Handy. Der Server hat sie noch nicht.',
  '{n} changes are only on this phone. The server does not have them yet.':
    '{n} Änderungen sind nur auf diesem Handy. Der Server hat sie noch nicht.',
  'Projects, stars and edits on this phone': 'Projekte, Sterne und Bearbeitungen auf diesem Handy',
  'Keep locked': 'Gesperrt behalten',
  'Nobody sees them until you log in again. That needs this server and this account.':
    'Niemand sieht sie, bis du dich wieder anmeldest. Dafür braucht es diesen Server und dieses Konto.',
  'Open on this phone': 'Offen auf diesem Handy',
  'Arciva goes on without a server, and whoever has this phone sees them. Only projects with photos in the gallery of this phone appear, the others stay on the server. With your next login, all of them belong to this account again.':
    'Arciva läuft ohne Server weiter, und wer dieses Handy hat, sieht sie. Es erscheinen nur Projekte mit Fotos aus der Galerie dieses Handys, die übrigen bleiben auf dem Server. Mit deiner nächsten Anmeldung gehören wieder alle zu diesem Konto.',
  'Not possible, because this phone already has projects without an account.':
    'Geht nicht, weil dieses Handy schon Projekte ohne Konto hat.',
  'The photos stay in the gallery of the phone.': 'Die Fotos bleiben in der Galerie des Handys.',
  '{host} · Back to this phone without a server': '{host} · Zurück zu diesem Handy ohne Server',
  // features/auth/AuthPage.tsx
  'Organize once, find forever.': 'Einmal ordnen, immer finden.',
  // features/auth/Devices.tsx
  '{browser} on {system}': '{browser} auf {system}',
  Devices: 'Geräte',
  'Your account is logged in on these devices. If you do not know one, log it out and change your password.':
    'Auf diesen Geräten ist dein Konto angemeldet. Wenn du eines nicht kennst, melde es ab und ändere dein Passwort.',
  New: 'Neu',
  'This device': 'Dieses Gerät',
  'Last used {value}': 'Zuletzt verwendet: {value}',
  'Log out {name}': '{name} abmelden',
  'Log out all other devices': 'Alle anderen Geräte abmelden',
  // features/auth/NewDeviceNotice.tsx
  'Your password was changed': 'Dein Passwort wurde geändert',
  'The owner has set a new password for you':
    'Der Inhaber hat ein neues Passwort für dich festgelegt',
  'Somebody logged in with a recovery code':
    'Jemand hat sich mit einem Wiederherstellungscode angemeldet',
  'The second factor was turned off': 'Der zweite Faktor wurde ausgeschaltet',
  'New device logged in': 'Neues Gerät angemeldet',
  '{count} new devices logged in': '{count} neue Geräte angemeldet',
  'Look at the devices': 'Geräte ansehen',
  'That was me': 'Das war ich',
  'Was that you? If not, log it out and change your password.':
    'Warst du das? Wenn nicht, melde das Gerät ab und ändere dein Passwort.',
  // features/auth/SecondFactor.tsx
  'Second factor': 'Zweiter Faktor',
  'Keep these codes in a safe place, but not on your phone. Each one lets you log in once if you lose the phone. They are not shown again.':
    'Bewahre diese Codes an einem sicheren Ort auf, aber nicht auf deinem Handy. Mit jedem kannst du dich einmal anmelden, wenn du das Handy verlierst. Sie werden nicht noch einmal angezeigt.',
  'Recovery codes': 'Wiederherstellungscodes',
  'I have kept them': 'Ich habe sie aufbewahrt',
  'Scan this picture with an authenticator app such as Aegis, 2FAS or the app of your password manager.':
    'Scanne dieses Bild mit einer Authenticator-App wie Aegis, 2FAS oder der App deines Passwortmanagers.',
  'QR code for the authenticator app': 'QR-Code für die Authenticator-App',
  'Or enter this key: <0>{secret}</0>': 'Oder gib diesen Schlüssel ein: <0>{secret}</0>',
  'Code that the app shows': 'Code, den die App anzeigt',
  'Code of the app, or a recovery code': 'Code aus der App oder ein Wiederherstellungscode',
  'A code from an app on your phone, so that a stolen password is not enough.':
    'Ein Code aus einer App auf deinem Handy, damit ein gestohlenes Passwort nicht reicht.',
  'Turn off second factor…': 'Zweiten Faktor ausschalten…',
  'Turn on second factor…': 'Zweiten Faktor einschalten…',
  'Turn off second factor': 'Zweiten Faktor ausschalten',
  'Turn on second factor': 'Zweiten Faktor einschalten',
  // features/auth/SecondFactorGate.tsx
  'This server requires a second factor. Set it up to continue. You need an authenticator app, for example on your phone.':
    'Dieser Server verlangt einen zweiten Faktor. Richte ihn ein, um weiterzumachen. Du brauchst eine Authenticator-App, zum Beispiel auf deinem Handy.',
  // features/auth/SecurityEvents.tsx
  'Server set up': 'Server eingerichtet',
  'Logged in': 'Angemeldet',
  'Wrong password': 'Falsches Passwort',
  'Wrong code of the second factor': 'Falscher Code des zweiten Faktors',
  'Logged in with a recovery code': 'Mit einem Wiederherstellungscode angemeldet',
  'Password changed': 'Passwort geändert',
  'Password set by the owner': 'Passwort vom Inhaber festgelegt',
  'Devices logged out': 'Geräte abgemeldet',
  'Second factor turned on': 'Zweiter Faktor eingeschaltet',
  'Second factor turned off': 'Zweiter Faktor ausgeschaltet',
  'Account added': 'Konto hinzugefügt',
  'Account locked': 'Konto gesperrt',
  'Account unlocked': 'Konto entsperrt',
  'Account deleted': 'Konto gelöscht',
  'Computer connected as a helper': 'Computer als Helfer verbunden',
  'Helper removed': 'Helfer entfernt',
  'Storage at home connected': 'Speicher zu Hause verbunden',
  'Storage at home disconnected there': 'Speicher zu Hause wurde dort getrennt',
  'Storage at home removed': 'Speicher zu Hause entfernt',
  'Originals are kept only at home': 'Originale liegen nur noch zu Hause',
  'Originals are kept on the server again': 'Originale liegen wieder auf dem Server',
  'Nothing in the last 180 days.': 'Nichts in den letzten 180 Tagen.',
  'Unknown account': 'Unbekanntes Konto',
  // features/auth/ServerAccounts.tsx
  '{label} (at least {MIN_PASSWORD_LENGTH} characters)':
    '{label} (mindestens {MIN_PASSWORD_LENGTH} Zeichen)',
  'Set password': 'Passwort festlegen',
  '{email} has a new password and is logged out everywhere.':
    '{email} hat ein neues Passwort und ist überall abgemeldet.',
  'New password': 'Neues Passwort',
  'Turn off the second factor, because the phone is lost':
    'Zweiten Faktor ausschalten, weil das Handy verloren ist',
  'Unlock account': 'Konto entsperren',
  'Lock account': 'Konto sperren',
  '{email} is logged out and cannot log in.':
    '{email} ist abgemeldet und kann sich nicht mehr anmelden.',
  '{email} can log in again.': '{email} kann sich wieder anmelden.',
  'The account works again, with all of its photos.':
    'Das Konto funktioniert wieder, mit allen seinen Fotos.',
  'The account is logged out everywhere. Its photos and shared galleries stay.':
    'Das Konto wird überall abgemeldet. Seine Fotos und geteilten Galerien bleiben.',
  'Delete account': 'Konto löschen',
  '{email} and all of its photos are being deleted.':
    '{email} und alle Fotos dieses Kontos werden gelöscht.',
  'This deletes the account with all of its photos, {value}. It cannot be undone.':
    'Das löscht das Konto mit allen seinen Fotos, {value}. Das lässt sich nicht rückgängig machen.',
  'Accounts of this server': 'Konten dieses Servers',
  'Loading the accounts…': 'Konten werden geladen…',
  'Could not load the accounts. {message}': 'Die Konten konnten nicht geladen werden. {message}',
  'Only you can see this, because you set up the server. Every account has a library of its own, which nobody else sees.':
    'Nur du siehst das, weil du den Server eingerichtet hast. Jedes Konto hat seine eigene Mediathek, die niemand sonst sieht.',
  Locked: 'Gesperrt',
  'second factor on': 'zweiter Faktor an',
  'no second factor': 'kein zweiter Faktor',
  'last used {value}': 'zuletzt verwendet: {value}',
  'not logged in': 'nicht angemeldet',
  'Set password…': 'Passwort festlegen…',
  'Unlock account…': 'Konto entsperren…',
  'Lock account…': 'Konto sperren…',
  'Delete account…': 'Konto löschen…',
  'Add account…': 'Konto hinzufügen…',
  'Add account': 'Konto hinzufügen',
  '{email} can log in now and has a library of its own.':
    '{email} kann sich jetzt anmelden und hat eine eigene Mediathek.',
  'Activity of all accounts': 'Aktivitäten aller Konten',
  // shared/api/assets.ts
  // shared/api/backups.ts
  'The connection to the server broke.': 'Die Verbindung zum Server ist abgebrochen.',
  Cancelled: 'Abgebrochen',
  // shared/api/base.ts
  // shared/api/exports.ts
  'The exported file is gone.': 'Die exportierte Datei ist nicht mehr da.',
  'Export failed.': 'Der Export ist fehlgeschlagen.',
  'Export aborted': 'Export abgebrochen',
  // shared/api/moves.ts
  'The catalog could not be sent. Is the server reachable?':
    'Der Katalog konnte nicht gesendet werden. Ist der Server erreichbar?',
  // shared/api/request.ts
  'The server has a problem. Try again in a moment. ({status})':
    'Der Server hat ein Problem. Versuche es gleich noch einmal. ({status})',
  'The server did not accept it. ({status})': 'Der Server hat das nicht angenommen. ({status})',
  // shared/api/send.ts
  'No connection to Arciva. Check your network, and try again.':
    'Keine Verbindung zu Arciva. Prüfe dein Netzwerk und versuche es noch einmal.',
  // shared/api/sounds.ts
  'The music could not be sent. Is the server reachable?':
    'Die Musik konnte nicht gesendet werden. Ist der Server erreichbar?',
  // shared/api/uploads.ts
  'Network error while uploading file': 'Netzwerkfehler beim Hochladen der Datei',
  // shared/colorName.ts
  Red: 'Rot',
  Green: 'Grün',
  Blue: 'Blau',
  Yellow: 'Gelb',
  Purple: 'Lila',
  Any: 'Alle',
  // shared/components/VideoPlayer.tsx
  'This browser cannot play the format of this video.':
    'Dieser Browser kann das Format dieses Videos nicht abspielen.',
  'Download the video': 'Video herunterladen',
  // shared/countPhotos.ts
  '{n} video': '{n} Video',
  '{n} videos': '{n} Videos',
  '{n} page': '{n} Seite',
  '{n} pages': '{n} Seiten',
  // shared/downloads.ts
  'Could not read the file. Export it again.':
    'Die Datei konnte nicht gelesen werden. Exportiere sie erneut.',
  'Saved “{name}” on this device.': '„{name}“ auf diesem Gerät gespeichert.',
  'Could not save “{name}”. Allow Arciva to save files in the device settings.':
    '„{name}“ konnte nicht gespeichert werden. Erlaube Arciva in den Geräteeinstellungen, Dateien zu speichern.',
  'Could not save “{name}”. Check the free space on this device.':
    '„{name}“ konnte nicht gespeichert werden. Prüfe den freien Speicherplatz auf diesem Gerät.',
  'Could not start the download. Check your connection or try Wi-Fi.':
    'Der Download konnte nicht starten. Prüfe deine Verbindung oder versuche es im WLAN.',
  'The file could not be saved.': 'Die Datei konnte nicht gespeichert werden.',
  // shared/gpsTrack.ts
  'This is not a GPX file.': 'Das ist keine GPX-Datei.',
  'The file has no track with times.': 'Die Datei enthält keinen Track mit Uhrzeiten.',
  // shared/hooks/useFilmData.ts
  'Change film data': 'Filmdaten ändern',
  'Change film data…': 'Filmdaten ändern…',
  'The photos had this film data already.': 'Die Fotos hatten diese Filmdaten schon.',
  'The film data could not be changed. {reason}':
    'Die Filmdaten konnten nicht geändert werden. {reason}',
  'Previous film data of {count} restored.': 'Vorherige Filmdaten von {count} wiederhergestellt.',
  'Film data of {count} changed.': 'Filmdaten von {count} geändert.',
  // shared/hooks/usePhotoDates.ts
  '{undated} without a date stayed the same.': '{undated} ohne Datum unverändert.',
  'Nothing to move.{missed}': 'Nichts zu verschieben.{missed}',
  'The dates were right already.': 'Das Datum stimmte schon.',
  'The dates could not be changed. {reason}': 'Das Datum konnte nicht geändert werden. {reason}',
  'Previous date of {count} restored.': 'Vorheriges Datum von {count} wiederhergestellt.',
  'Date of {count} changed.': 'Datum von {count} geändert.',
  'Date of {count} changed.{missed}': 'Datum von {count} geändert.{missed}',
  // shared/hooks/usePhotoPlaces.ts
  'Change place': 'Ort ändern',
  'Change place…': 'Ort ändern…',
  'No photo fits. Check the time zone, or whether the photos have a place already.':
    'Kein Foto passt. Prüfe die Zeitzone und ob die Fotos schon einen Ort haben.',
  'The places were right already.': 'Der Ort stimmte schon.',
  'The places could not be changed. {reason}': 'Der Ort konnte nicht geändert werden. {reason}',
  'Previous place of {count} restored.': 'Vorheriger Ort von {count} wiederhergestellt.',
  'Place of {count} changed.': 'Ort von {count} geändert.',
  '{same} stayed the same.': '{same} unverändert.',
  'Place of {count} changed.{missed}': 'Ort von {count} geändert.{missed}',
  // shared/hooks/usePhotoTexts.ts
  'The photos had these texts already.': 'Die Fotos hatten diese Texte schon.',
  'The texts could not be changed. {reason}': 'Die Texte konnten nicht geändert werden. {reason}',
  'Change texts': 'Texte ändern',
  'Previous texts of {count} restored.': 'Vorherige Texte von {count} wiederhergestellt.',
  'Texts of {count} changed.': 'Texte von {count} geändert.',
  // shared/hooks/useSharpPart.ts
  // shared/native.ts
  'This works only in the app for phones.': 'Das geht nur in der App für Handys.',
  // shared/photoFiles.ts
  '{photos} and {videos}': '{photos} und {videos}',
  // shared/png.ts
  'Unexpected number of pixels': 'Unerwartete Anzahl von Pixeln',
  'This is no PNG': 'Das ist kein PNG',
  'This kind of PNG is unknown': 'Diese Art von PNG ist unbekannt',
  'This PNG is damaged': 'Dieses PNG ist beschädigt',
  // shared/ratingLabel.ts
  '5 stars': '5 Sterne',
  '{n} star and up': 'Ab {n} Stern',
  '{n} stars and up': 'Ab {n} Sternen',
  // shared/saving/outbox.ts
  Phone: 'Handy',
  Browser: 'Browser',
  'The photo is no longer in this project.': 'Das Foto ist nicht mehr in diesem Projekt.',
  'A file of these edits is missing.': 'Eine Datei dieser Bearbeitungen fehlt.',
  // shared/shortcuts.ts
  'Menu key': 'Menütaste',
  'Shift + Home / End': 'Umschalt + Pos1 / Ende',
  'Select to the first or last photo': 'Bis zum ersten oder letzten Foto auswählen',
  'Shift + click': 'Umschalt + Klick',
  'Select a range of photos': 'Alle Fotos dazwischen auswählen',
  'Up / Down arrows': 'Pfeil oben / unten',
  'Move between rows in the grid': 'Im Raster die Zeile wechseln',
  'Move the layer by its handle': 'Ebene am Griff verschieben',
  'Mask and repair tools': 'Werkzeuge für Masken und Retusche',
  'Mask and repair handles': 'Griffe für Masken und Retusche',
  'Place a new gradient or ellipse': 'Neuen Verlauf oder neue Ellipse platzieren',
  'Go to the next handle': 'Zum nächsten Griff',
  'Move the gradient, ellipse or repair source by its handle':
    'Verlauf, Ellipse oder Retuschequelle am Griff verschieben',
  'Move five times as far': 'Fünfmal so weit bewegen',
  'Return to the tool': 'Zurück zum Werkzeug',
  'Choosing a point on the photo': 'Punkt auf dem Foto wählen',
  'Move the cross to an object or color': 'Fadenkreuz auf ein Objekt oder eine Farbe bewegen',
  'Enter / Space': 'Eingabe / Leertaste',
  'Choose the point under the cross': 'Punkt unter dem Fadenkreuz wählen',
  'Lines in Geometry': 'Linien in „Geometrie“',
  'Go to the next end of a line': 'Zum nächsten Linienende',
  'Move the focused end': 'Fokussiertes Linienende verschieben',
  'Remove the line with the focused end': 'Linie mit dem fokussierten Ende entfernen',
  'Finish changing lines': 'Bearbeiten der Linien beenden',
  'Before and after': 'Vorher und nachher',
  'Side panels': 'Seitenleisten',
  'Resize the panel at the focused divider':
    'Breite der Leiste an der fokussierten Trennlinie ändern',
  'Move the focused line between before and after':
    'Fokussierte Trennlinie zwischen Vorher und Nachher verschieben',
  'Hide or show the panel at the divider': 'Leiste an der Trennlinie ein- oder ausblenden',
  'Color wheels': 'Farbräder',
  'With a layer chosen': 'Mit gewählter Ebene',
  'Brush for the mask': 'Pinsel für die Maske',
  'Take away from the mask with the brush': 'Mit dem Pinsel von der Maske wegnehmen',
  'Hold Alt': 'Alt halten',
  'While brushing, switch between adding and removing':
    'Beim Malen zwischen Dazunehmen und Wegnehmen wechseln',
  'Show or hide the mask': 'Maske zeigen oder ausblenden',
  'Dodge & Burn: change between lightening and darkening':
    'Dodge & Burn: zwischen Aufhellen und Abdunkeln wechseln',
  'Smaller or larger brush, also for repairs': 'Pinsel kleiner oder größer, auch beim Retuschieren',
  'Harder or softer edge of the mask brush': 'Kante des Maskenpinsels härter oder weicher',
  'Enter ¦ key': 'Eingabe',
  'Delete ¦ key': 'Entf',
  Edit: 'Bearbeiten',
  Export: 'Exportieren',
  'Export…': 'Exportieren…',
  'Ctrl + A': 'Strg + A',
  'End the selection': 'Auswahl beenden',
  Esc: 'Esc',
  Info: 'Info',
  'Shift + V': 'Umschalt + V',
  'Shift + C': 'Umschalt + C',
  'Ctrl + G': 'Strg + G',
  'Shift + S': 'Umschalt + S',
  Slideshow: 'Diashow',
  'Ctrl + Z': 'Strg + Z',
  'Show the histogram': 'Histogramm anzeigen',
  'Go to the projects': 'Zu den Projekten',
  'Go to the library': 'Zur Mediathek',
  Everywhere: 'Überall',
  'Show the shortcuts of this page': 'Tastenkürzel dieser Seite anzeigen',
  'Open or close the assistant': 'Assistenten öffnen oder schließen',
  'Assistant divider': 'Trennlinie des Assistenten',
  'Set the smallest or largest width': 'Kleinste oder größte Breite einstellen',
  'Go to the archive': 'Zum Archiv',
  'Shift + F10': 'Umschalt + F10',
  'Open the menu of what has the focus': 'Kontextmenü des fokussierten Elements öffnen',
  'Search the projects': 'Projekte durchsuchen',
  'Search the photos': 'Fotos durchsuchen',
  'Select all photos': 'Alle Fotos auswählen',
  'Add the selected photos to a project': 'Ausgewählte Fotos zu einem Projekt hinzufügen',
  'Export the selected photos': 'Ausgewählte Fotos exportieren',
  'R / Shift + R': 'R / Umschalt + R',
  'Turn the selected photos right or left': 'Ausgewählte Fotos nach rechts oder links drehen',
  'Move the selected photos to the trash': 'Ausgewählte Fotos in den Papierkorb legen',
  'Open photo in the library': 'Geöffnetes Foto in der Mediathek',
  'Left / Right arrows': 'Pfeil links / rechts',
  'Move between photos': 'Zwischen Fotos wechseln',
  'Zoom in, zoom out, fit': 'Vergrößern, verkleinern, einpassen',
  'Show only the photo': 'Nur das Foto anzeigen',
  'Show every pixel, and back to the whole photo': 'Jedes Pixel zeigen und zurück zum ganzen Foto',
  'Zoom in, zoom out': 'Vergrößern, verkleinern',
  'Add to a project': 'Zu einem Projekt hinzufügen',
  'Turn right or left': 'Nach rechts oder links drehen',
  'Move to the trash': 'In den Papierkorb legen',
  'Look and move': 'Ansehen und blättern',
  'Switch to the grid view': 'Zur Rasteransicht wechseln',
  'Open detail view': 'Detailansicht öffnen',
  'Arrow keys': 'Pfeiltasten',
  Space: 'Leertaste',
  'Select the photo with the frame': 'Das Foto mit dem Rahmen auswählen',
  'Home / End': 'Pos1 / Ende',
  'First and last photo': 'Erstes und letztes Foto',
  'Shift + arrow keys': 'Umschalt + Pfeiltasten',
  'Select more photos in the grid': 'Im Raster weitere Fotos auswählen',
  'Open the photo in the grid': 'Foto im Raster öffnen',
  'Show the info of the photo': 'Infos zum Foto anzeigen',
  'Hold B': 'B halten',
  'With Photo selected, show the photo without edits':
    'Bei ausgewähltem „Foto“ das Bild ohne Bearbeitungen zeigen',
  'Export with no layer selected': 'Exportieren, wenn keine Ebene ausgewählt ist',
  'Show before and after side by side': 'Vorher und nachher nebeneinander anzeigen',
  'Mark lost highlights and shadows (with the histogram)':
    'Ausgefressene Lichter und zugelaufene Tiefen markieren (mit dem Histogramm)',
  'Hide or show the left panel': 'Linke Leiste ein- oder ausblenden',
  'Choose and rate': 'Auswählen und bewerten',
  'Stars. With Shift, the next photo follows':
    'Sterne. Mit Umschalt geht es danach zum nächsten Foto',
  'Remove the stars': 'Sterne entfernen',
  'Pick / reject': 'Behalten / aussortieren',
  'Remove pick and reject': '„Behalten“ oder „Aussortieren“ zurücknehmen',
  'Red, yellow, green, blue label': 'Farbmarkierung Rot, Gelb, Grün, Blau',
  'Select all photos in the grid': 'Alle Fotos im Raster auswählen',
  'Return to one selected photo in the grid': 'Im Raster nur ein Foto ausgewählt lassen',
  'Compare two to four selected photos': 'Zwei bis vier ausgewählte Fotos vergleichen',
  'Stack the selected photos, with Shift dissolve the stack':
    'Ausgewählte Fotos stapeln, mit Umschalt den Stapel auflösen',
  'Open or close the stack': 'Stapel öffnen oder schließen',
  'Edit the photo': 'Foto bearbeiten',
  'Open the development of film': 'Filmentwicklung öffnen',
  'Copy edits and paste them to the selection':
    'Bearbeitungen kopieren und in die Auswahl einfügen',
  'Choose which edits to paste': 'Bearbeitungen zum Einfügen auswählen',
  'Turn right or left. In Edit, “Edit all” sets which photos turn.':
    'Rechts oder links drehen. Im Reiter „Bearbeiten“ gilt der Schalter „Alle bearbeiten“.',
  'Undo edits, marks and stacks, with Shift redo':
    'Bearbeitungen, Markierungen und Stapel rückgängig machen, mit Umschalt wiederholen',
  'Remove the selection from the project': 'Auswahl aus dem Projekt entfernen',
  'Collages, books and films': 'Collagen, Bücher, Filme',
  'Go to the next photo or text': 'Zum nächsten Foto oder Text',
  'Show the controls and move through them forwards or backwards':
    'Bedienelemente einblenden und vorwärts oder rückwärts durchgehen',
  Arrows: 'Pfeiltasten',
  'Move what is chosen, with Shift ten times as far':
    'Ausgewähltes verschieben, mit Umschalt zehnmal so weit',
  'Remove it from the page': 'Von der Seite entfernen',
  'Choose nothing': 'Auswahl aufheben',
  'Alt + drag': 'Alt + Ziehen',
  'Move without snapping to lines': 'Verschieben, ohne an Linien einzurasten',
  'Shift + drag a corner': 'Umschalt + Ecke ziehen',
  'Keep the proportions': 'Seitenverhältnis beibehalten',
  'This needs a server. You use Arciva only on this phone.':
    'Das braucht einen Server. Du nutzt Arciva nur auf diesem Handy.',
  'This needs your server. Only this phone has the photo so far.':
    'Dafür brauchst du deinen Server. Bisher hat nur dieses Handy das Foto.',
  'Undo, with Shift redo': 'Rückgängig machen, mit Umschalt wiederholen',
  'Enter in the search': 'Eingabe in der Suche',
  'Search by meaning, if it is ready': 'Nach Bedeutung suchen, wenn das bereit ist',
  'Open photo in the trash': 'Geöffnetes Foto im Papierkorb',
  'Delete the selected photos for good, after a question':
    'Ausgewählte Fotos nach einer Rückfrage endgültig löschen',
  'Delete the photo for good, after a question': 'Foto nach einer Rückfrage endgültig löschen',
  'Open photo in the similar photos': 'Geöffnetes Foto bei den ähnlichen Fotos',
  'X / Delete': 'X / Entf',
  'Mark for the trash, or remove the mark':
    'Für den Papierkorb vormerken oder die Vormerkung entfernen',
  'Close, or show the controls again': 'Schließen oder die Bedienelemente wieder anzeigen',
  'Shift + Q': 'Umschalt + Q',
  'Correct all photos automatically (grid)': 'Alle Fotos automatisch korrigieren (Raster)',
  'Ctrl + S': 'Strg + S',
  'Save the edits now': 'Bearbeitungen sofort speichern',
  'Put the tool away': 'Werkzeug weglegen',
  'Sliders and curves': 'Regler und Kurven',
  'Move the slider, or the chosen point of a curve':
    'Regler oder gewählten Punkt einer Kurve bewegen',
  'On a color wheel: change the hue (← →) or the saturation (↑ ↓)':
    'Auf einem Farbrad: Farbton (← →) oder Sättigung (↑ ↓) ändern',
  'Move it ten times as far': 'Zehnmal so weit bewegen',
  'Alt + arrow keys': 'Alt + Pfeiltasten',
  'Move the slider by a tenth of a step': 'Regler um einen Zehntelschritt bewegen',
  'Remove an inner point of the curve': 'Einen inneren Punkt der Kurve entfernen',
  'While cropping': 'Beim Zuschneiden',
  'Move the focused frame': 'Fokussierten Rahmen verschieben',
  'Change the size of the frame': 'Größe des Rahmens ändern',
  'Crop the photo': 'Foto zuschneiden',
  'Comparing photos': 'Beim Vergleichen',
  'Pause or play': 'Anhalten oder abspielen',
}

export default texts
