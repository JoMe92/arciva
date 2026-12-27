import { t } from '../../shared/i18n'

/** The longest edge of the pictures that the app makes for the large view. */
const LARGEST = 2048

/**
 * What a RAW file of the phone shows until a server develops it. A small picture is not enough to
 * judge how sharp a photo is, so its size is named.
 */
export function rawText(picture?: { width: number; height: number } | null) {
  if (!picture || Math.max(picture.width, picture.height) >= LARGEST)
    return t('This is the picture inside the RAW file. Your server develops the file itself.')
  return t(
    'This is the picture inside the RAW file, with only {width} × {height} pixels. Your server develops the file itself.',
    { width: picture.width, height: picture.height }
  )
}
