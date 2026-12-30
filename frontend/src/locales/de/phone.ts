import type { Texts } from '../../shared/i18n'

/** Photos that only the phone has, and what waits on it. */
const texts: Texts = {
  'Your projects, ratings and edits stay on this phone. Choosing albums here does not turn on backup. Your existing backup resumes when you return to Cloud.':
    'Deine Projekte, Bewertungen und Bearbeitungen bleiben auf diesem Handy. Wenn du hier Alben auswählst, richtest du keine Sicherung ein. Eine bestehende Sicherung läuft weiter, sobald du zur Cloud zurückkehrst.',
  // features/phone/LibrarySwitch.tsx
  'Photo library': 'Fotobibliothek',
  Cloud: 'Cloud',
  'Open phone photos': 'Handyfotos öffnen',
  'Opening phone photos…': 'Handyfotos werden geöffnet…',
  'Opening the cloud…': 'Cloud wird geöffnet…',
  'Cloud paused': 'Cloud pausiert',
  'Could not save your changes on this phone.':
    'Deine Änderungen konnten nicht auf diesem Handy gespeichert werden.',
  'Could not switch libraries. Try again.':
    'Der Wechsel ist fehlgeschlagen. Versuch es noch einmal.',
  'Save to photos': 'In Fotos sichern',
  'Saved in the Arciva album.': 'Im Album „Arciva“ gespeichert.',
  'Save a copy in the Arciva album on this phone.':
    'Speichere eine Kopie im Album „Arciva“ auf diesem Handy.',
  // pages/Share.tsx
  'The photos are saved in the gallery of this phone, in the album “Shared”. Those that are there already are not saved again.':
    'Die Fotos werden in der Galerie dieses Handys gespeichert, im Album „Shared“. Was dort schon ist, wird nicht noch einmal gespeichert.',
  'Adding the photos to your library…': 'Fotos kommen in die Bibliothek…',
  'They are saved on this phone. The first time, Arciva looks at all photos of the phone, which can take a minute.':
    'Sie sind auf diesem Handy gespeichert. Beim ersten Mal sieht Arciva alle Fotos des Handys durch, das kann eine Minute dauern.',
  // features/phone/PhoneAccess.tsx
  'Choose albums': 'Alben auswählen',
  'Your camera photos appear here automatically. Choose Albums for other folders.':
    'Deine Kamerafotos erscheinen hier automatisch. Weitere Ordner wählst du unter „Alben“ aus.',
  'Arciva shows only the photos that you have selected. New ones do not come by themselves.':
    'Arciva zeigt nur die Fotos, die du ausgewählt hast. Neue kommen nicht von selbst dazu.',
  'Arciva may not see the photos of this phone yet.':
    'Arciva darf die Fotos dieses Handys noch nicht sehen.',
  'Select more or allow all…': 'Mehr auswählen oder alle erlauben…',
  'Allow photos…': 'Fotos erlauben…',
  // features/phone/PhoneAlbums.tsx
  'Change {name}': '{name} ändern',
  'Remove {name}': '{name} entfernen',
  'Add albums': 'Alben hinzufügen',
  'New photos of these albums come by themselves. Photos that are here already stay.':
    'Neue Fotos dieser Alben kommen von selbst dazu. Fotos, die schon hier sind, bleiben.',
  // features/phone/RuleDialog.tsx
  'No project of their own': 'Kein eigenes Projekt',
  'The photos go to the project that Arciva has made for them.':
    'Die Fotos kommen in das Projekt, das Arciva für sie angelegt hat.',

  // features/hub/ImageHubBrowser.tsx
  'Here you can add photos to a project. There you can rate, edit and export them.':
    'Hier kannst du Fotos zu einem Projekt hinzufügen. Dort kannst du sie bewerten, bearbeiten und exportieren.',
  'Photos that only this phone has are not in this list. Only your server can find them like this.':
    'Fotos, die nur dieses Handy hat, fehlen in dieser Liste. So kann nur dein Server suchen.',
  '{n} photo is only on this phone, so it can only be added to a project. Everything else needs your server.':
    '{n} Foto ist nur auf diesem Handy. Du kannst es nur zu einem Projekt hinzufügen, alles andere braucht deinen Server.',
  '{n} photos are only on this phone, so they can only be added to a project. Everything else needs your server.':
    '{n} Fotos sind nur auf diesem Handy. Du kannst sie nur zu einem Projekt hinzufügen, alles andere braucht deinen Server.',
  'Photos that only this phone has are left out here. This needs your server.':
    'Fotos, die nur dieses Handy hat, fehlen hier. Das braucht deinen Server.',

  // features/hub/components/PhotoDetailsDialog.tsx
  'Changing the date, place and texts needs a server.':
    'Um Datum, Ort und Texte zu ändern, braucht es einen Server.',
  'Only this phone has it so far. As soon as your server has it, you can change its date, place and texts.':
    'Bisher hat es nur dieses Handy. Sobald dein Server es hat, kannst du Datum, Ort und Texte ändern.',

  // features/hub/components/PhotoViewer.tsx
  'Add it to a project to rate and edit it.':
    'Füge es zu einem Projekt hinzu, um es zu bewerten und zu bearbeiten.',
  'Only this phone has it so far.': 'Bisher hat es nur dieses Handy.',
  'Only this phone has it so far. Add it to a project to rate and edit it.':
    'Bisher hat es nur dieses Handy. Füge es zu einem Projekt hinzu, um es zu bewerten und zu bearbeiten.',

  // components/FreeSpaceDialog.tsx
  '{value} stays, because your server does not have its stars or edits yet.':
    '{value} bleibt, weil dein Server Sterne oder Bearbeitungen davon noch nicht hat.',
  '{value} stay, because your server does not have their stars or edits yet.':
    '{value} bleiben, weil dein Server Sterne oder Bearbeitungen davon noch nicht hat.',

  // features/phone/PhoneLeftovers.tsx
  'Sent with the next connection to your server.':
    'Kommen mit der nächsten Verbindung zu deinem Server.',
  'Sent as soon as the photos are backed up.': 'Kommen nach, sobald die Fotos gesichert sind.',
  'Their project was deleted. Add the photos to a project again to keep them.':
    'Das Projekt wurde gelöscht. Füge die Fotos wieder zu einem Projekt hinzu, um die Änderungen zu behalten.',
  'The photos were taken out of the project on the server. Add them again to keep them.':
    'Die Fotos wurden auf dem Server aus dem Projekt entfernt. Füge sie wieder hinzu, um die Änderungen zu behalten.',
  'Your server does not accept them.': 'Dein Server nimmt sie nicht an.',
  'Your server is too old for these edits. They stay on this phone until Arciva is updated there.':
    'Dein Server ist zu alt für diese Bearbeitungen. Sie bleiben auf diesem Handy, bis Arciva dort aktualisiert ist.',
  'and {n} more': 'und {n} weitere',
  'Changes that wait': 'Wartende Änderungen',
  'Delete the changes of {n} photo…': 'Änderungen von {n} Foto löschen…',
  'Delete the changes of {n} photos…': 'Änderungen von {n} Fotos löschen…',
  'Your server does not have the stars or edits of {n} photo yet. “Free up space” leaves it on this phone.':
    'Dein Server hat Sterne oder Bearbeitungen von {n} Foto noch nicht. „Speicherplatz freigeben“ lässt es auf diesem Handy.',
  'Your server does not have the stars or edits of {n} photos yet. “Free up space” leaves them on this phone.':
    'Dein Server hat Sterne oder Bearbeitungen von {n} Fotos noch nicht. „Speicherplatz freigeben“ lässt sie auf diesem Handy.',
  'Remove from Arciva': 'Aus Arciva entfernen',
  'Remove from Arciva…': 'Aus Arciva entfernen…',
  'Delete changes': 'Änderungen löschen',
  'The stars and edits of {n} photo that only this phone has are deleted. This cannot be undone.':
    'Sterne und Bearbeitungen von {n} Foto, die nur dieses Handy hat, werden gelöscht. Das lässt sich nicht rückgängig machen.',
  'The stars and edits of {n} photos that only this phone has are deleted. This cannot be undone.':
    'Sterne und Bearbeitungen von {n} Fotos, die nur dieses Handy hat, werden gelöscht. Das lässt sich nicht rückgängig machen.',
  'None of them has stars or edits.': 'Keines davon hat Sterne oder Bearbeitungen.',
  'The gallery of this phone stays as it is.': 'Die Galerie des Handys bleibt, wie sie ist.',
  'The gallery of this phone and your server stay as they are.':
    'Die Galerie dieses Handys und dein Server bleiben, wie sie sind.',
  '{n} of them has stars or edits that only this phone has.':
    '{n} davon hat Sterne oder Bearbeitungen, die nur dieses Handy hat.',
  '{n} of them have stars or edits that only this phone has.':
    '{n} davon haben Sterne oder Bearbeitungen, die nur dieses Handy hat.',
  'Delete their changes…': 'Ihre Änderungen löschen…',
  'Another app has saved {n} photo anew. Its stars and edits in Arciva wait for your answer.':
    'Eine andere App hat {n} Foto neu gespeichert. Seine Sterne und Bearbeitungen in Arciva warten auf deine Antwort.',
  'Another app has saved {n} photos anew. Their stars and edits in Arciva wait for your answer.':
    'Eine andere App hat {n} Fotos neu gespeichert. Ihre Sterne und Bearbeitungen in Arciva warten auf deine Antwort.',
  'Photos that are gone': 'Verschwundene Fotos',
  'Looking…': 'Wird gesucht…',
  'Look again': 'Noch einmal suchen',
  '{n} photo was deleted in Arciva while this phone was connected with a server, so it is not shown here. It is still in the gallery of this phone.':
    '{n} Foto wurde in Arciva gelöscht, als dieses Handy mit einem Server verbunden war. Deshalb steht es hier nicht. In der Galerie dieses Handys ist es noch.',
  '{n} photos were deleted in Arciva while this phone was connected with a server, so they are not shown here. They are still in the gallery of this phone.':
    '{n} Fotos wurden in Arciva gelöscht, als dieses Handy mit einem Server verbunden war. Deshalb stehen sie hier nicht. In der Galerie dieses Handys sind sie noch.',
  '{n} photo is not in the gallery any more. If it comes back, Arciva still knows its stars and edits.':
    '{n} Foto ist nicht mehr in der Galerie. Wenn es zurückkommt, kennt Arciva seine Sterne und Bearbeitungen noch.',
  '{n} photos are not in the gallery any more. If they come back, Arciva still knows their stars and edits.':
    '{n} Fotos sind nicht mehr in der Galerie. Wenn sie zurückkommen, kennt Arciva ihre Sterne und Bearbeitungen noch.',
  '{n} photo is not in the gallery any more, and your server never got it. If it comes back, Arciva still knows its stars and edits.':
    '{n} Foto ist nicht mehr in der Galerie, und dein Server hat es nie bekommen. Kommt es zurück, kennt Arciva seine Sterne und Bearbeitungen noch.',
  '{n} photos are not in the gallery any more, and your server never got them. If they come back, Arciva still knows their stars and edits.':
    '{n} Fotos sind nicht mehr in der Galerie, und dein Server hat sie nie bekommen. Kommen sie zurück, kennt Arciva ihre Sterne und Bearbeitungen noch.',
  'There are too many edits for one file.': 'Für eine Datei sind es zu viele Bearbeitungen.',
  'This is no file with edits of Arciva, or it is broken. Nothing was changed.':
    'Das ist keine Datei mit Bearbeitungen von Arciva, oder sie ist beschädigt. Es wurde nichts geändert.',
  'A newer version of Arciva has saved this file. Update the app to read it.':
    'Eine neuere Version von Arciva hat diese Datei gespeichert. Aktualisiere die App, um sie zu lesen.',
  'This file is broken. Nothing was changed.':
    'Diese Datei ist beschädigt. Es wurde nichts geändert.',
  'This file is too large. Nothing was changed.':
    'Diese Datei ist zu groß. Es wurde nichts geändert.',
  'The library of this phone is not open. Nothing was changed.':
    'Die Bibliothek dieses Handys ist nicht offen. Es wurde nichts geändert.',
  'Before reading a file': 'Vor dem Einlesen einer Datei',
  'There is nothing to save yet.': 'Es gibt noch nichts zu speichern.',
  'Arciva edits': 'Arciva Bearbeitungen',
  'Saved, with what you did with {n} photo.': 'Gespeichert, mit deiner Arbeit an {n} Foto.',
  'Saved, with what you did with {n} photos.': 'Gespeichert, mit deiner Arbeit an {n} Fotos.',
  '{n} photo is left out, because it is not on this phone any more and was never read.':
    '{n} Foto fehlt darin, weil es nicht mehr auf diesem Handy ist und nie gelesen wurde.',
  '{n} photos are left out, because they are not on this phone any more and were never read.':
    '{n} Fotos fehlen darin, weil sie nicht mehr auf diesem Handy sind und nie gelesen wurden.',
  'The file has {n} photo. It was read.': 'Die Datei enthält {n} Foto. Sie wurde eingelesen.',
  'The file has {n} photos. It was read.': 'Die Datei enthält {n} Fotos. Sie wurde eingelesen.',
  '{n} of them is not on this phone. If it comes, it has its stars and edits.':
    '{n} davon ist nicht auf diesem Handy. Kommt es dazu, hat es seine Sterne und Bearbeitungen.',
  '{n} of them are not on this phone. If they come, they have their stars and edits.':
    '{n} davon sind nicht auf diesem Handy. Kommen sie dazu, haben sie ihre Sterne und Bearbeitungen.',
  'The edits of {n} photo need a server and are left out.':
    'Die Bearbeitungen von {n} Foto brauchen einen Server und fehlen.',
  'The edits of {n} photos need a server and are left out.':
    'Die Bearbeitungen von {n} Fotos brauchen einen Server und fehlen.',
  'Projects, stars and edits as a file': 'Projekte, Sterne und Bearbeitungen als Datei',
  'If this phone is lost, so are they. Save them as a file now and then, and keep it somewhere else. The photos themselves are not in it.':
    'Geht dieses Handy verloren, sind sie weg. Speichere sie ab und zu als Datei und bewahre sie woanders auf. Die Fotos selbst sind nicht darin.',
  'Last saved on {date}.': 'Zuletzt gespeichert am {date}.',
  'Not saved yet.': 'Noch nicht gespeichert.',
  'There are newer changes.': 'Es gibt neuere Änderungen.',
  'The file is not encrypted. Whoever has it can read the names of your projects and photos.':
    'Die Datei ist nicht verschlüsselt. Wer sie hat, kann die Namen deiner Projekte und Fotos lesen.',
  'Save as a file…': 'Als Datei speichern…',
  'Reading…': 'Wird eingelesen…',
  'Read a file…': 'Datei einlesen…',
  'Your stars and edits are only on this phone':
    'Deine Sterne und Bearbeitungen sind nur auf diesem Handy',
  'There are new ones since the last file. If the phone is lost, so are they.':
    'Seit der letzten Datei gibt es neue. Geht das Handy verloren, sind sie weg.',
  'If it is lost, so are they. “This phone” can also save them later.':
    'Geht es verloren, sind sie weg. Unter „Dieses Handy“ kannst du sie auch später speichern.',
  'Removed from Arciva': 'Aus Arciva entfernt',
  'Bring back…': 'Zurückholen…',
  'You have removed {n} photo from Arciva. It is still in the gallery of this phone, and Arciva keeps its stars and edits.':
    'Du hast {n} Foto aus Arciva entfernt. Es ist noch in der Galerie dieses Handys, und Arciva behält seine Sterne und Bearbeitungen.',
  'You have removed {n} photos from Arciva. They are still in the gallery of this phone, and Arciva keeps their stars and edits.':
    'Du hast {n} Fotos aus Arciva entfernt. Sie sind noch in der Galerie dieses Handys, und Arciva behält ihre Sterne und Bearbeitungen.',
  'Bring photos back': 'Fotos zurückholen',
  'Bring back {n} photo': '{n} Foto zurückholen',
  'Bring back {n} photos': '{n} Fotos zurückholen',
  'They appear in the library and in their projects again, with stars and edits.':
    'Sie erscheinen wieder in der Bibliothek und in ihren Projekten, mit Sternen und Bearbeitungen.',
  'Where from': 'Woraus',
  'Only from Arciva': 'Nur aus Arciva',
  'The photos stay in the gallery. Under “This phone”, you can bring them back with their stars and edits.':
    'Die Fotos bleiben in der Galerie. Unter „Dieses Handy“ kannst du sie mit Sternen und Bearbeitungen zurückholen.',
  'Also from this phone': 'Auch von diesem Handy',
  'Only from Android 11, because older versions have no trash. Delete them in the gallery app instead.':
    'Erst ab Android 11, denn ältere Versionen haben keinen Papierkorb. Lösche sie stattdessen in der Galerie-App.',
  'The photos go to the trash of this phone. Android asks you once more.':
    'Die Fotos kommen in den Papierkorb dieses Handys. Android fragt dich noch einmal.',
  'Delete from this phone…': 'Von diesem Handy löschen…',
  'This may be the only copy, because no server has it. Android empties its trash by itself after some time. If you restore a photo in the gallery app before, its stars and edits are there again.':
    'Das ist vielleicht die einzige Kopie, denn kein Server hat sie. Android leert seinen Papierkorb nach einiger Zeit von selbst. Stellst du ein Foto vorher in der Galerie-App wieder her, sind seine Sterne und Bearbeitungen wieder da.',
  '{n} photo is removed from Arciva. It is still in the gallery.':
    '{n} Foto ist aus Arciva entfernt. Es ist noch in der Galerie.',
  '{n} photos are removed from Arciva. They are still in the gallery.':
    '{n} Fotos sind aus Arciva entfernt. Sie sind noch in der Galerie.',
  '{n} photo is in the trash of this phone.': '{n} Foto liegt im Papierkorb dieses Handys.',
  '{n} photos are in the trash of this phone.': '{n} Fotos liegen im Papierkorb dieses Handys.',
  '{n} photo stays, because Android does not let Arciva delete it, or because it has just changed.':
    '{n} Foto bleibt, weil Android es Arciva nicht löschen lässt oder weil es sich gerade geändert hat.',
  '{n} photos stay, because Android does not let Arciva delete them, or because they have just changed.':
    '{n} Fotos bleiben, weil Android sie Arciva nicht löschen lässt oder weil sie sich gerade geändert haben.',
  'In the trash of Arciva': 'Im Papierkorb von Arciva',
  'Open the trash': 'Papierkorb öffnen',
  '{n} photo of this phone is in the trash of your server, so it is not backed up. Restore it there to have it again.':
    '{n} Foto dieses Handys liegt im Papierkorb deines Servers und wird deshalb nicht gesichert. Stelle es dort wieder her, wenn du es behalten möchtest.',
  '{n} photos of this phone are in the trash of your server, so they are not backed up. Restore them there to have them again.':
    '{n} Fotos dieses Handys liegen im Papierkorb deines Servers und werden deshalb nicht gesichert. Stelle sie dort wieder her, wenn du sie behalten möchtest.',
  'Deleted in Arciva': 'In Arciva gelöscht',
  '{n} photo of this phone was deleted in Arciva, so it is not backed up again. To have it back, open a project and choose it under “Import photos”.':
    '{n} Foto dieses Handys wurde in Arciva gelöscht und wird deshalb nicht noch einmal gesichert. Um es zurückzuholen, öffne ein Projekt und wähle es unter „Fotos importieren“ aus.',
  '{n} photos of this phone were deleted in Arciva, so they are not backed up again. To have one back, open a project and choose it under “Import photos”.':
    '{n} Fotos dieses Handys wurden in Arciva gelöscht und werden deshalb nicht noch einmal gesichert. Um eines zurückzuholen, öffne ein Projekt und wähle es unter „Fotos importieren“ aus.',
  'Take over…': 'Übernehmen…',
  'Arciva has {n} photo from the time with another server. It is locked.':
    'Arciva hat {n} Foto aus der Zeit mit einem anderen Server. Es ist gesperrt.',
  'Arciva has {n} photos from the time with another server. They are locked.':
    'Arciva hat {n} Fotos aus der Zeit mit einem anderen Server. Sie sind gesperrt.',
  'Arciva has {n} photo from the time without an account. Nothing of it goes to the server.':
    'Arciva hat {n} Foto aus der Zeit ohne Konto. Nichts davon geht an den Server.',
  'Arciva has {n} photos from the time without an account. Nothing of them goes to the server.':
    'Arciva hat {n} Fotos aus der Zeit ohne Konto. Nichts davon geht an den Server.',

  // features/phone/OtherLibraryDialog.tsx
  'Photos of another server': 'Fotos eines anderen Servers',
  'Keep apart': 'Getrennt lassen',
  'Begin empty': 'Leer beginnen',
  'Taking over…': 'Wird übernommen…',
  'Take over': 'Übernehmen',
  'Arciva on this phone was connected with another server.':
    'Arciva auf diesem Handy war mit einem anderen Server verbunden.',
  'Arciva on this phone was used without an account.':
    'Arciva auf diesem Handy wurde ohne Konto benutzt.',
  'Projects, stars and edits belong to {email} from now on, and go to this server with the photos that are backed up.':
    'Projekte, Sterne und Bearbeitungen gehören ab jetzt zu {email} und kommen mit den gesicherten Fotos auf diesen Server.',
  'Nothing of it goes to the server, and nothing is deleted. You can still take it over under “This phone”.':
    'Nichts davon geht an den Server, und nichts wird gelöscht. Unter „Dieses Handy“ kannst du es später noch übernehmen.',
  '{n} photo of that time has stars or edits.':
    '{n} Foto aus dieser Zeit hat Sterne oder Bearbeitungen.',
  '{n} photos of that time have stars or edits.':
    '{n} Fotos aus dieser Zeit haben Sterne oder Bearbeitungen.',
  'Projects, stars and edits are copied, and go to this server with the photos.':
    'Projekte, Sterne und Bearbeitungen werden kopiert und kommen mit den Fotos auf diesen Server.',
  'They stay locked on this phone. You can still take them over under “This phone”.':
    'Sie bleiben gesperrt auf diesem Handy. Unter „Dieses Handy“ kannst du sie später noch übernehmen.',

  // features/phone/OtherLogin.tsx
  'Take over photos of another login…': 'Fotos einer anderen Anmeldung übernehmen…',
  'Photos of another login': 'Fotos einer anderen Anmeldung',
  'Did you use Arciva on this phone with another email before you changed the server? Enter it to take over the projects, stars and edits of that time.':
    'Hast du Arciva auf diesem Handy vor dem Wechsel des Servers mit einer anderen E-Mail benutzt? Gib sie ein, um die Projekte, Sterne und Bearbeitungen aus dieser Zeit zu übernehmen.',
  'Email of the other login': 'E-Mail der anderen Anmeldung',
  'This login had photos with several servers. Which ones?':
    'Mit dieser Anmeldung gab es Fotos bei mehreren Servern. Welche?',
  '{n} with stars or edits': '{n} mit Sternen oder Bearbeitungen',
  'There is nothing to take over for this email.': 'Für diese E-Mail gibt es nichts zu übernehmen.',

  // features/phone/ReplacedDialog.tsx
  'Changed by another app': 'Von einer anderen App geändert',
  'Delete edits': 'Bearbeitungen löschen',
  'Another app has saved a photo anew that you had rated or edited in Arciva. Shall the new picture get its stars, edits and projects?':
    'Eine andere App hat ein Foto neu gespeichert, das du in Arciva bewertet oder bearbeitet hattest. Soll das neue Bild seine Sterne, Bearbeitungen und Projekte bekommen?',
  'Another app has saved {n} photos anew that you had rated or edited in Arciva. Shall the new pictures get their stars, edits and projects?':
    'Eine andere App hat {n} Fotos neu gespeichert, die du in Arciva bewertet oder bearbeitet hattest. Sollen die neuen Bilder ihre Sterne, Bearbeitungen und Projekte bekommen?',
  'Stars and edits of before are gone for good. This cannot be undone.':
    'Sterne und Bearbeitungen von vorher sind endgültig weg. Das lässt sich nicht rückgängig machen.',
  'A crop may not fit any more. The photo in the gallery stays as it is.':
    'Ein Zuschnitt passt vielleicht nicht mehr. Das Foto in der Galerie bleibt, wie es ist.',

  // features/phone/PhoneQuestions.tsx
  'Decide…': 'Entscheiden…',
  'This phone has photos of another server': 'Dieses Handy hat Fotos eines anderen Servers',
  'This phone has projects without an account': 'Dieses Handy hat Projekte ohne Konto',
  'Nothing of them goes to the server until you decide.':
    'Bis du entscheidest, geht nichts davon an den Server.',
  'Take over their projects, stars and edits, or begin empty.':
    'Übernimm ihre Projekte, Sterne und Bearbeitungen, oder beginne leer.',
  'Another app has changed a photo': 'Eine andere App hat ein Foto geändert',
  'Another app has changed {n} photos': 'Eine andere App hat {n} Fotos geändert',
  'What happens with the edits in Arciva?': 'Was passiert mit den Bearbeitungen in Arciva?',

  // features/phone/PhoneNotes.tsx
  '{n} photo is left out, because only this phone has it so far.':
    '{n} Foto fehlt hier, weil es bisher nur dieses Handy hat.',
  '{n} photos are left out, because only this phone has them so far.':
    '{n} Fotos fehlen hier, weil sie bisher nur dieses Handy hat.',
  'Only this phone has it so far. Auto, turning and object recognition follow when your server has it.':
    'Bisher hat es nur dieses Handy. Auto, Drehen und Objekterkennung gibt es, sobald dein Server es hat.',

  'Auto, turning and object recognition need a server.':
    'Auto, Drehen und Objekterkennung brauchen einen Server.',

  // features/workspace/ExportDialog.tsx
  'This phone makes JPEG files with your edits: from its own photos with up to {DEVICE_MEGAPIXELS} megapixels, from all others with up to {DEVICE_EDGE} pixels. Videos, watermarks and contact sheets need a server.':
    'Dieses Handy erstellt JPEG-Dateien mit deinen Bearbeitungen: von seinen eigenen Fotos mit bis zu {DEVICE_MEGAPIXELS} Megapixeln, von allen anderen mit bis zu {DEVICE_EDGE} Pixeln. Videos, Wasserzeichen und Kontaktabzüge brauchen einen Server.',
  '{n} photo is only on this phone, so the phone makes the files itself: JPEG with your edits, from its own photos with up to {DEVICE_MEGAPIXELS} megapixels, from all others with up to {DEVICE_EDGE} pixels. Videos, watermarks and contact sheets need the server.':
    '{n} Foto ist nur auf diesem Handy. Deshalb erstellt das Handy die Dateien selbst: JPEG mit deinen Bearbeitungen, von seinen eigenen Fotos mit bis zu {DEVICE_MEGAPIXELS} Megapixeln, von allen anderen mit bis zu {DEVICE_EDGE} Pixeln. Videos, Wasserzeichen und Kontaktabzüge brauchen den Server.',
  '{n} photos are only on this phone, so the phone makes the files itself: JPEG with your edits, from its own photos with up to {DEVICE_MEGAPIXELS} megapixels, from all others with up to {DEVICE_EDGE} pixels. Videos, watermarks and contact sheets need the server.':
    '{n} Fotos sind nur auf diesem Handy. Deshalb erstellt das Handy die Dateien selbst: JPEG mit deinen Bearbeitungen, von seinen eigenen Fotos mit bis zu {DEVICE_MEGAPIXELS} Megapixeln, von allen anderen mit bis zu {DEVICE_EDGE} Pixeln. Videos, Wasserzeichen und Kontaktabzüge brauchen den Server.',

  // features/workspace/ProjectWorkspace.tsx
  'Masks and retouching were left out for photos that only this phone has.':
    'Masken und Retusche fehlen bei Fotos, die nur dieses Handy hat.',
  'Editing photos that only this phone has needs Android 10 or later. You can edit it as soon as your server has it.':
    'Um Fotos zu bearbeiten, die nur dieses Handy hat, braucht es Android 10 oder neuer. Du kannst es bearbeiten, sobald dein Server es hat.',
  'Editing photos needs Android 10 or later.':
    'Um Fotos zu bearbeiten, braucht es Android 10 oder neuer.',
  'Developing film needs a server.': 'Um Film zu entwickeln, braucht es einen Server.',
  'Your server develops film. It can do so as soon as it has this photo.':
    'Film entwickelt dein Server. Das geht, sobald er dieses Foto hat.',

  // features/workspace/components/InspectorPanel.tsx
  'Videos of the phone can be rated, and the gallery plays them.':
    'Videos des Handys kannst du bewerten, und die Galerie spielt sie ab.',

  // features/workspace/components/Views.tsx
  'only on this phone': 'nur auf diesem Handy',

  // features/phone/rawText.ts
  'This is the picture inside the RAW file. Developing the file itself needs a server.':
    'Das ist das Bild in der RAW-Datei. Um die Datei selbst zu entwickeln, braucht es einen Server.',
  'This is the picture inside the RAW file, with only {width} × {height} pixels. Developing the file itself needs a server.':
    'Das ist das Bild in der RAW-Datei, mit nur {width} × {height} Pixeln. Um die Datei selbst zu entwickeln, braucht es einen Server.',
  'This is the picture inside the RAW file. Your server develops the file itself.':
    'Das ist das Bild in der RAW-Datei. Die Datei selbst entwickelt dein Server.',
  'This is the picture inside the RAW file, with only {width} × {height} pixels. Your server develops the file itself.':
    'Das ist das Bild in der RAW-Datei, mit nur {width} × {height} Pixeln. Die Datei selbst entwickelt dein Server.',

  // shared/components/VideoPlayer.tsx
  'Play in the gallery': 'In der Galerie abspielen',
  'Load the video': 'Video laden',

  // shared/phone.ts
  'The gallery of this phone does not have it any more.':
    'Die Galerie dieses Handys hat es nicht mehr.',

  // components/BlurredPhoto.tsx
  'Not on this phone': 'Nicht auf diesem Handy',

  // components/ProjectTile.tsx
  'on this phone': 'auf diesem Handy',
  '{n} on this phone': '{n} auf diesem Handy',

  // features/phone/MissingPicture.tsx
  'The picture could not be loaded.': 'Das Bild konnte nicht geladen werden.',
  'This photo is not on this phone.': 'Dieses Foto ist nicht auf diesem Handy.',
  'The photos load by themselves as soon as the server can be reached.':
    'Die Fotos laden von selbst, sobald der Server erreichbar ist.',
  'This is a smaller picture. To judge and edit the photo, load the large one.':
    'Das ist ein kleineres Bild. Um das Foto zu beurteilen und zu bearbeiten, lade das große.',
  'This is a smaller picture. The large one is not on this phone.':
    'Das ist ein kleineres Bild. Das große ist nicht auf diesem Handy.',
  'Load this photo · about {size}': 'Dieses Foto laden · etwa {size}',
  'Large picture · about {size}': 'Großes Bild · etwa {size}',

  // features/phone/MobileDataCard.tsx
  'Changes wait until the next Wi-Fi.': 'Änderungen warten bis zum nächsten WLAN.',
  'Changes and lists': 'Änderungen und Listen',
  'A few kilobytes. Pictures only if you ask for them.':
    'Ein paar Kilobyte. Bilder nur, wenn du sie haben willst.',
  'Also pictures, up to an amount': 'Auch Bilder, bis zu einer Menge',
  'Then only changes and lists until the next month.':
    'Danach bis zum nächsten Monat nur Änderungen und Listen.',
  Everything: 'Alles',
  'As with Wi-Fi.': 'Wie im WLAN.',
  'With mobile data': 'Mit mobilen Daten',
  'Megabytes a month': 'Megabyte im Monat',
  'Used this month: {used} of {limit}': 'Diesen Monat verbraucht: {used} von {limit}',
  'Used this month: {used}': 'Diesen Monat verbraucht: {used}',
  'Pictures {pictures}, backup {uploads}. Your provider may count differently.':
    'Bilder {pictures}, Sicherung {uploads}. Dein Anbieter zählt vielleicht anders.',
  'The Data Saver of Android is on. Pictures wait, whatever you choose here.':
    'Der Datensparmodus von Android ist an. Bilder warten, egal was du hier wählst.',
  'Mobile data is allowed until {time}.': 'Mobile Daten sind bis {time} erlaubt.',
  'Mobile data is allowed for the open project.':
    'Mobile Daten sind für das offene Projekt erlaubt.',

  // features/phone/MobileDataQuestion.tsx
  'Use mobile data?': 'Mobile Daten verwenden?',
  'Use mobile data': 'Mobile Daten verwenden',
  'This needs about {size} of mobile data.': 'Das braucht etwa {size} mobile Daten.',
  'This needs mobile data. How much is not known.':
    'Das braucht mobile Daten. Wie viel, ist nicht bekannt.',

  'No mobile data': 'Keine mobilen Daten',
  'You have chosen to use no mobile data, so this waits for Wi-Fi. You can change that in the settings, under “This phone”.':
    'Du hast gewählt, keine mobilen Daten zu verwenden. Deshalb geht das erst wieder im WLAN. Ändern kannst du das in den Einstellungen unter „Dieses Handy“.',

  // shared/mobileData.ts
  'Nothing was sent or loaded, because it would use mobile data.':
    'Es wurde nichts gesendet oder geladen, weil es mobile Daten gebraucht hätte.',

  // features/hub/importProgress.ts, pages/Share.tsx
  '{value} The photos wait for Wi-Fi and then go on by themselves.':
    '{value} Die Fotos warten auf WLAN und gehen dann von selbst weiter.',
  'The import waits for Wi-Fi': 'Der Import wartet auf WLAN',

  // features/hub/components/CardStatus.tsx
  'This phone is on mobile data. The photos wait for Wi-Fi and then go on by themselves.':
    'Dieses Handy ist im Mobilfunk. Die Fotos warten auf WLAN und gehen dann von selbst weiter.',
  'The mobile data of this month is used up. The photos wait for Wi-Fi and then go on by themselves.':
    'Die mobilen Daten für diesen Monat sind verbraucht. Die Fotos warten auf WLAN und gehen dann von selbst weiter.',
  'You have chosen to use no mobile data. The photos wait for Wi-Fi and then go on by themselves.':
    'Du hast gewählt, keine mobilen Daten zu verwenden. Die Fotos warten auf WLAN und gehen dann von selbst weiter.',

  // features/creations/FilmPreview.tsx
  'Load videos and music': 'Videos und Musik laden',

  // features/phone/SavingRow.tsx
  'This phone has too little space left to keep more pictures.':
    'Auf diesem Handy ist zu wenig Platz, um weitere Bilder zu behalten.',
  'Pictures that are not on this phone': 'Bilder, die nicht auf diesem Handy sind',
  '{n} photo here has no picture on this phone.': '{n} Foto hier hat kein Bild auf diesem Handy.',
  '{n} photos here have no picture on this phone.':
    '{n} Fotos hier haben kein Bild auf diesem Handy.',
  'With a picture on this phone': 'Mit Bild auf diesem Handy',
  '{n} picture could not be loaded.': '{n} Bild konnte nicht geladen werden.',
  '{n} pictures could not be loaded.': '{n} Bilder konnten nicht geladen werden.',
  'Load these {n} · about {size}': 'Diese {n} laden · etwa {size}',
  'Allow for this project': 'Für dieses Projekt erlauben',
  'Allow for 15 minutes': '15 Minuten erlauben',

  // features/phone/whyHeldBack.ts
  'The mobile data of this month is used up.':
    'Die mobilen Daten für diesen Monat sind verbraucht.',
  'The Data Saver of Android is on.': 'Der Datensparmodus von Android ist an.',
  'You have chosen to use no mobile data.': 'Du hast gewählt, keine mobilen Daten zu verwenden.',
  'It may be more than what you want to use.': 'Es ist vielleicht mehr, als du verbrauchen willst.',
  'This phone is on mobile data.': 'Dieses Handy ist im Mobilfunk.',
  'Pictures are not loaded with mobile data.': 'Bilder werden mit mobilen Daten nicht geladen.',

  // pages/ThisPhone.tsx
  'Arciva is still reading the gallery of this phone. Your photos will appear here.':
    'Arciva liest noch die Galerie dieses Handys. Deine Fotos erscheinen hier.',
  'You use Arciva without a server. Arciva sends nothing from this phone, and there is no backup: your ratings, projects and edits are only here.':
    'Du nutzt Arciva ohne Server. Arciva sendet nichts von diesem Handy, und es gibt keine Sicherung: Deine Bewertungen, Projekte und Bearbeitungen sind nur hier.',

  // features/workspace/components/TopBar.tsx
  'Keep small on this phone, to look at': 'Klein auf diesem Handy behalten, zum Ansehen',

  // features/workspace/useKeptProject.ts
  'The project is loaded onto this phone with the next Wi-Fi.':
    'Das Projekt wird mit dem nächsten WLAN auf dieses Handy geladen.',
  'Remove from this phone (waits for Wi-Fi)': 'Von diesem Handy entfernen (wartet auf WLAN)',

  // shared/library/answer.ts
  'Without a server, only the edits or a look at full strength can be saved, not both.':
    'Ohne Server kannst du nur die Bearbeitung oder einen Look mit voller Stärke speichern, nicht beides.',
}

export default texts
