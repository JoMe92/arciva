// `main.tsx` needs this before the texts are loaded. So it must not import anything: a
// module with a text in a constant, such as `api/send.ts`, would stay English.

const KEY = 'arciva:window'
const HASH = '#window='

/** The window hands over its key in the address, from where it goes before anyone copies it. */
export function takeWindowKey() {
  if (!window.location.hash.startsWith(HASH)) return
  sessionStorage.setItem(KEY, window.location.hash.slice(HASH.length))
  history.replaceState(history.state, '', window.location.pathname + window.location.search)
}

/** Empty outside of the window of the desktop application. */
export const windowKey = () => sessionStorage.getItem(KEY) ?? ''

/** Whether this page is in the window of the desktop application, which has a dialog. */
export const isInWindow = () => Boolean(windowKey())
