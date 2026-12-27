import { isNative, saveNatively } from './native'
import { sizeOfFile } from './api/files'
import { t } from './i18n'
import { lookAtNetwork, mayCost, permission } from './mobileData'

export function triggerBrowserDownload(url: string, filename?: string | null) {
  if (typeof document === 'undefined') return
  if (isNative() && url.startsWith('blob:')) {
    // A WebView cannot download what a page has made itself.
    saveNatively(url, filename ?? 'file').catch((error: unknown) => {
      window.alert(error instanceof Error ? error.message : t('The file could not be saved.'))
    })
    return
  }
  if (!url.startsWith('blob:') && mayCost()) {
    void sizeOfFile(url)
      .then((bytes) => downloadIfAllowed(url, bytes, filename))
      .catch(console.error)
    return
  }
  startDownload(url, filename)
}

async function downloadIfAllowed(url: string, bytes: number | null, filename?: string | null) {
  if (await permission(bytes, [url], { once: true })) startDownload(url, filename)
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
  window.addEventListener('arciva:download', (event) => {
    const { url, bytes = null } = event as Event & { url?: string; bytes?: number | null }
    if (!url) return
    // The app knows of a change of the network first. Without this, a page that still believes in
    // Wi-Fi would begin the download again, and the app would hold it back again.
    lookAtNetwork()
      .then(() => downloadIfAllowed(url, bytes))
      .catch(console.error)
  })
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
  anchor.click()
  document.body.removeChild(anchor)
}
