import { callNative } from './native'
import { withBase } from './api/base'
import { t } from './i18n'
import { galleryIdOf } from './library'
import type { WaitsFor } from './backup'

/** A photo or video of the phone that the server does not have yet. */
export type PhonePhoto = {
  id: string
  name: string
  type: string
  /** In milliseconds. */
  taken: number
  size: number
  /** Why it could not be backed up. */
  problem?: string | null
  /** The rule of the backup that sends it. */
  rule?: string
  waitsFor?: WaitsFor | null
}

export type PhonePhotos = {
  /** Who gets them. Missing while the backup is off. */
  account?: string
  /** The newest first. */
  photos: PhonePhoto[]
}

export type BackedUp = {
  /** Android lets apps ask for this since version 11. */
  possible: boolean
  photos: number
  bytes: number
  /** Whether the app can also delete what was deleted in Arciva. Missing in older apps. */
  deletedToo?: boolean
}

export type WithDeleted = {
  /** All that would go, with those that the user has deleted in Arciva. */
  photos: number
  bytes: number
  /** So many of them are deleted in Arciva. */
  deleted: number
  /** They stay until the trash is empty. */
  inTrash: number
  /** So many of the deleted ones are files that Android does not ask about, such as RAW files. */
  unasked: number
}

export type Freed = {
  deleted: number
  /** They stay, because the server does not have them (any more). */
  kept: number
  /** They stay, because changes of them wait. Missing in older apps. */
  withChanges?: number
  /** They stay, because they are in the trash. Only if the deleted ones were wanted. */
  inTrash?: number
  /** Whether there are photos that were not looked at. */
  more: boolean
  cancelled?: boolean
  /** So many last copies went without a question of Android. Missing in older apps. */
  unasked?: number
}

const call = <T>(method: string, options: object = {}) =>
  callNative<T>('ArcivaPhone', method, options)

export const PHONE_KEY = ['phone-photos']
export const fetchPhonePhotos = () => call<PhonePhotos>('photos')
export const openInGallery = (id: string) => call<void>('open', { id })

/** The same for a photo of the local library, by its ID there. */
export async function openPhotoInGallery(id: string): Promise<void> {
  const found = await galleryIdOf(id)
  if (!found) throw new Error(t('The gallery of this phone does not have it any more.'))
  return openInGallery(found)
}

/** Before Android 10, the system only gives a small picture of a photo. */
export function canEditOnPhone(agent = navigator.userAgent): boolean {
  const version = /Android (\d+)/.exec(agent)?.[1]
  return !version || Number(version) >= 10
}

/** The app answers this address itself. Without a size, it is the whole photo. */
export const phonePicture = (id: string, size?: number) =>
  withBase(`/_phone/${id}${size ? `?size=${size}` : ''}`)!

/** The file that was backed up as this photo of the server, if the phone still has it. */
export const phoneOriginal = (assetId: string, pixels: number) =>
  withBase(`/_phone/original/${assetId}?pixels=${pixels}`)!

export const BACKED_UP_KEY = ['phone-backed-up']
export const fetchBackedUp = (days: number) => call<BackedUp>('backedUp', { days })

/** The same with the photos that were deleted in Arciva. The app asks the server about each one. */
export const fetchWithDeleted = (days: number) => call<WithDeleted>('withDeleted', { days })

/**
 * Deletes photos from the phone that the server has, and if wanted also those that the user has
 * deleted there. Android asks about 1000 at a time. `unasked` is what the user has agreed to
 * besides: without it, the app keeps the last copies that Android does not ask about.
 */
export async function freeSpace(days: number, deleted = false, unasked = 0): Promise<Freed> {
  let gone = 0
  let agreed = unasked
  for (;;) {
    const step = await call<Freed>('free', deleted ? { days, deleted, unasked: agreed } : { days })
    gone += step.deleted
    agreed -= step.unasked ?? 0
    // Each step looks at those again that stay.
    if (!step.more || step.cancelled || !step.deleted) return { ...step, deleted: gone }
  }
}
