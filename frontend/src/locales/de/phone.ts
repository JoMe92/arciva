import type { Texts } from '../../shared/i18n'

/** Photos that only the phone has, and what waits on it. */
const texts: Texts = {
  // features/hub/ImageHubBrowser.tsx
  'Photos that only this phone has are not in this list. Only your server can find them like this.':
    'Fotos, die nur dieses Handy hat, fehlen in dieser Liste. So kann nur dein Server suchen.',
  '{n} photo is only on this phone, so it can only be added to a project. Everything else needs your server.':
    '{n} Foto ist nur auf diesem Handy. Du kannst es nur zu einem Projekt hinzufügen, alles andere braucht deinen Server.',
  '{n} photos are only on this phone, so they can only be added to a project. Everything else needs your server.':
    '{n} Fotos sind nur auf diesem Handy. Du kannst sie nur zu einem Projekt hinzufügen, alles andere braucht deinen Server.',

  // features/hub/components/PhotoDetailsDialog.tsx
  'Only this phone has it so far. As soon as your server has it, you can change its date, place and texts.':
    'Bisher hat es nur dieses Handy. Sobald dein Server es hat, kannst du Datum, Ort und Texte ändern.',

  // features/hub/components/PhotoViewer.tsx
  'Only this phone has it so far.': 'Bisher hat es nur dieses Handy.',
  'Only this phone has it so far. Add it to a project to rate and edit it.':
    'Bisher hat es nur dieses Handy. Füge es zu einem Projekt hinzu, um es zu bewerten und zu bearbeiten.',

  // features/phone/rawText.ts
  'This is the picture inside the RAW file. Your server develops the file itself.':
    'Das ist das Bild in der RAW-Datei. Die Datei selbst entwickelt dein Server.',
  'This is the picture inside the RAW file, with only {width} × {height} pixels. Your server develops the file itself.':
    'Das ist das Bild in der RAW-Datei, mit nur {width} × {height} Pixeln. Die Datei selbst entwickelt dein Server.',

  // shared/components/VideoPlayer.tsx
  'Play in the gallery': 'In der Galerie abspielen',

  // shared/phone.ts
  'The gallery of this phone does not have it any more.':
    'Die Galerie dieses Handys hat es nicht mehr.',
}

export default texts
