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
      'Close Lightroom Classic, so that the catalog is complete.',
      'Choose the catalog. Its name ends with .lrcat, and it is usually in the folder “Lightroom” of your pictures.',
      'Choose the folder with your photos.',
    ],
    brings:
      'Ratings, flags, color labels, keywords, captions, collections, virtual copies and edits.',
  },
  {
    id: 'lightroom',
    name: 'Lightroom (cloud, mobile)',
    app: 'lightroom',
    steps: [
      'Open Lightroom on a computer. The app for phones cannot export everything at once.',
      'Select all photos of an album and export them as “Original + Settings”, each album into a folder of its own.',
      'Choose the folder with these folders.',
    ],
    brings: 'Ratings, keywords and edits. Each folder can become a project.',
  },
  {
    id: 'capture-one',
    name: 'Capture One',
    app: 'capture-one',
    catalog: '.cocatalogdb',
    steps: [
      'Close Capture One, so that the catalog is complete.',
      'Choose the catalog. The file ends with .cocatalogdb and is in the folder of the catalog. On a Mac, drag the whole catalog here.',
      'Choose the folder with your photos, unless they are inside the catalog.',
    ],
    brings:
      'Ratings, color tags, keywords, descriptions, albums, variants, exposure, white balance, curves and crop.',
  },
  {
    id: 'apple-photos',
    name: 'Apple Photos',
    app: 'apple-photos',
    steps: [
      'Select your photos on a Mac and choose File, Export, Export Unmodified Original.',
      'Switch on “Export IPTC as XMP”, so that titles and keywords come along. Export each album into a folder of its own.',
      'Choose the folder with the exported photos.',
    ],
    brings:
      'Keywords and captions. Photos that you edited there arrive as they were taken. Export the edited versions as well if you need them.',
  },
  {
    id: 'google-photos',
    name: 'Google Photos',
    app: 'google-photos',
    steps: [
      'Request your photos at takeout.google.com and download them.',
      'Unpack all ZIP files into the same folder.',
      'Choose the folder “Google Photos” in it.',
    ],
    brings: 'Albums, descriptions, people as keywords, and favorites as picked photos.',
  },
  {
    id: 'darktable',
    name: 'darktable',
    app: 'darktable',
    steps: [
      'Nothing to prepare: darktable writes an XMP file next to each photo.',
      'Choose the folder with your photos.',
    ],
    brings: 'Ratings, color labels and tags. Edits stay behind.',
  },
  {
    id: 'luminar',
    name: 'Luminar',
    app: 'luminar',
    steps: [
      'Export the photos you edited as JPEG or TIFF, because no other app can read edits of Luminar.',
      'Choose the folder with your photos, with originals and exports.',
    ],
    brings: 'Photos and folders, and edits as finished photos.',
  },
  {
    id: 'dxo',
    name: 'DxO PhotoLab',
    app: 'dxo',
    steps: [
      'Write ratings and keywords into the files or XMP files, with the metadata commands of PhotoLab.',
      'Export the photos you edited as JPEG or TIFF, because no other app can read edits of DxO.',
      'Choose the folder with your photos.',
    ],
    brings: 'Ratings, color labels and keywords, and edits as finished photos.',
  },
  {
    id: 'on1',
    name: 'ON1 Photo RAW',
    app: 'on1',
    steps: [
      'Let ON1 save its metadata in XMP files, which its settings offer.',
      'Export the photos you edited as JPEG or TIFF, because no other app can read edits of ON1.',
      'Choose the folder with your photos.',
    ],
    brings: 'Ratings, color labels and keywords, and edits as finished photos.',
  },
  {
    id: 'other',
    name: 'Another app',
    app: 'other',
    steps: [
      'Let the app write ratings and keywords into the photos or into XMP files, if it can.',
      'Choose the folder with your photos.',
    ],
    brings: 'What is in the photos and in XMP files next to them.',
  },
]

const LEFT: Record<string, string> = {
  masks: 'Masks and local adjustments',
  retouching: 'Retouching',
  perspective: 'Corrected perspective',
  negative_dehaze: 'Added haze',
  unreadable: 'Edits that could not be read',
  smart_albums: 'Smart collections',
  videos: 'Videos',
}

export const leftLabel = (key: string) => LEFT[key] ?? key
