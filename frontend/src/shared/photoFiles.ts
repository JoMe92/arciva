/** RAW files of all cameras. The backend has the same list in constants.py. */
const RAW = (
  '3fr arw cr2 cr3 crw dcr dng erf fff iiq kdc mef mos mrw nef nrw orf ori pef raf raw ' +
  'rw2 rwl sr2 srf srw x3f'
).split(' ')

/** Photos that some systems do not count as images. */
const MORE = ['heic', 'heif', 'hif', 'avif', ...RAW]

/** Phones and tablets, which have a gallery instead of folders. */
export const isTouchDevice = () => window.matchMedia?.('(pointer: coarse)').matches ?? false

/**
 * What the file dialog offers. With more than images, phones would open their file manager
 * instead of the gallery, and they know their own formats.
 */
export const photoFiles = () =>
  isTouchDevice() ? 'image/*' : ['image/*', ...MORE.map((extension) => `.${extension}`)].join(',')

export const extensionOf = (name: string) =>
  name.includes('.') ? (name.split('.').pop() ?? '').toLowerCase() : ''

/** Folders also contain other files. */
export const isPhotoFile = (file: File) =>
  file.type.startsWith('image/') || MORE.includes(extensionOf(file.name))

export const isRawFile = (name: string) => RAW.includes(extensionOf(name))
