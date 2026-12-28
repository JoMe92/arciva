import { isNative } from '../native'
import { askServer } from './send'

const ASK_AGAIN_MS = 5_000

/** Whether the server that sent the page can be reached. Any answer counts, also an error. */
export async function serverAnswers(): Promise<boolean> {
  // The app for phones has its pages itself.
  if (isNative()) return true
  if (!navigator.onLine) return false
  try {
    await askServer(window.location.origin, { method: 'HEAD', cache: 'no-store' })
    return true
  } catch {
    return false
  }
}

/** Waits until the server can be reached. A device may be online while its server is not. */
export async function untilServerAnswers(signal: AbortSignal): Promise<void> {
  while (!signal.aborted && !(await serverAnswers())) await untilNextTry(signal)
}

/** Some seconds, or until the device says that its network is back. */
export function untilNextTry(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const go = () => {
      window.clearTimeout(timer)
      window.removeEventListener('online', go)
      signal.removeEventListener('abort', go)
      resolve()
    }
    const timer = window.setTimeout(go, ASK_AGAIN_MS)
    window.addEventListener('online', go)
    signal.addEventListener('abort', go)
  })
}

/** Loads the whole app again if the server can be reached, at most once a minute. */
export async function reloadOnce(reload = () => window.location.reload()) {
  if (!(await serverAnswers())) return
  const last = Number(sessionStorage.getItem('arciva:reloaded-at'))
  if (Date.now() - last < 60_000) return
  sessionStorage.setItem('arciva:reloaded-at', String(Date.now()))
  reload()
}
