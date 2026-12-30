import type { Texts } from '../../shared/i18n'

/** The AI for photos of a phone, and what it suggests to delete. */
const texts: Texts = {
  // features/ai/ConsentChoice.tsx
  'May the AI look at photos of your phone?': 'Darf die KI Fotos von deinem Handy ansehen?',
  'The AI can describe and rate the photos of your phone, and suggest which ones you could delete. A small version of each photo is then sent to {company} and counts towards your plan.':
    'Die KI kann die Fotos deines Handys beschreiben und bewerten und vorschlagen, welche du löschen könntest. Eine kleine Version jedes Fotos geht dann an {company} und zählt zu deinem Abo.',
  'Loading the groups…': 'Gruppen werden geladen…',
  'Nothing has changed, the AI may see as much as before. Please try again.':
    'Nichts wurde geändert, die KI darf so viel sehen wie vorher. Bitte versuche es noch einmal.',
  'Photos of the phone and their descriptions stay on your server. If you ask the assistant for photos, it still sees file names, dates, camera, size, your stars and projects.':
    'Fotos vom Handy und ihre Beschreibungen bleiben auf deinem Server. Wenn du den Assistenten nach Fotos fragst, sieht er weiterhin Dateinamen, Datum, Kamera, Größe, deine Sterne und Projekte.',
  'Yes, without screenshots and documents': 'Ja, ohne Screenshots und Dokumente',
  'They can show accounts, chats and codes. Arciva finds them on your server.':
    'Sie können Konten, Chats und Codes zeigen. Arciva erkennt sie auf deinem Server.',
  'Yes, all': 'Ja, alle',
  'Also screenshots and documents.': 'Auch Screenshots und Dokumente.',

  // features/ai/PhoneConsent.tsx
  'Arciva cannot recognize documents yet. Photos wait until you turn on “Find animals and things”, or choose “Yes, all”.':
    'Arciva kann Dokumente noch nicht erkennen. Fotos warten, bis du „Tiere und Dinge finden“ einschaltest oder „Ja, alle“ wählst.',
  'New photos of the phone are analyzed from now on. Those from before are only sent if you choose “Analyze … from before”.':
    'Neue Fotos vom Handy werden ab jetzt analysiert. Frühere werden nur gesendet, wenn du „… nachträglich analysieren“ wählst.',
  'New photos of the phone are analyzed from now on.':
    'Neue Fotos vom Handy werden ab jetzt analysiert.',

  // features/phone/PhoneAiQuestion.tsx
  'AI for photos of the phone': 'KI für Fotos vom Handy',
  'The rule is saved, and the backup works in any case.':
    'Die Regel ist gespeichert, und die Sicherung läuft in jedem Fall.',
  'The backup works in any case.': 'Die Sicherung läuft in jedem Fall.',
  'Your answer has not arrived, and the AI may be allowed to see the photos. Please try again.':
    'Deine Antwort ist nicht angekommen, und die KI darf die Fotos vielleicht sehen. Bitte versuche es noch einmal.',
  'You can change this at any time in the settings, under AI.':
    'Du kannst das jederzeit in den Einstellungen unter „KI“ ändern.',

  // features/ai/discard.tsx
  'AI suggests to delete it': 'KI schlägt vor, es zu löschen',
  'Arciva does not suggest to delete it any more.': 'Arciva schlägt nicht mehr vor, es zu löschen.',
  'Probably taken by accident': 'Wohl aus Versehen aufgenommen',
  'Probably out of date': 'Wohl veraltet',
  'Was only needed for a short time': 'Wurde nur kurz gebraucht',
  'Nothing of your own in it': 'Nichts Eigenes darauf',
  'You will hardly miss it': 'Du wirst es kaum vermissen',

  // shared/hooks/useKeepPhotos.ts
  '{count} kept. The AI does not suggest to delete them any more.':
    '{count} behalten. Die KI schlägt nicht mehr vor, sie zu löschen.',
  'Keep photos': 'Fotos behalten',
  'The suggestions are back.': 'Die Vorschläge sind wieder da.',

  // features/hub, features/workspace
  'Suggested to delete': 'Zum Löschen vorgeschlagen',
  ', suggested to delete': ', zum Löschen vorgeschlagen',
  'Phone photos that the AI suggests to delete': 'Handyfotos, die die KI zum Löschen vorschlägt',
  'Reject. AI suggests to delete it': 'Aussortieren. KI schlägt vor, es zu löschen',

  // features/hub/components/OneByOne.tsx
  'One by one: {title}': 'Einzeln: {title}',
  '{count} kept': '{count} behalten',
  '{count} in the trash': '{count} im Papierkorb',
  '{n} photo left': 'Noch {n} Foto',
  '{n} photos left': 'Noch {n} Fotos',
  'That was the last photo': 'Das war das letzte Foto',
  'Move to trash (Down)': 'In den Papierkorb (Pfeil nach unten)',
  'Keep (Up)': 'Behalten (Pfeil nach oben)',
  'Swipe up to keep the photo, and down to move it to the trash.':
    'Wische nach oben, um das Foto zu behalten, und nach unten für den Papierkorb.',

  // features/hub/useOneByOne.ts
  'The photo is back, as this did not work. {reason}':
    'Das Foto ist wieder da, weil das nicht geklappt hat. {reason}',
  'This could not be undone. {reason}': 'Das konnte nicht rückgängig gemacht werden. {reason}',

  // features/phone/SortOutLink.tsx, features/ai/UnknownOrigin.tsx
  'It is not known whether {count} are from your phone.':
    'Bei {count} ist nicht bekannt, ob sie von deinem Handy sind.',
  'The AI does not look at them until you say so.':
    'Die KI sieht sie sich nicht an, bis du es sagst.',
  '{count} from your phone in Arciva, {size}.': '{count} von deinem Handy in Arciva, {size}.',
  'The AI suggests to delete {count}.': 'Die KI schlägt vor, {count} zu löschen.',

  // pages/SortOut.tsx
  'Sort out phone photos': 'Handyfotos aussortieren',
  Screenshots: 'Screenshots',
  Documents: 'Dokumente',
  'Notes ¦ kind': 'Notizen',
  'Received pictures': 'Empfangene Bilder',
  'Phone photos that you will hardly miss, in the opinion of the AI.':
    'Handyfotos, die du nach Meinung der KI kaum vermissen wirst.',
  'Look closely: a photo may be the only copy.':
    'Schau genau hin: Ein Foto kann die einzige Kopie sein.',
  'Show all': 'Alle zeigen',
  'Show all: {title}': 'Alle zeigen: {title}',
  'One by one': 'Einzeln',
  'Unknown origin': 'Unbekannte Herkunft',
  'Arciva cannot tell whether these photos are from your phone. They came with an earlier version of the app, or a restored backup did not know them. Select those from your phone and all others, and say so under “More”. Until then, the AI does not look at them.':
    'Arciva weiß nicht, ob diese Fotos von deinem Handy sind. Sie kamen mit einer früheren Version der App, oder eine wiederhergestellte Sicherung kannte sie nicht. Wähle die von deinem Handy und die übrigen aus, und gib das unter „Mehr“ an. Bis dahin sieht die KI sie sich nicht an.',
  'Several shots of a scene': 'Mehrere Aufnahmen einer Szene',
  'Arciva suggests the best one of each group. This needs no AI.':
    'Arciva schlägt das beste jeder Gruppe vor. Das braucht keine KI.',
  '{size} from your phone. Nothing is deleted until you move it to the trash.':
    '{size} von deinem Handy. Nichts wird gelöscht, bis du es in den Papierkorb legst.',
  'Your server is older than this page': 'Dein Server ist älter als diese Seite',
  'Update Arciva on the server to sort out the photos of your phone here.':
    'Aktualisiere Arciva auf dem Server, um die Fotos deines Handys hier auszusortieren.',
  'No photos of a phone yet': 'Noch keine Fotos von einem Handy',
  'Photos that the backup of the app sends appear here in groups.':
    'Fotos, die die Sicherung der App sendet, erscheinen hier in Gruppen.',

  // shared/shortcuts.ts
  'Sort out one by one': 'Einzeln aussortieren',
  'Up arrow': 'Pfeil nach oben',
  'Down arrow': 'Pfeil nach unten',
  'Keep the photo': 'Foto behalten',
  'Take back the last decision': 'Letzte Entscheidung zurücknehmen',
}

export default texts
