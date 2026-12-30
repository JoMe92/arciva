import { deliverImages, isApple, isNative } from './native'
import { loadFile, sizeOfFile } from './api/files'
import { t } from './i18n'
import { lookAtNetwork, mayCost, permission, type Permission } from './mobileData'

export type DownloadMessage = { message: string; failed?: boolean; retry?: () => void }
/** Clear the previous success when starting another file. */
type Show = (notice: DownloadMessage | null) => void
let current: { show: Show; signal: AbortSignal } | undefined

/** A pending question or a file kept for a retry belongs to this login. */
export function onDownloadMessage(show: Show) {
  const stop = new AbortController()
  current = { show, signal: stop.signal }
  return () => {
    stop.abort()
    current = undefined
  }
}

export function triggerBrowserDownload(url: string, filename?: string | null) {
  if (typeof document === 'undefined') return
  if (isNative() && url.startsWith('blob:')) {
    // A WebView cannot download what a page has made itself.
    void saveOnDevice(url, filename ?? 'file')
    return
  }
  if (!url.startsWith('blob:') && mayCost()) {
    void downloadIfAllowed(url, filename)
    return
  }
  startDownload(url, filename)
}

async function saveOnDevice(url: string, name: string) {
  const session = current
  session?.show(null)
  let file: File
  try {
    const response = await loadFile(url)
    if (!response.ok) throw new Error()
    const blob = await response.blob()
    file = new File([blob], name, { type: blob.type })
  } catch {
    session?.show({ failed: true, message: t('Could not read the file. Export it again.') })
    return
  }

  // The dialog can revoke the URL long before somebody tries again.
  const save = async () => {
    if (session?.signal.aborted) return
    try {
      await deliverImages([file], 'save')
      // For other files iOS only opens the share sheet.
      if (!isApple() || /^(image|video)\//.test(file.type))
        session?.show({ message: t('Saved “{name}” on this device.', { name }) })
    } catch (error) {
      const denied =
        error instanceof Error &&
        (error.message === 'Arciva may not save files on this device.' ||
          error.message ===
            'Arciva may not add photos on this device. Allow it in the settings of iOS.')
      session?.show({
        failed: true,
        message: denied
          ? t('Could not save “{name}”. Allow Arciva to save files in the device settings.', {
              name,
            })
          : t('Could not save “{name}”. Check the free space on this device.', { name }),
        retry: save,
      })
    }
  }
  await save()
}

async function downloadIfAllowed(url: string, filename?: string | null, heldBytes?: number | null) {
  const session = current
  session?.show(null)
  let allowed: Permission | null = null
  try {
    // The app may have held a download back before the page heard that Wi-Fi ended.
    if (heldBytes !== undefined) await lookAtNetwork()
    const bytes = heldBytes === undefined ? await sizeOfFile(url) : heldBytes
    if (session?.signal.aborted) return
    allowed = await permission(bytes, [url], { once: true, signal: session?.signal })
    if (!allowed) return
    if (session?.signal.aborted) return allowed.end()
    startDownload(url, filename)
    session?.show({ message: t('The download has started.') })
  } catch {
    // Only a download that reached the app consumes the one-time permission.
    allowed?.end()
    session?.show({
      failed: true,
      message: t('Could not start the download. Check your connection or try Wi-Fi.'),
      retry: () => void downloadIfAllowed(url, filename, heldBytes),
    })
  }
}

/**
 * Links to files of the server, so that each of them asks like `triggerBrowserDownload`. Should one
 * slip through, the app holds the download back and says so here. Called once, before the first page.
 */
export function startDownloads() {
  if (!isNative()) return
  document.addEventListener('click', (event) => {
    const link = event.target instanceof Element ? event.target.closest('a') : null
    if (event.defaultPrevented || !link?.hasAttribute('download')) return
    if (link.origin !== window.location.origin || link.hasAttribute(ASKED) || !mayCost()) return
    event.preventDefault()
    triggerBrowserDownload(link.href, link.download)
  })
  window.addEventListener('arciva:download', heldBack)
}

function heldBack(event: Event) {
  const { url, bytes = null } = event as Event & { url?: string; bytes?: number | null }
  if (url) void downloadIfAllowed(url, undefined, bytes)
}

/** On the links of this file, which must not be asked about again. */
const ASKED = 'data-asked'

function startDownload(url: string, filename?: string | null) {
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.setAttribute(ASKED, '')
  if (filename) anchor.download = filename
  anchor.rel = 'noopener'
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  try {
    anchor.click()
  } finally {
    anchor.remove()
  }
}
