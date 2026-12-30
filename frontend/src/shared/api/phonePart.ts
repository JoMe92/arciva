import { t } from '../i18n'
import { hasPlugin, isApple } from '../native'
import type { fetchPhotoPart } from './assets'
import { loadFile } from './files'

const localId = /^[0-9A-Za-z-]{1,64}$/
const onAndroid = () => !isApple() && hasPlugin('ArcivaLibrary')

/** An edited preview can be a blob. Only an unmodified picture of this library row may be covered. */
export function canReadPhonePart(id: string, name: string, preview?: string | null): boolean {
  if (!preview || !localId.test(id) || !/\.(jpe?g|jfif|jpe)$/i.test(name)) return false
  const path = `/_phone/library/${id}`
  const source = preview.split('?')[0]
  return onAndroid() && (source === path || source === window.location.origin + path)
}

/** Same rectangle as the server, served by LibraryPictures inside the Android WebView. */
export const fetchPhonePart: typeof fetchPhotoPart = async (id, part, signal) => {
  const { x, y, width, height, photo_width, adjustments } = part
  if (!onAndroid() || !localId.test(id) || adjustments !== null) throw new TypeError()
  signal.throwIfAborted()
  const bounds = [x, y, width, height, photo_width].join(',')
  const response = await loadFile(`/_phone/library/region/${id}?part=${bounds}`, {
    signal,
    credentials: 'omit',
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
  })
  if (!response.ok || response.headers.get('Content-Type')?.split(';')[0] !== 'image/jpeg')
    throw new Error(t('Failed to fetch image ({status})', { status: response.status }))
  const blob = await response.blob()
  signal.throwIfAborted()
  return blob
}
