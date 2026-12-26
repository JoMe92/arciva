import { isNative, saveNatively } from './native'
import { sizeOfFile } from './api/files'
import { t } from './i18n'
import { askBefore, mayCost } from './mobileData'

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
      .then(askBefore)
      .then((yes) => yes && startDownload(url, filename))
    return
  }
  startDownload(url, filename)
}

function startDownload(url: string, filename?: string | null) {
  const anchor = document.createElement('a')
  anchor.href = url
  if (filename) {
    anchor.download = filename
  }
  anchor.rel = 'noopener'
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
}
