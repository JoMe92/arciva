import { send } from '../../shared/api/send'
import { isNative, renderJpeg, releaseImages, type DeviceImage } from '../../shared/native'
import { withBase } from '../../shared/api/base'
import { phoneOriginal } from '../../shared/phone'
import type { ExportSettingsSnapshot } from './exportPresets'
import type { EditSource } from './edits/projectEdits'
import { renderedPayload, type QuickFixState } from './quickFixState'
import type { Photo } from './types'
import { developedPreview } from './utils'
import { renderPhoto } from './worker/client'
import { t } from '../../shared/i18n'

/** The previews have no more. */
export const DEVICE_EDGE = 2048

/** More would need too much memory while the edits are applied. */
export const DEVICE_MEGAPIXELS = 24

/**
 * A photo with its edits, made on this device from its preview of up to 2048 px, or from `source`.
 */
export async function loadPhoto(
  photo: Photo,
  adjustments: QuickFixState | null,
  signal: AbortSignal,
  source?: string
): Promise<ImageBitmap> {
  const url = source ?? (developedPreview(photo, adjustments) || photo.thumbSrc || '')
  const payload = adjustments && renderedPayload(adjustments)
  if (payload)
    return createImageBitmap(await renderPhoto({ url, assetId: photo.id }, payload, signal))
  const response = await send(url, { credentials: 'include', signal })
  if (!response.ok)
    throw new Error(t('Failed to fetch image ({status})', { status: response.status }))
  return createImageBitmap(await response.blob())
}

export const nameOf = (photo: Photo) => (photo.name ?? 'photo').replace(/\.[^.]+$/, '')

export async function toFile(canvas: HTMLCanvasElement, name: string, quality = 0.95) {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', quality)
  )
  if (!blob) throw new Error(t('The canvas could not be saved'))
  return new File([blob], `${name}.jpg`, { type: blob.type })
}

/** In full size if the phone still has the file that was backed up, otherwise from the preview. */
async function loadLarge(photo: Photo, adjustments: QuickFixState | null, signal: AbortSignal) {
  if (photo.onPhone) {
    const pixels = DEVICE_MEGAPIXELS * 1_000_000
    const whole = withBase(`/_phone/library/${photo.id}?pixels=${pixels}`)!
    return loadPhoto(photo, adjustments, signal, whole)
  }
  // Only the server develops RAW files, and the edits are for the turned photo.
  if (photo.type !== 'RAW' && !photo.turn && isNative()) {
    try {
      const original = phoneOriginal(photo.id, DEVICE_MEGAPIXELS * 1_000_000)
      return await loadPhoto(photo, adjustments, signal, original)
    } catch {
      signal.throwIfAborted()
    }
  }
  return loadPhoto(photo, adjustments, signal)
}

/** Exports photos without the server. Those that are not on this device are skipped. */
export async function exportOnDevice(
  photos: Photo[],
  adjustments: EditSource,
  settings: Pick<ExportSettingsSnapshot, 'sizeMode' | 'longEdge' | 'jpegQuality'>,
  options: {
    signal: AbortSignal
    onProgress: (progress: { completed: number; total: number }) => void
    onSkipped: (names: string[]) => void
  }
): Promise<DeviceImage[]> {
  const files: DeviceImage[] = []
  const skipped: string[] = []
  const names = new Set<string>()
  const longest = settings.sizeMode === 'original' ? Infinity : settings.longEdge
  const load = longest > DEVICE_EDGE ? loadLarge : loadPhoto
  // One after another: each photo needs much memory while it is rendered.
  for (const [index, photo] of photos.entries()) {
    try {
      // There would only be its poster.
      if (photo.type === 'VIDEO') throw new Error('A video cannot be made here')
      options.signal.throwIfAborted()
      let name = nameOf(photo)
      for (let number = 2; names.has(name); number += 1) name = `${nameOf(photo)}-${number}`
      const state = adjustments.get(photo.id) ?? null
      const native =
        photo.onPhone && photo.type !== 'RAW' && !state?.film
          ? await renderJpeg(
              photo.id,
              name + '.jpg',
              (state && renderedPayload(state)) ?? {},
              Number.isFinite(longest) ? longest : 0,
              settings.jpegQuality
            )
          : null
      if (native) {
        files.push(native)
      } else {
        options.signal.throwIfAborted()
        const picture = await load(photo, state, options.signal)
        const canvas = document.createElement('canvas')
        try {
          const scale = Math.min(1, longest / Math.max(picture.width, picture.height))
          canvas.width = Math.max(1, Math.round(picture.width * scale))
          canvas.height = Math.max(1, Math.round(picture.height * scale))
          const context = canvas.getContext('2d')
          if (!context) throw new Error(t('Could not get a canvas'))
          context.imageSmoothingQuality = 'high'
          context.drawImage(picture, 0, 0, canvas.width, canvas.height)
        } finally {
          picture.close()
        }
        files.push(await toFile(canvas, name, settings.jpegQuality / 100))
      }
      names.add(name)
    } catch (error) {
      if (options.signal.aborted) {
        void releaseImages(files)
        options.signal.throwIfAborted()
      }
      console.error('A photo could not be exported on this device', error)
      skipped.push(photo.name ?? 'photo')
    }
    if (options.signal.aborted) {
      void releaseImages(files)
      options.signal.throwIfAborted()
    }
    options.onProgress({ completed: index + 1, total: photos.length })
  }
  if (!files.length) throw new Error(t('These photos are not on this phone.'))
  options.onSkipped(skipped)
  return files
}
