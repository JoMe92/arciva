/** Shared galleries, and the gallery host on the internet. */
export default {
  Sharing: 'Teilen',
  Gallery: 'Galerie',
  Visitors: 'Besucher',

  // Settings
  'Galleries on the internet': 'Galerien im Internet',
  'For clients who only have a browser. Arciva sends copies of the shared photos to a small server on the internet. Your own server stays closed, and nobody reaches it from there.':
    'Für Kunden, die nur einen Browser haben. Arciva schickt Kopien der geteilten Fotos an einen kleinen Server im Internet. Dein eigener Server bleibt geschlossen, und von dort kommt niemand an ihn heran.',
  'Gallery host': 'Galerie-Server',
  'Set up a new gallery host': 'Neuen Galerie-Server einrichten',
  'Arciva does it for you, in your account at Fly.io.':
    'Das macht Arciva für dich, in deinem Konto bei Fly.io.',
  'I have a gallery host already': 'Ich habe schon einen Galerie-Server',
  'At Fly.io. Arciva connects to it and updates it.':
    'Bei Fly.io. Arciva verbindet sich damit und aktualisiert ihn.',
  'For a gallery host that you run yourself.': 'Für einen Galerie-Server, den du selbst betreibst.',
  'Another server': 'Anderer Server',
  'Log in at <0>fly.io</0>. You need an account with a way to pay or credit. Without visitors, it costs about 15 cents a month.':
    'Melde dich bei <0>fly.io</0> an. Du brauchst ein Konto mit Zahlungsmittel oder Guthaben. Ohne Besucher kostet es etwa 15 Cent im Monat.',
  'Checking whether Fly.io can load the gallery host…':
    'Es wird geprüft, ob Fly.io den Galerie-Server laden kann…',
  'Nothing can be set up at Fly.io right now, and you need no token yet: the gallery host of this version of Arciva is not public, so Fly.io cannot load it. Try again after the next update of Arciva, or <0>publish your own build</0>.':
    'Bei Fly.io lässt sich gerade nichts einrichten, und du brauchst noch kein Token: Der Galerie-Server dieser Version von Arciva ist nicht öffentlich, deshalb kann Fly.io ihn nicht laden. Versuch es nach der nächsten Aktualisierung von Arciva noch einmal, oder <0>veröffentliche deinen eigenen Build</0>.',
  'Check again': 'Noch einmal prüfen',
  'Create a token that works for one hour. Run this in a terminal in which <0>flyctl</0> is logged in:':
    'Erstelle ein Token, das eine Stunde lang gilt. Führe das in einem Terminal aus, in dem <0>flyctl</0> angemeldet ist:',
  'The command is selected. Copy it from here.': 'Der Befehl ist markiert. Kopiere ihn von hier.',
  'Without a terminal:': 'Ohne Terminal:',
  'choose your organisation at fly.io, and create it under “Tokens”.':
    'Wähle bei fly.io deine Organisation, und erstelle es unter „Tokens“.',
  'open the application at fly.io, and create it under “Tokens”.':
    'Öffne die Anwendung bei fly.io, und erstelle es unter „Tokens“.',
  'Paste all of the token below. The word <0>FlyV1</0> at the beginning belongs to it.':
    'Füge das ganze Token unten ein. Das Wort <0>FlyV1</0> am Anfang gehört dazu.',
  'Does Fly.io demand single sign-on?': 'Fly.io verlangt Single Sign-on?',
  'Fly.io gives you no personal token as soon as one organisation of your account demands single sign-on. That is not your mistake.':
    'Fly.io gibt dir kein persönliches Token, sobald eine Organisation deines Kontos Single Sign-on verlangt. Das ist kein Fehler von dir.',
  'You do not need a personal token. The one described here is only for your own organisation or gallery host.':
    'Du brauchst kein persönliches Token. Das hier beschriebene gilt nur für deine eigene Organisation oder deinen Galerie-Server.',
  'If Fly.io refuses this one as well, check with which account you are logged in. You can also create an account of its own for the galleries, outside of that organisation.':
    'Verweigert Fly.io auch dieses, prüfe, mit welchem Konto du angemeldet bist. Du kannst auch ein eigenes Konto für die Galerien anlegen, das nicht zu dieser Organisation gehört.',
  'Name of your gallery host': 'Name deines Galerie-Servers',
  'The part before “.fly.dev” in its address.': 'Der Teil vor „.fly.dev“ in seiner Adresse.',
  'Its galleries stay, and it gets the version that fits this Arciva.':
    'Seine Galerien bleiben, und er bekommt die Version, die zu diesem Arciva passt.',
  'Its galleries stay. Fly.io cannot load a newer version at the moment, so it keeps the one it has.':
    'Seine Galerien bleiben. Fly.io kann gerade keine neuere Version laden, deshalb behält er seine.',
  'Another Arciva that uses it has to be connected again afterwards.':
    'Ein anderes Arciva, das ihn benutzt, musst du danach neu verbinden.',

  // Storage and downloads
  'Storage and downloads': 'Speicher und Downloads',
  'Photos to look at need little. Finished photos in full size need much more.':
    'Fotos zum Ansehen brauchen wenig. Fertige Fotos in voller Größe brauchen viel mehr.',
  'Asking the gallery host…': 'Der Galerie-Server wird gefragt…',
  'This gallery host is too old to say how much fits. Choose “Update or connect again” first.':
    'Dieser Galerie-Server ist zu alt, um zu sagen, wie viel hineinpasst. Wähle zuerst „Aktualisieren oder neu verbinden“.',
  '{free} of {total} are free.': '{free} von {total} sind frei.',
  'The storage was enlarged. It can take a moment until this is shown here.':
    'Der Speicher wurde vergrößert. Es kann einen Moment dauern, bis das hier zu sehen ist.',
  'Enlarge storage…': 'Speicher vergrößern…',
  'Limit for one day, in GB': 'Grenze für einen Tag, in GB',
  'After that, downloads pause until midnight (UTC). Visitors can still look at the photos, choose and comment.':
    'Danach pausieren Downloads bis Mitternacht (UTC). Besucher können die Fotos weiter ansehen, auswählen und kommentieren.',
  'If this much is loaded every day, Fly.io charges about {price} a month.':
    'Wird jeden Tag so viel geladen, berechnet Fly.io etwa {price} im Monat.',
  'Loaded today: {size}.': 'Heute geladen: {size}.',
  'Change limit': 'Grenze ändern',
  'Arciva cannot enlarge it further. Do it at Fly.io instead.':
    'Weiter kann Arciva ihn nicht vergrößern. Mach es stattdessen bei Fly.io.',
  'New size of the storage': 'Neue Größe des Speichers',
  'Prices of December 2026, see <0>Fly.io</0>. The storage can never be made smaller again.':
    'Preise vom Dezember 2026, siehe <0>Fly.io</0>. Der Speicher lässt sich nie wieder verkleinern.',
  '{size} GB, {price} a month': '{size} GB, {price} im Monat',
  'I agree that Fly.io charges me about {price} a month for the storage, instead of about {before}.':
    'Ich bin einverstanden, dass Fly.io mir für den Speicher etwa {price} im Monat berechnet, statt etwa {before}.',
  'Enlarging…': 'Wird vergrößert…',
  'Enlarge to {size} GB': 'Auf {size} GB vergrößern',
  'Token of Fly.io': 'Token von Fly.io',
  'Arciva uses it only this once, and does not keep it. You can delete it at Fly.io afterwards.':
    'Arciva benutzt es nur dieses eine Mal und speichert es nicht. Danach kannst du es bei Fly.io löschen.',
  'Name of the address': 'Name der Adresse',
  'Clients see it in the link: https://{name}.fly.dev':
    'Kunden sehen ihn im Link: https://{name}.fly.dev',
  'Connect with Fly.io': 'Mit Fly.io verbinden',
  'For a gallery host that you run yourself, see <0>the documentation</0>.':
    'Für einen Galerie-Server, den du selbst betreibst, siehe <0>die Dokumentation</0>.',
  'Address of the gallery host': 'Adresse des Galerie-Servers',
  'Key of the gallery host': 'Schlüssel des Galerie-Servers',
  'Setting up…': 'Wird eingerichtet…',
  'Reserving the address…': 'Die Adresse wird reserviert…',
  'Creating the storage…': 'Der Speicher wird angelegt…',
  'Starting the server…': 'Der Server wird gestartet…',
  'Waiting until it answers. This can take a few minutes…':
    'Warten, bis er antwortet. Das kann ein paar Minuten dauern…',
  'Connected to': 'Verbunden mit',
  'Arciva tries again by itself.': 'Arciva versucht es von selbst noch einmal.',
  'Choose “On the internet” when you share photos.': 'Wähle „Im Internet“, wenn du Fotos teilst.',
  'Update or connect again': 'Aktualisieren oder neu verbinden',
  Disconnect: 'Trennen',
  'Disconnecting…': 'Wird getrennt…',
  'Disconnect the gallery host': 'Galerie-Server trennen',
  'Take all offline': 'Alle offline nehmen',
  'All galleries on the internet go offline at once, and their copies there are deleted. Your photos and the galleries in Arciva stay.':
    'Alle Galerien im Internet gehen sofort offline, und ihre Kopien dort werden gelöscht. Deine Fotos und die Galerien in Arciva bleiben.',
  'The server at Fly.io stays, and costs a little, until you delete it there yourself.':
    'Der Server bei Fly.io bleibt und kostet ein wenig, bis du ihn dort selbst löschst.',
  'You can also forget the connection without an answer. Then delete the server at your provider, because the galleries stay public until then.':
    'Du kannst die Verbindung auch ohne Antwort vergessen. Lösche dann den Server bei deinem Anbieter, denn bis dahin bleiben die Galerien öffentlich.',
  'Forget the connection anyway': 'Verbindung trotzdem vergessen',

  // Share and change
  'New gallery': 'Neue Galerie',
  'Open the gallery': 'Galerie öffnen',
  'Add to the gallery': 'Zur Galerie hinzufügen',
  'Visitors see the photos with the link they have already.':
    'Besucher sehen die Fotos über den Link, den sie schon haben.',
  'Where visitors find it': 'Wo Besucher sie finden',
  'On the internet': 'Im Internet',
  'On this server': 'Auf diesem Server',
  'For clients without access to your network, connect Arciva with Fly.io first: under Settings, Sharing.':
    'Für Kunden ohne Zugang zu deinem Netzwerk verbinde Arciva zuerst mit Fly.io: unter Einstellungen, Teilen.',
  'Your name for the visitors (optional)': 'Dein Name für die Besucher (optional)',
  'Text for the visitors (optional)': 'Text für die Besucher (optional)',
  'Size of the downloads': 'Größe der Downloads',
  'For screens': 'Für Bildschirme',
  '2048 pixels wide or high.': '2048 Pixel breit oder hoch.',
  'Large photos take longer to upload, and need more space on the gallery host. About 60 fit into 1 GB.':
    'Große Fotos laden länger hoch und brauchen mehr Platz auf dem Galerie-Server. Etwa 60 passen in 1 GB.',
  'As large as your photos, with your edits.':
    'So groß wie deine Fotos, mit deinen Bearbeitungen.',
  'Visitors see it, but can choose more.': 'Besucher sehen sie, können aber mehr auswählen.',
  'Let visitors give stars': 'Besucher dürfen Sterne vergeben',
  'Let visitors write comments and mark places':
    'Besucher dürfen Kommentare schreiben und Stellen markieren',
  'Everybody with the link can see the photos, unless you set a password.':
    'Jeder mit dem Link kann die Fotos sehen, außer du setzt ein Passwort.',
  'The gallery goes offline within a minute, or as soon as the gallery host can be reached, with everything visitors wrote. The link cannot be brought back. Your photos stay in the library.':
    'Die Galerie geht innerhalb einer Minute offline, oder sobald der Galerie-Server erreichbar ist, mit allem, was Besucher geschrieben haben. Der Link lässt sich nicht zurückholen. Deine Fotos bleiben in der Mediathek.',

  // What a gallery needs
  'These photos probably do not fit. They need about {size}, and the gallery host has {free} left. Choose fewer photos or a smaller size, or delete old galleries. The owner of the server can enlarge the storage in the settings, under Sharing.':
    'Diese Fotos passen wahrscheinlich nicht. Sie brauchen etwa {size}, und auf dem Galerie-Server sind noch {free} frei. Nimm weniger Fotos oder eine kleinere Größe, oder lösche alte Galerien. Der Besitzer des Servers kann den Speicher in den Einstellungen unter „Teilen“ vergrößern.',
  'Needs about {size} on the gallery host.': 'Braucht etwa {size} auf dem Galerie-Server.',
  'Needs about {size} on the gallery host, which has {free} left.':
    'Braucht etwa {size} auf dem Galerie-Server. Dort sind noch {free} frei.',
  'All photos together are about {size}. After {n} complete download, downloads pause until the next day, because the limit is {limit} GB a day. The owner of the server can change it in the settings, under Sharing.':
    'Alle Fotos zusammen sind etwa {size} groß. Nach {n} vollständigem Download pausieren Downloads bis zum nächsten Tag, denn die Grenze ist {limit} GB am Tag. Der Besitzer des Servers kann sie in den Einstellungen unter „Teilen“ ändern.',
  'All photos together are about {size}. After {n} complete downloads, downloads pause until the next day, because the limit is {limit} GB a day. The owner of the server can change it in the settings, under Sharing.':
    'Alle Fotos zusammen sind etwa {size} groß. Nach {n} vollständigen Downloads pausieren Downloads bis zum nächsten Tag, denn die Grenze ist {limit} GB am Tag. Der Besitzer des Servers kann sie in den Einstellungen unter „Teilen“ ändern.',

  // State
  'Only {finished} of {total} photos could be prepared. Open the gallery, choose “Update photos”, and add the missing ones again.':
    'Nur {finished} von {total} Fotos konnten vorbereitet werden. Öffne die Galerie, wähle „Fotos aktualisieren“, und füge die fehlenden noch einmal hinzu.',
  'Visitors do not see the latest state yet. Arciva tries again by itself.':
    'Besucher sehen noch nicht den neuesten Stand. Arciva versucht es von selbst noch einmal.',
  'No gallery host is connected, so nobody can open this gallery.':
    'Es ist kein Galerie-Server verbunden. Deshalb kann niemand diese Galerie öffnen.',
  'The photos are being uploaded. The link works in a moment.':
    'Die Fotos werden hochgeladen. Der Link funktioniert gleich.',

  // The list and the page of a gallery
  'on the internet': 'im Internet',
  'at the address of this server': 'unter der Adresse dieses Servers',
  'New feedback': 'Neue Rückmeldung',
  'Visitor without a name': 'Besucher ohne Namen',
  'All shared galleries': 'Alle geteilten Galerien',
  'Loading the gallery…': 'Galerie wird geladen…',
  'Shows the photos with the edits they have now': 'Zeigt die Fotos mit ihrer jetzigen Bearbeitung',
  'Update photos': 'Fotos aktualisieren',
  'Use the selection': 'Auswahl verwenden',
  'selection sent on {value}': 'Auswahl geschickt am {value}',
  'A selection was sent on {value}. {n} visitor is still choosing.':
    'Eine Auswahl wurde am {value} geschickt. {n} Besucher wählt noch aus.',
  'A selection was sent on {value}. {n} visitors are still choosing.':
    'Eine Auswahl wurde am {value} geschickt. {n} Besucher wählen noch aus.',
  'selection not sent yet': 'Auswahl noch nicht geschickt',
  '{n} photo selected': '{n} Foto ausgewählt',
  '{n} photos selected': '{n} Fotos ausgewählt',
  'Let them change it again': 'Änderungen wieder erlauben',
  'Shared photos': 'Geteilte Fotos',
  'This gallery has no photos': 'Diese Galerie hat keine Fotos',
  'Select photos in the library or in a project, choose “Share gallery”, and then this gallery.':
    'Markiere Fotos in der Mediathek oder in einem Projekt, wähle „Galerie teilen“ und dann diese Galerie.',
  'To add more, select photos in the library or in a project, choose “Share gallery”, and then this gallery.':
    'Für weitere Fotos markiere sie in der Mediathek oder in einem Projekt, wähle „Galerie teilen“ und dann diese Galerie.',
  'Write to all visitors': 'An alle Besucher schreiben',
  'selected by {chosen}': 'ausgewählt von {chosen}',
  '{best} stars': '{best} Sterne',
  'Not done yet': 'Noch nicht erledigt',
  'Mark as done': 'Als erledigt markieren',

  // One photo
  'Selected by {names}': 'Ausgewählt von {names}',
  '{name}: {stars} of 5 stars': '{name}: {stars} von 5 Sternen',
  'Open the project': 'Projekt öffnen',
  'Use as cover': 'Als Titelbild verwenden',
  'Remove from the gallery': 'Aus der Galerie entfernen',
  'Answer about this photo': 'Zu diesem Foto antworten',
}
