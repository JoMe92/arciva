import { t } from '../../shared/i18n'
export type OtherApp = {
  id: string
  name: string
  /** What the server calls it. */
  app: string
  /** The end of the names of its catalogs, if the server can read them. */
  catalog?: string
  /** What the user does there first. */
  steps: string[]
  /** What comes along. */
  brings: string
}

export const OTHER_APPS: OtherApp[] = [
  {
    id: 'lightroom-classic',
    name: 'Lightroom Classic',
    app: 'lightroom',
    catalog: '.lrcat',
    steps: [
      t('Close Lightroom Classic, so that the catalog is complete.'),
      t(
        'Choose the catalog. Its name ends with .lrcat, and it is usually in the folder “Lightroom” of your pictures.'
      ),
      t('Choose the folder with your photos.'),
    ],
    brings: t(
      'Ratings, flags, color labels, keywords, captions, collections, virtual copies and edits.'
    ),
  },
  {
    id: 'lightroom',
    name: t('Lightroom (cloud, mobile)'),
    app: 'lightroom',
    steps: [
      t('Open Lightroom on a computer. The app for phones cannot export everything at once.'),
      t(
        'Select all photos of an album and export them as “Original + Settings”, each album into a folder of its own.'
      ),
      t('Choose the folder with these folders.'),
    ],
    brings: t('Ratings, keywords and edits. Each folder can become a project.'),
  },
  {
    id: 'capture-one',
    name: 'Capture One',
    app: 'capture-one',
    catalog: '.cocatalogdb',
    steps: [
      t('Close Capture One, so that the catalog is complete.'),
      t(
        'Choose the catalog. The file ends with .cocatalogdb and is in the folder of the catalog. On a Mac, drag the whole catalog here.'
      ),
      t('Choose the folder with your photos, unless they are inside the catalog.'),
    ],
    brings: t(
      'Ratings, color tags, keywords, descriptions, albums, variants, exposure, white balance, curves and crop.'
    ),
  },
  {
    id: 'apple-photos',
    name: 'Apple Photos',
    app: 'apple-photos',
    steps: [
      t('Select your photos on a Mac and choose File, Export, Export Unmodified Original.'),
      t(
        'Switch on “Export IPTC as XMP”, so that titles and keywords come along. Export each album into a folder of its own.'
      ),
      t('Choose the folder with the exported photos.'),
    ],
    brings: t(
      'Keywords and captions. Photos that you edited there arrive as they were taken. Export the edited versions as well if you need them.'
    ),
  },
  {
    id: 'google-photos',
    name: 'Google Photos',
    app: 'google-photos',
    steps: [
      t('Request your photos at takeout.google.com and download them.'),
      t('Unpack all ZIP files into the same folder.'),
      t('Choose the folder “Google Photos” in it.'),
    ],
    brings: t('Albums, descriptions, people as keywords, and favorites as picked photos.'),
  },
  {
    id: 'darktable',
    name: 'darktable',
    app: 'darktable',
    steps: [
      t('Nothing to prepare: darktable writes an XMP file next to each photo.'),
      t('Choose the folder with your photos.'),
    ],
    brings: t('Ratings, color labels and tags. Edits stay behind.'),
  },
  {
    id: 'luminar',
    name: 'Luminar',
    app: 'luminar',
    steps: [
      t(
        'Export the photos you edited as JPEG or TIFF, because no other app can read edits of Luminar.'
      ),
      t('Choose the folder with your photos, with originals and exports.'),
    ],
    brings: t('Photos and folders, and edits as finished photos.'),
  },
  {
    id: 'dxo',
    name: 'DxO PhotoLab',
    app: 'dxo',
    steps: [
      t(
        'Write ratings and keywords into the files or XMP files, with the metadata commands of PhotoLab.'
      ),
      t(
        'Export the photos you edited as JPEG or TIFF, because no other app can read edits of DxO.'
      ),
      t('Choose the folder with your photos.'),
    ],
    brings: t('Ratings, color labels and keywords, and edits as finished photos.'),
  },
  {
    id: 'on1',
    name: 'ON1 Photo RAW',
    app: 'on1',
    steps: [
      t('Let ON1 save its metadata in XMP files, which its settings offer.'),
      t(
        'Export the photos you edited as JPEG or TIFF, because no other app can read edits of ON1.'
      ),
      t('Choose the folder with your photos.'),
    ],
    brings: t('Ratings, color labels and keywords, and edits as finished photos.'),
  },
  {
    id: 'other',
    name: t('Another app'),
    app: 'other',
    steps: [
      t('Let the app write ratings and keywords into the photos or into XMP files, if it can.'),
      t('Choose the folder with your photos.'),
    ],
    brings: t('What is in the photos and in XMP files next to them.'),
  },
]

const LEFT: Record<string, string> = {
  masks: t('Masks and local adjustments'),
  retouching: t('Retouching'),
  perspective: t('Corrected perspective'),
  negative_dehaze: t('Added haze'),
  unreadable: t('Edits that could not be read'),
  smart_albums: t('Smart collections'),
  videos: t('Videos'),
}

export const leftLabel = (key: string) => LEFT[key] ?? key
