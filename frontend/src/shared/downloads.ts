import { isNative, saveNatively } from './native'
import { t } from './i18n'

export function triggerBrowserDownload(url: string, filename?: string | null) {
  if (typeof document === 'undefined') return
  if (isNative() && url.startsWith('blob:')) {
    // A WebView cannot download what a page has made itself.
    saveNatively(url, filename ?? 'file').catch((error: unknown) => {
      window.alert(error instanceof Error ? error.message : t('The file could not be saved.'))
    })
    return
  }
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
