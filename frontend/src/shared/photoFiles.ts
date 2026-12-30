import { t } from './i18n'
import { LOCALE } from './language'
import { countPhotos, countVideos } from './countPhotos'
/** RAW files of all cameras. The backend has the same list in constants.py. */
export const RAW = (
  '3fr arw cr2 cr3 crw dcr dng erf fff iiq kdc mef mos mrw nef nrw orf ori pef raf raw ' +
  'rw2 rwl sr2 srf srw x3f'
).split(' ')

/** The backend has the same list in constants.py. */
export const VIDEOS = '3gp avi m2ts m4v mkv mov mp4 mpeg mpg mts webm wmv'.split(' ')

// These extensions also work when the system does not report an image MIME type.
const mediaTypes = new Map<string, 'JPEG' | 'RAW' | 'VIDEO'>()
for (const extension of ['heic', 'heif', 'hif', 'avif']) mediaTypes.set(extension, 'JPEG')
for (const extension of RAW) mediaTypes.set(extension, 'RAW')
for (const extension of VIDEOS) mediaTypes.set(extension, 'VIDEO')

/** Phones and tablets, which have a gallery instead of folders. */
export const isTouchDevice = () => window.matchMedia?.('(pointer: coarse)').matches ?? false

/**
 * What the file dialog offers. With more than images, phones would open their file manager
 * instead of the gallery, and they know their own formats.
 */
export const photoFiles = () =>
  isTouchDevice()
    ? 'image/*,video/*'
    : ['image/*', 'video/*', ...Array.from(mediaTypes.keys(), (extension) => `.${extension}`)].join(
        ','
      )

export function extensionOf(name: string) {
  const dot = name.lastIndexOf('.')
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase()
}

/** Like the server, group all still pictures other than RAW under JPEG. */
export const mediaTypeFromName = (name: string) => mediaTypes.get(extensionOf(name)) ?? 'JPEG'

/** Folders also contain other files. */
export function isPhotoFile(file: File) {
  if (file.type.startsWith('image/')) return true
  const type = mediaTypes.get(extensionOf(file.name))
  return type !== undefined && type !== 'VIDEO'
}

export const isVideoFile = (name: string) => mediaTypeFromName(name) === 'VIDEO'

/** What can be imported: photos and videos. macOS puts files with `._` next to them. */
export const isMediaFile = (file: File) =>
  !file.name.startsWith('._') &&
  (file.type.startsWith('image/') || mediaTypes.has(extensionOf(file.name)))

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

export const isRawFile = (name: string) => mediaTypeFromName(name) === 'RAW'
