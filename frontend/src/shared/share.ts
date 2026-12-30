import { triggerBrowserDownload } from './downloads'
import { t } from './i18n'

export const canShare = (files: File[]) =>
  files.length > 0 && Boolean(navigator.canShare?.({ files }))

/** On these devices an image belongs into the photo app, which only the share sheet reaches. */
export const prefersSharing = () =>
  Boolean(window.matchMedia?.('(pointer: coarse)').matches) &&
  canShare([new File([''], 'photo.jpg', { type: 'image/jpeg' })])

export type PreparedExport = { files: File[]; action: 'share' | 'retry' | 'download' }

export const deliveryLabel = {
  share: t('Share or save'),
  retry: t('Try again'),
  download: t('Download'),
}

/** A device that accepts a JPEG might still refuse a PDF or a whole series. */
export function prepareExport(files: File[]): PreparedExport {
  return { files, action: canShare(files) ? 'share' : 'download' }
}

/** Closing the share sheet is a choice. Only a failed handoff needs recovery. */
export async function shareWithDevice(data: ShareData): Promise<'shared' | 'cancelled' | 'failed'> {
  try {
    await navigator.share(data)
    return 'shared'
  } catch (reason) {
    return (reason as Error)?.name === 'AbortError' ? 'cancelled' : 'failed'
  }
}

export function downloadFiles(files: File[]) {
  for (const file of files) {
    const url = URL.createObjectURL(file)
    triggerBrowserDownload(url, file.name)
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
}
