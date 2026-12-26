import { t } from './i18n'
import { LOCALE } from './language'
import { countPhotos, countVideos } from './countPhotos'
/** RAW files of all cameras. The backend has the same list in constants.py. */
export const RAW = (
  '3fr arw cr2 cr3 crw dcr dng erf fff iiq kdc mef mos mrw nef nrw orf ori pef raf raw ' +
  'rw2 rwl sr2 srf srw x3f'
).split(' ')

/** Photos that some systems do not count as images. */
const MORE = ['heic', 'heif', 'hif', 'avif', ...RAW]

/** The backend has the same list in constants.py. */
export const VIDEOS = '3gp avi m2ts m4v mkv mov mp4 mpeg mpg mts webm wmv'.split(' ')

/** Phones and tablets, which have a gallery instead of folders. */
export const isTouchDevice = () => window.matchMedia?.('(pointer: coarse)').matches ?? false

/**
 * What the file dialog offers. With more than images, phones would open their file manager
 * instead of the gallery, and they know their own formats.
 */
export const photoFiles = () =>
  isTouchDevice()
    ? 'image/*,video/*'
    : ['image/*', 'video/*', ...[...MORE, ...VIDEOS].map((extension) => `.${extension}`)].join(',')

export const extensionOf = (name: string) =>
  name.includes('.') ? (name.split('.').pop() ?? '').toLowerCase() : ''

/** Folders also contain other files. */
export const isPhotoFile = (file: File) =>
  file.type.startsWith('image/') || MORE.includes(extensionOf(file.name))

export const isVideoFile = (name: string) => VIDEOS.includes(extensionOf(name))

/** What can be imported: photos and videos. macOS puts files with `._` next to them. */
export const isMediaFile = (file: File) =>
  !file.name.startsWith('._') && (isPhotoFile(file) || isVideoFile(file.name))

/** "1 photo", "3 videos" or "2 photos and 1 video". */
export function mediaLabel(names: string[]): string {
  const videos = names.filter(isVideoFile).length
  const photos = names.length - videos
  if (!videos) return countPhotos(photos)
  if (!photos) return countVideos(videos)
  return t('{photos} and {videos}', { photos: countPhotos(photos), videos: countVideos(videos) })
}

const NAMES: Record<string, string> = {
  tif: 'TIFF',
  heif: 'HEIC',
  hif: 'HEIC',
  webp: 'WebP',
}

/**
 * The format of a picture that is neither a RAW file nor a video. The server counts all of
 * them as JPEG, as it handles them in the same way.
 */
export function pictureFormat(name: string): string {
  const extension = extensionOf(name)
  if (!/^(png|gif|bmp|jxl|jp2|webp|avif|psd|tiff?|hei[cf]|hif)$/.test(extension)) return 'JPEG'
  return NAMES[extension] ?? extension.toUpperCase()
}

export const isRawFile = (name: string) => RAW.includes(extensionOf(name))
