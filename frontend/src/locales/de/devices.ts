import type { Texts } from '../../shared/i18n'

const texts: Texts = {
  // features/devices/BackupCard.tsx
  Running: 'Läuft',
  'Did not work': 'Fehlgeschlagen',
  'Too old': 'Zu alt',
  'Turned off': 'Ausgeschaltet',
  'Up to date': 'Aktuell',
  'Starts soon': 'Startet bald',
  'Backups are turned off in the settings of the server (BACKUP_INTERVAL_HOURS).':
    'Sicherungen sind in den Einstellungen des Servers ausgeschaltet (BACKUP_INTERVAL_HOURS).',
  'A new one is made every hour.': 'Jede Stunde wird eine neue erstellt.',
  'A new one is made every night.': 'Jede Nacht wird eine neue erstellt.',
  'A new one is made every {hours} hours.': 'Alle {hours} Stunden wird eine neue erstellt.',
  'Last one: {value}': 'Letzte Sicherung: {value}',
  'There is no backup yet': 'Es gibt noch keine Sicherung',
  'The last attempt did not work. {problem} The earlier backups are still there.':
    'Der letzte Versuch ist fehlgeschlagen. {problem} Die früheren Sicherungen sind noch da.',
  'The last attempt did not work. {problem}': 'Der letzte Versuch ist fehlgeschlagen. {problem}',
  '{name} has a copy at home, the last one from {value}.':
    'Auf {name} liegt zu Hause eine Kopie, die letzte vom {value}.',
  'The backups are on the same disk as Arciva. If it breaks, they are lost as well. Choose a folder on another drive with BACKUP_DIR.':
    'Die Sicherungen liegen auf demselben Laufwerk wie Arciva. Geht es kaputt, sind auch sie verloren. Wähle mit BACKUP_DIR einen Ordner auf einem anderen Laufwerk.',
  'Projects, ratings, edits and accounts for {value}, {value2}. {value3} With it, another computer can take over. The photos themselves are not in it.':
    'Projekte, Bewertungen, Bearbeitungen und Konten für {value}, {value2}. {value3} Damit kann ein anderer Computer übernehmen. Die Fotos selbst sind nicht enthalten.',
  'It has projects, ratings, edits and accounts. {value}':
    'Sie enthält Projekte, Bewertungen, Bearbeitungen und Konten. {value}',
  'Could not load the backup. {message}': 'Die Sicherung konnte nicht geladen werden. {message}',
  // features/devices/CompareWords.tsx
  'Compare the words of {name}': 'Wörter von {name} vergleichen',
  'They are the same': 'Sie sind gleich',
  '{name} shows six words as well. Are they exactly these, in this order?':
    '{name} zeigt auch sechs Wörter. Sind es genau diese, in dieser Reihenfolge?',
  'Other words mean that somebody is between both and could read or change your photos.':
    'Andere Wörter bedeuten, dass sich jemand dazwischengeschaltet hat und deine Fotos lesen oder ändern könnte.',
  'They are different: end the connection': 'Sie sind verschieden: Verbindung beenden',
  // features/devices/ConnectDialog.tsx
  Copied: 'Kopiert',
  '{name} is connected. It starts with the next photos on its own.':
    '{name} ist verbunden und legt mit den nächsten Fotos von selbst los.',
  'Show the code': 'Code anzeigen',
  'A faster computer can develop your photos and find people and things in them, whenever it is on. It gets each photo only for as long as it works on it.':
    'Ein schnellerer Computer kann deine Fotos entwickeln und Personen und Dinge darin finden, wann immer er eingeschaltet ist. Er bekommt jedes Foto nur so lange, wie er daran arbeitet.',
  'It sees photos of all accounts of this server. Only connect computers that belong to you.':
    'Er sieht Fotos aller Konten dieses Servers. Verbinde nur Computer, die dir gehören.',
  'Install the <0>desktop application</0> of Arciva on the other computer, in the same version as here: {version}. <1>Open the downloads</1>':
    'Installiere auf dem anderen Computer die <0>Desktop-App</0> von Arciva, in derselben Version wie hier: {version}. <1>Downloads öffnen</1>',
  'Open it there and choose <0>Settings → Devices → Help another Arciva</0>.':
    'Öffne sie dort und wähle <0>Einstellungen → Geräte → Einem anderen Arciva helfen</0>.',
  'Enter this:': 'Gib das ein:',
  'Not reachable for other computers yet': 'Für andere Computer noch nicht erreichbar',
  Code: 'Code',
  'Copy both as a link': 'Beides als Link kopieren',
  'Only this computer can open this Arciva. Choose first in Settings, under “Phone and other devices”, who else can.':
    'Nur dieser Computer kann dieses Arciva öffnen. Lege zuerst in den Einstellungen unter „Handy und andere Geräte“ fest, wer es noch kann.',
  'This address works only on this computer. Open Arciva with the address that your other devices use, and connect from there.':
    'Diese Adresse funktioniert nur auf diesem Computer. Öffne Arciva mit der Adresse, die deine anderen Geräte benutzen, und verbinde den Computer von dort aus.',
  'This address is not encrypted. Others in the same network could read the photos on their way. With Tailscale or https, nobody can.':
    'Diese Adresse ist nicht verschlüsselt. Andere im selben Netzwerk könnten die Fotos unterwegs mitlesen. Mit Tailscale oder https kann das niemand.',
  'Waiting for the other computer… The code works once, for {n} more minute.':
    'Wartet auf den anderen Computer… Der Code gilt noch {n} Minute, für ein einziges Mal.',
  'Waiting for the other computer… The code works once, for {n} more minutes.':
    'Wartet auf den anderen Computer… Der Code gilt noch {n} Minuten, für ein einziges Mal.',
  'The code has expired.': 'Der Code ist abgelaufen.',
  'Get a new code': 'Neuen Code holen',
  // features/devices/ConnectStorageDialog.tsx
  'Replace {name}': '{name} ersetzen',
  'Connect a storage at home': 'Speicher zu Hause verbinden',
  'For a new computer or a new key. Use the same folder as before, or a complete copy of it: photos that are only at home are not on this server.':
    'Für einen neuen Computer oder einen neuen Schlüssel. Nimm denselben Ordner wie bisher oder eine vollständige Kopie davon: Fotos, die nur zu Hause liegen, sind nicht auf diesem Server.',
  'It gets all originals and the backups of this server. Deleted photos stay there for 30 more days, and this server can never erase anything there at once.':
    'Er bekommt alle Originale und die Sicherungen dieses Servers. Gelöschte Fotos bleiben dort noch 30 Tage, und dieser Server kann dort nie etwas sofort löschen.',
  'It gets the photos of all accounts of this server. Only connect a computer that belongs to you.':
    'Er bekommt die Fotos aller Konten dieses Servers. Verbinde nur einen Computer, der dir gehört.',
  'Install Arciva on the NAS, or on a computer that reaches its folder. <0>Read how</0>':
    'Installiere Arciva auf dem NAS oder auf einem Computer, der dessen Ordner erreicht. <0>So geht es</0>',
  'Run this there, with the folder for the originals instead of <0>/photos</0>:':
    'Führe dort das hier aus, mit dem Ordner für die Originale statt <0>/photos</0>:',
  Copy: 'Kopieren',
  'Both sides then show six words. Compare them.':
    'Danach zeigen beide Seiten sechs Wörter. Vergleiche sie.',
  'This address is not encrypted, and the storage does not accept it from another network. Open Arciva with its https address, and connect from there.':
    'Diese Adresse ist nicht verschlüsselt, und aus einem anderen Netzwerk nimmt der Speicher sie nicht an. Öffne Arciva mit seiner https-Adresse und verbinde den Speicher von dort aus.',
  'Waiting for the storage… The code works once, for {n} more minute.':
    'Wartet auf den Speicher… Der Code gilt noch {n} Minute, für ein einziges Mal.',
  'Waiting for the storage… The code works once, for {n} more minutes.':
    'Wartet auf den Speicher… Der Code gilt noch {n} Minuten, für ein einziges Mal.',
  // features/devices/DeviceMap.tsx
  '{length} computers': '{length} Computer',
  'None yet': 'Noch keine',
  'Not connected': 'Nicht verbunden',
  'None is ready': 'Keiner bereit',
  Working: 'Arbeitet',
  Ready: 'Bereit',
  '{length} of {length2} ready': '{length} von {length2} bereit',
  'Used by another server': 'Von anderem Server genutzt',
  Loading: 'Lädt',
  'Photos at home': 'Fotos zu Hause',
  'Drive of its own': 'Eigenes Laufwerk',
  'On the server': 'Auf dem Server',
  Connected: 'Verbunden',
  'This server': 'Dieser Server',
  Helpers: 'Helfer',
  'How your devices work together': 'Wie deine Geräte zusammenarbeiten',
  // features/devices/DevicesSettings.tsx
  'This server does all the work itself. A faster computer can help it.':
    'Dieser Server macht die ganze Arbeit selbst. Ein schnellerer Computer kann ihm helfen.',
  '{name} helps this server.': '{name} hilft diesem Server.',
  '{name} helps this server, but is not ready at the moment.':
    '{name} hilft diesem Server, ist aber gerade nicht bereit.',
  '{length} computers help this server. {n} of them is ready.':
    '{length} Computer helfen diesem Server. {n} davon ist bereit.',
  '{length} computers help this server. {n} of them are ready.':
    '{length} Computer helfen diesem Server. {n} davon sind bereit.',
  'Which computers work for this server.': 'Welche Computer für diesen Server arbeiten.',
  'Show devices': 'Geräte anzeigen',
  // features/devices/HelpAnother.tsx
  'This computer does not help {server} any more. No photo is lost. To connect it again, you need a new code.':
    'Dieser Computer hilft {server} dann nicht mehr. Es geht kein Foto verloren. Um ihn wieder zu verbinden, brauchst du einen neuen Code.',
  'Helps <0>{server}</0> as {name}': 'Hilft <0>{server}</0> als {name}',
  'Does your library live on another Arciva, such as a small server that is always on? This computer can do the work that takes long there, whenever it is on.':
    'Liegt deine Mediathek auf einem anderen Arciva, etwa auf einem kleinen Server, der immer läuft? Dieser Computer kann übernehmen, was dort lange dauert, wann immer er eingeschaltet ist.',
  'Open the other Arciva, and there Settings → Devices.':
    'Öffne das andere Arciva und dort Einstellungen → Geräte.',
  'Choose “Connect a computer”.': 'Wähle „Computer verbinden“.',
  'Enter here what it shows, or paste the link.':
    'Gib hier ein, was es anzeigt, oder füge den Link ein.',
  'Address or link': 'Adresse oder Link',
  'Name of this computer': 'Name dieses Computers',
  'Also help while this window is closed, from the start of the computer':
    'Auch helfen, wenn dieses Fenster geschlossen ist, gleich ab dem Start des Computers',
  'Its program was built differently. Install the same package of Arciva on both.':
    'Die Programme stammen nicht aus demselben Paket. Installiere auf beiden dasselbe Paket von Arciva.',
  'The other Arciva has version {server_version}, this one has {version}. Install the same version on both.':
    'Das andere Arciva hat Version {server_version}, dieses hier {version}. Installiere auf beiden dieselbe Version.',
  'This computer does not help at the moment.': 'Dieser Computer hilft gerade nicht.',
  'In use: {graphics_note}': 'Im Einsatz: {graphics_note}',
  '{graphics_note} The processor does it instead.':
    '{graphics_note} Stattdessen übernimmt das der Prozessor.',
  'Recognises people and things faster. It is tried with the first photo.':
    'Erkennt Personen und Dinge schneller. Ob es klappt, zeigt sich beim ersten Foto.',
  Help: 'Helfen',
  'Goes on while this window is closed. The computer stays awake while it works.':
    'Läuft weiter, wenn dieses Fenster geschlossen ist. Solange der Computer arbeitet, geht er nicht in den Ruhezustand.',
  'Start with the computer': 'Mit dem Computer starten',
  'Helps as soon as you have signed in, without opening Arciva.':
    'Hilft, sobald du dich am Computer angemeldet hast, auch ohne Arciva zu öffnen.',
  'Use the graphics card': 'Grafikkarte nutzen',
  'Recognises people and things faster. New, so off at first.':
    'Erkennt Personen und Dinge schneller. Noch neu, deshalb zunächst ausgeschaltet.',
  '{value} in work · {value2} done since the last start · {failed} failed':
    '{value} in Arbeit · {value2} erledigt seit dem letzten Start · {failed} fehlgeschlagen',
  '{value} in work · {value2} done since the last start':
    '{value} in Arbeit · {value2} erledigt seit dem letzten Start',
  '{value} done since the last start · {failed} failed':
    '{value} erledigt seit dem letzten Start · {failed} fehlgeschlagen',
  '{value} done since the last start': '{value} erledigt seit dem letzten Start',
  'Last problem: {problem}': 'Letztes Problem: {problem}',
  'End the connection…': 'Verbindung beenden…',
  'End the connection?': 'Verbindung beenden?',
  'End the connection': 'Verbindung beenden',
  // One sentence, with the address of the server between both.
  'Help another Arciva': 'Einem anderen Arciva helfen',
  'The other Arciva has removed this computer. You can connect it again.':
    'Das andere Arciva hat diesen Computer entfernt. Du kannst ihn wieder verbinden.',
  'The other Arciva did not answer. Remove this computer there as well.':
    'Das andere Arciva hat nicht geantwortet. Entferne diesen Computer auch dort.',
  // features/devices/HelperCard.tsx
  'More for {name}': 'Mehr zu {name}',
  'Remove…': 'Entfernen…',
  '{inWork} in work, {done} done today': '{inWork} in Arbeit, {done} heute erledigt',
  '{inWork} in work, none done today': '{inWork} in Arbeit, heute noch nichts erledigt',
  '{done} done today': '{done} heute erledigt',
  'Nothing done today': 'Heute noch nichts erledigt',
  'Wake up': 'Aufwecken',
  'Sent. If it wakes, it appears here within a few minutes.':
    'Signal gesendet. Wacht er auf, erscheint er hier in den nächsten Minuten.',
  'Last failure: {problem}': 'Letzter Fehler: {problem}',
  'Wake it when there is much to do<0>From 20 photos on, if it sleeps. Its network card has to allow it.</0>':
    'Bei viel Arbeit aufwecken<0>Ab 20 Fotos, falls er schläft. Seine Netzwerkkarte muss das unterstützen.</0>',
  'Pause<0>It finishes what it has begun, and gets nothing new.</0>':
    'Pause<0>Er macht fertig, was er angefangen hat, und bekommt nichts Neues.</0>',
  'Rename computer': 'Computer umbenennen',
  'Remove {name}?': '{name} entfernen?',
  'It cannot open photos of this server any more. What it has in work is done by another computer. No photo is lost, and you can connect it again with a new code.':
    'Er kann dann keine Fotos dieses Servers mehr öffnen. Was er gerade in Arbeit hat, übernimmt ein anderer Computer. Es geht kein Foto verloren, und mit einem neuen Code kannst du ihn wieder verbinden.',
  // features/devices/HelpingHours.tsx
  'Only at certain hours<0>Leaves the computer to you for the rest of the day. The server does the work itself then.</0>':
    'Nur zu bestimmten Zeiten<0>Den Rest des Tages hast du den Computer für dich. Dann macht der Server die Arbeit selbst.</0>',
  Until: 'Bis',
  // features/devices/HomeStorage.tsx
  'Storage at home': 'Speicher zu Hause',
  'Connect another': 'Weiteren verbinden',
  'Connect a storage': 'Speicher verbinden',
  'Could not load the storage at home. {message}':
    'Der Speicher zu Hause konnte nicht geladen werden. {message}',
  'None. If this server runs at a provider, a NAS or computer at home can keep all originals and a backup. It calls this server, so nothing has to be opened at home.':
    'Noch keiner. Wenn dieser Server bei einem Anbieter läuft, kann ein NAS oder Computer zu Hause alle Originale und eine Sicherung aufbewahren. Die Verbindung geht von zu Hause aus, du musst dort also nichts nach außen öffnen.',
  'Less than a fifth of the disk of this server is free. Originals leave it as soon as they are at home.':
    'Auf diesem Server ist weniger als ein Fünftel des Speicherplatzes frei. Originale werden hier entfernt, sobald sie zu Hause sind.',
  'Less than a fifth of the disk of this server is free. Originals could be kept only at home.':
    'Auf diesem Server ist weniger als ein Fünftel des Speicherplatzes frei. Du könntest die Originale nur zu Hause aufbewahren.',
  'Keep originals only at home<0>They leave this server a day after they have arrived at home, and come back when somebody needs them.</0>':
    'Originale nur zu Hause aufbewahren<0>Einen Tag nachdem sie zu Hause angekommen sind, werden sie von diesem Server entfernt. Braucht sie jemand, kommen sie zurück.</0>',
  'Keep originals only at home<0>{value} are on their way back to this server.</0>':
    'Originale nur zu Hause aufbewahren<0>Auf dem Weg zurück zu diesem Server: {value}.</0>',
  'Keep originals only at home<0>Now this server has them too. That is safer, but needs the space twice.</0>':
    'Originale nur zu Hause aufbewahren<0>Im Moment liegen sie auch auf diesem Server. Das ist sicherer, braucht aber doppelt so viel Platz.</0>',
  'Keep originals only at home?': 'Originale nur zu Hause aufbewahren?',
  'Keep only at home': 'Nur zu Hause aufbewahren',
  'The library, search, ratings and editing go on as before. Full size, exports and downloads have to fetch each photo from home first, and do not work while the storage is off.':
    'Mediathek, Suche, Bewertungen und Bearbeiten funktionieren wie bisher. Für die volle Größe, Exporte und Downloads muss jedes Foto erst von zu Hause geholt werden. Das geht nicht, solange der Speicher ausgeschaltet ist.',
  'The drive at home is then the only place of your originals. Make a copy of it as well, for example with the snapshots or backups of your NAS.':
    'Deine Originale liegen dann nur noch auf dem Laufwerk zu Hause. Mach auch davon eine Kopie, zum Beispiel mit den Snapshots oder Sicherungen deines NAS.',
  // features/devices/StorageCard.tsx
  'Another copy': 'Weitere Kopie',
  'Check all files': 'Alle Dateien prüfen',
  'Replace…': 'Ersetzen…',
  'Compare the words': 'Wörter vergleichen',
  '{value} at home, {value2} · {value3} on the way':
    '{value} zu Hause, {value2} · {value3} unterwegs',
  '{value} at home, {value2}': '{value} zu Hause, {value2}',
  '{value} free there': 'Dort {value} frei',
  'Last backup there: {value}': 'Letzte Sicherung dort: {value}',
  'No backup there yet': 'Dort noch keine Sicherung',
  'Last seen {value}. New photos wait on this server until it is back.':
    'Zuletzt gesehen: {value}. Neue Fotos warten auf diesem Server, bis der Speicher wieder da ist.',
  'New photos wait on this server until it is back.':
    'Neue Fotos warten auf diesem Server, bis der Speicher wieder da ist.',
  '{value} were deleted, more than usual on one day. They stay at home until somebody runs <0>arciva storage agree</0> there.':
    'Gelöscht: {value}, mehr als an einem Tag üblich. Zu Hause bleibt alles erhalten, bis dort jemand <0>arciva storage agree</0> ausführt.',
  'Not as they should be at home: {names} and more. Bring them back from a backup or snapshot of your NAS.':
    'Zu Hause nicht in Ordnung: {names} und weitere. Stelle sie aus einer Sicherung oder einem Snapshot deines NAS wieder her.',
  'Not as they should be at home: {names}. Bring them back from a backup or snapshot of your NAS.':
    'Zu Hause nicht in Ordnung: {names}. Stelle sie aus einer Sicherung oder einem Snapshot deines NAS wieder her.',
  'No new backup of this server has arrived at home for two days.':
    'Seit zwei Tagen ist zu Hause keine neue Sicherung dieses Servers angekommen.',
  'At home, this server may read {value} and delete {value2} a day. This can only be changed there.':
    'Zu Hause darf dieser Server pro Tag {value} lesen und {value2} löschen. Ändern lässt sich das nur dort.',
  'All files are read again, one after the other. What is wrong appears here.':
    'Alle Dateien werden nacheinander noch einmal gelesen. Was nicht stimmt, erscheint hier.',
  'Rename storage': 'Speicher umbenennen',
  'It gets no more photos and backups of this server. All files at home stay there.':
    'Er bekommt dann keine Fotos und Sicherungen dieses Servers mehr. Alle Dateien zu Hause bleiben dort.',
  // features/devices/TakenOverNotice.tsx
  'Another computer has taken over': 'Ein anderer Computer hat übernommen',
  'Only look': 'Nur ansehen',
  'This is the earlier server. You can still look at photos here, but it accepts no changes. Open Arciva at its new address.':
    'Das ist der frühere Server. Du kannst hier noch Fotos ansehen, aber nichts mehr ändern. Öffne Arciva unter der neuen Adresse.',
  // features/devices/WorkList.tsx
  '{value} left': '{value} übrig',
  'Nothing to do': 'Nichts zu tun',
  '{value} done today, {value2} by helpers and {done_today_here} by the server':
    'Heute erledigt: {value}, davon {value2} von Helfern und {done_today_here} vom Server',
  '{value} done today': 'Heute erledigt: {value}',
  '{value} could not be done: {value2} and {others} more. The photos themselves are safe.':
    'Fehlgeschlagen: {value} ({value2} und {others} mehr). Den Fotos selbst ist nichts passiert.',
  '{value} could not be done: {value2}. The photos themselves are safe.':
    'Fehlgeschlagen: {value} ({value2}). Den Fotos selbst ist nichts passiert.',
  '{value} could not be done. The photos themselves are safe.':
    'Fehlgeschlagen: {value}. Den Fotos selbst ist nichts passiert.',
  Work: 'Arbeit',
  'The server works as well while others help<0>Off keeps it fast for looking at photos. It always takes over when no other computer is ready.</0>':
    'Der Server arbeitet mit, während andere helfen<0>Ausgeschaltet bleibt er schnell beim Ansehen von Fotos. Ist kein anderer Computer bereit, übernimmt er immer.</0>',
  // features/devices/words.ts
  'Develop RAW photos': 'RAW-Fotos entwickeln',
  'After an import, the picture of the camera is replaced by the developed photo.':
    'Nach einem Import ersetzt das entwickelte Foto das Bild aus der Kamera.',
  'Recognise people and things': 'Personen und Dinge erkennen',
  'Only for accounts that have turned it on.': 'Nur für Konten, die das eingeschaltet haben.',
  'Export photos': 'Fotos exportieren',
  'The server puts the finished photos together.': 'Die fertigen Fotos packt der Server zusammen.',
  'Make films and merge photos': 'Filme erstellen und Fotos zusammenfügen',
  'Each film, HDR photo or panorama is one piece of work.':
    'Jeder Film, jedes HDR-Foto und jedes Panorama zählt als eine Aufgabe.',
  'Waits for you': 'Wartet auf dich',
  'It gets nothing until you have compared the words.':
    'Er bekommt nichts, bis du die Wörter verglichen hast.',
  'Not there': 'Nicht erreichbar',
  'Drive is missing': 'Laufwerk fehlt',
  'The program runs at home, but its folder is empty or cannot be written to.':
    'Das Programm läuft zu Hause, aber sein Ordner ist leer oder lässt sich nicht beschreiben.',
  'Another Arciva has taken over the folder. It accepts nothing from this server any more.':
    'Ein anderes Arciva hat den Ordner übernommen. Von diesem Server nimmt er nichts mehr an.',
  Full: 'Voll',
  'There is too little free space at home. New photos stay on this server.':
    'Zu Hause ist zu wenig Platz frei. Neue Fotos bleiben auf diesem Server.',
  Paused: 'Pausiert',
  Resting: 'Setzt aus',
  'Needs an update': 'Update nötig',
  'Last seen {value}. It goes on as soon as it is there again.':
    'Zuletzt gesehen: {value}. Es geht weiter, sobald er wieder da ist.',
  'It is off, or Arciva does not run there. It goes on as soon as it is there again.':
    'Er ist ausgeschaltet, oder Arciva läuft dort nicht. Es geht weiter, sobald er wieder da ist.',
  'Its program was built differently. Install the same package of Arciva there.':
    'Das Programm dort stammt aus einem anderen Paket. Installiere dort dasselbe Paket von Arciva wie hier.',
  'It has version {version}, but this server has {serverVersion}. Install the same version there. Until then it gets no photos.':
    'Er hat Version {version}, dieser Server aber {serverVersion}. Installiere dort dieselbe Version. Bis dahin bekommt er keine Fotos.',
  'Several photos failed one after the other. It gets a new chance at {next}.':
    'Mehrere Fotos nacheinander sind fehlgeschlagen. Nächster Versuch: {next}.',
  'Several photos failed one after the other. It gets a new chance soon.':
    'Mehrere Fotos nacheinander sind fehlgeschlagen. Bald gibt es einen neuen Versuch.',
  Windows: 'Windows',
  Linux: 'Linux',
  'about a minute left': 'noch etwa eine Minute',
  'about {minutes} minutes left': 'noch etwa {minutes} Minuten',
  'There is nothing to do at the moment.': 'Gerade gibt es nichts zu tun.',
  'Somebody has paused this computer there.': 'Dort hat jemand diesen Computer pausiert.',
  'Several photos failed one after the other. It goes on soon.':
    'Mehrere Fotos nacheinander sind fehlgeschlagen. Bald geht es weiter.',
  'The other Arciva does not answer. This computer keeps trying.':
    'Das andere Arciva antwortet nicht. Dieser Computer versucht es weiter.',
  'Another server answers at this address. If yours was set up anew, end the connection and connect again.':
    'Unter dieser Adresse antwortet ein anderer Server. Falls deiner neu eingerichtet wurde, beende die Verbindung und verbinde dich neu.',
  Removed: 'Entfernt',
  'Paused on this computer.': 'Auf diesem Computer pausiert.',
  Waiting: 'Wartet',
  'It is not one of the hours at which this computer helps.':
    'Um diese Zeit hilft dieser Computer nicht.',
}

export default texts
